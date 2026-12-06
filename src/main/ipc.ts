import { app, dialog, ipcMain, shell } from 'electron'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'fs'
import { readdir } from 'fs/promises'
import { basename, extname, isAbsolute, join, relative, resolve } from 'path'
import type { AppInfo, Bounds, ComputerControlAction, DeviceKind, FileNode, ImageAttachment, LoadedSession, ModelRef, PickedFile, PickedFolder, ProviderInput, SessionMode, SkillInfo } from '@shared/types'
import { validateImages } from '@shared/images'
import { isLocalUrl } from '@shared/trusted'
import { answerAsk, runAgent } from './agent/loop'
import { DEFAULT_SETTINGS } from './config'
import { toChatItems } from './agent/chatItems'
import { lastUserRequest } from './agent/context'
import { AGENT_CORE } from './agent/agentPrompt'
import { CORE } from './agent/prompt'
import { Session, allLive, createSession, deleteAllSessions, deleteSessionsForProject, getSession, latestSessionForProject, listSessions, openOrCreate, pruneEmptySessions } from './agent/session'
import { deleteSkill, importSkillFile, listSkills, saveSkill } from './agent/skills'
import { callLlm, fetchModelList } from './providers/llm'
import { preview } from './preview/index'
import { desktopController } from './desktop/controller'
import { floatingHud } from './desktop/floatingHud'
import { db } from './store/db'
import { getKey, getProvider, getSettings, listProviders, removeProvider, resolveModel, saveProvider, setSettings } from './store/providers'
import { processes } from './tools/processes'
import { answerApproval } from './tools/permission'
import { skillsDir } from './tools/skills'
import { errMsg, underDir } from './util/index'
import { log } from './logger'
import { SKIP_DIRS, deleteProject, getProject, importProject, listProjects, undoLast } from './workspace/projects'
import { getWindow, send } from './bus'

const IMAGE_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif'
}

function loaded(s: Session): LoadedSession {
  return { session: s.info(), project: s.project, items: toChatItems(s.messages), plan: s.plan, needsResume: s.resumable && !s.running }
}

function sessionFor(id: string): Session {
  const s = getSession(id)
  if (s) return s
  throw new Error('ط§ظ„ط¬ظ„ط³ط© ط؛ظٹط± ظ…ظˆط¬ظˆط¯ط©')
}

async function tree(dir: string, root: string, depth: number, counter: { n: number }): Promise<FileNode[]> {
  let ents: import('fs').Dirent[]
  try { ents = await readdir(dir, { withFileTypes: true }) } catch { return [] }
  ents.sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name))
  const out: FileNode[] = []
  for (const e of ents) {
    if (++counter.n > 1500) break
    if (e.isDirectory()) {
      if (SKIP_DIRS.has(e.name) && e.name !== '.agent') continue
      out.push({ name: e.name, path: relative(root, join(dir, e.name)).replace(/\\/g, '/'), dir: true, children: depth > 0 ? await tree(join(dir, e.name), root, depth - 1, counter) : [] })
    } else out.push({ name: e.name, path: relative(root, join(dir, e.name)).replace(/\\/g, '/'), dir: false })
  }
  return out
}

export function registerIpc() {
  const own = () => getWindow()
  const fromStudio = (e: Electron.IpcMainInvokeEvent): boolean => {
    const w = own()
    return !!w && !w.isDestroyed() && e.sender === w.webContents
  }
  const fromPane = (e: Electron.IpcMainInvokeEvent): boolean => {
    if (!preview.hosts(e.sender)) return false
    try {
      return isLocalUrl(e.senderFrame?.url ?? '')
    } catch {
      return false
    }
  }
  const h = (channel: string, fn: (...a: any[]) => unknown, studioOnly = true) => {
    if (ipcMain.listenerCount(channel)) throw new Error(`ط§ظ„ظ‚ظ†ط§ط© ظ…ط³ط¬ظژظ‘ظ„ط© ظ…ط³ط¨ظ‚ط§ظ‹: ${channel}`)
    ipcMain.handle(channel, (e, ...args) => {
      if (!fromStudio(e) && (studioOnly || !fromPane(e))) throw new Error('ظ…طµط¯ط± ط؛ظٹط± ظ…ظˆط«ظˆظ‚')
      return fn(e, ...args)
    })
  }

  h('providers:list', () => listProviders())
  h('providers:save', (_e, input: ProviderInput) => {
    const p = saveProvider(input)
    send('providers:changed', null)
    return p
  })
  h('providers:remove', (_e, id: string) => {
    removeProvider(id)
    send('providers:changed', null)
  })
  h('providers:fetchModels', async (_e, input: Pick<ProviderInput, 'baseUrl' | 'apiKey' | 'apiStyle' | 'id'>) => {
    const key = input.apiKey?.trim() || (input.id ? getKey(input.id) : '')
    return fetchModelList(input.baseUrl, key, input.apiStyle)
  })
  h('providers:test', async (_e, id: string, modelId?: string) => {
    const p = getProvider(id)
    if (!p) return { ok: false, message: 'ط§ظ„ظ…ط²ظˆط¯ ط؛ظٹط± ظ…ظˆط¬ظˆط¯' }
    const target = resolveModel({ providerId: id, modelId: modelId ?? p.models[0]?.id ?? '' })
    if (!target || !target.model.id) return { ok: false, message: 'ظ„ط§ ظٹظˆط¬ط¯ ظ†ظ…ظˆط°ط¬ ظ„ط§ط®طھط¨ط§ط±ظ‡' }
    const ctl = new AbortController()
    const t = setTimeout(() => ctl.abort(), 25000)
    try {
      const r = await callLlm({ system: 'Reply with the single word: ok', messages: [{ role: 'user', content: [{ type: 'text', text: 'ping' }] }], tools: [], target, signal: ctl.signal, maxTokens: 16 }, { onText: () => {}, onThinking: () => {} })
      return { ok: true, message: `ط§ظ„ط§طھطµط§ظ„ ط³ظ„ظٹظ… (${r.content.length ? 'ط±ط¯ ط§ظ„ظ†ظ…ظˆط°ط¬' : 'ط¨ظ„ط§ ظ†طµ'})` }
    } catch (e) {
      return { ok: false, message: errMsg(e).slice(0, 300) }
    } finally {
      clearTimeout(t)
    }
  })

  h('settings:get', () => getSettings())
  h('settings:set', (_e, patch) => {
    const next = setSettings(patch)
    if (patch && 'language' in patch) floatingHud.setLanguage(next.language)
    return next
  })
  h('settings:defaults', () => ({ studioPrompt: CORE, agentPrompt: AGENT_CORE, workspaceRoot: DEFAULT_SETTINGS().workspaceRoot }))

  h('skills:list', () => listSkills(skillsDir()))
  h('skills:save', (_e, input: { id: string; label: string; labelAr?: string; description: string; descriptionAr?: string; content: string }) => {
    const saved = saveSkill(skillsDir(), input)
    send('skills:changed', null)
    return saved
  })
  h('skills:remove', (_e, id: string) => {
    deleteSkill(skillsDir(), id)
    send('skills:changed', null)
  })
  h('skills:import', async (): Promise<{ imported: SkillInfo[]; failed: string[] }> => {
    const w = own()
    if (!w) return { imported: [], failed: [] }
    const res = await dialog.showOpenDialog(w, {
      title: 'ط§ط®طھط± ظ…ظ„ظپط§طھ ظ…ظ‡ط§ط±ط§طھ (Markdown)',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Skill markdown', extensions: ['md', 'markdown', 'txt'] }]
    })
    if (res.canceled || !res.filePaths.length) return { imported: [], failed: [] }
    const dir = skillsDir()
    const imported: SkillInfo[] = []
    const failed: string[] = []
    for (const p of res.filePaths.slice(0, 20)) {
      try {
        imported.push(importSkillFile(dir, p))
      } catch (e) {
        failed.push(basename(p))
        log.warn(`طھط¹ط°ظ‘ط± ط§ط³طھظٹط±ط§ط¯ ظ…ظ„ظپ ط§ظ„ظ…ظ‡ط§ط±ط© ${p}`, errMsg(e))
      }
    }
    if (imported.length) send('skills:changed', null)
    return { imported, failed }
  })

  h('projects:list', () => listProjects().map((p) => ({ ...p, sessionId: latestSessionForProject(p.id)?.id ?? null })))
  const attachProject = (s: Session, projectId: string): Session => {
    const p = getProject(projectId)
    if (p) {
      s.project = p
      s.projectId = p.id
      s.title = p.name
      s.save()
    }
    return s
  }
  const openProjectSession = (projectId: string, currentId?: string | null): LoadedSession => {
    const cur = currentId ? getSession(currentId) : undefined
    if (cur && !cur.running && cur.messages.length === 0) return loaded(attachProject(cur, projectId))
    const s = latestSessionForProject(projectId)
    if (s) return loaded(s)
    return loaded(attachProject(createSession(), projectId))
  }
  h('projects:open', (_e, projectId: string, currentId?: string | null): LoadedSession => openProjectSession(projectId, currentId))
  h('projects:import', async (): Promise<LoadedSession | null> => {
    const w = own()
    if (!w) return null
    const res = await dialog.showOpenDialog(w, { title: 'ط§ط®طھط± ظ…ط¬ظ„ط¯ ط§ظ„ظ…ط´ط±ظˆط¹', properties: ['openDirectory'] })
    if (res.canceled || !res.filePaths[0]) return null
    return openProjectSession(importProject(res.filePaths[0]).id)
  })
  h('projects:undo', async (_e, projectId: string) => {
    const p = getProject(projectId)
    return p ? (await undoLast(p.dir)).text : 'ظ…ط´ط±ظˆط¹ ط؛ظٹط± ظ…ظˆط¬ظˆط¯'
  })
  h('projects:reveal', (_e, projectId: string) => {
    const p = getProject(projectId)
    if (p && existsSync(p.dir)) void shell.openPath(p.dir).catch(() => {})
  })
  h('projects:delete', async (_e, projectId: string): Promise<{ removed: boolean; sessions: number }> => {
    const p = getProject(projectId)
    if (!p) return { removed: false, sessions: 0 }
    if ([...allLive()].some((s) => s.projectId === projectId && s.running)) throw new Error('ط£ظˆظ‚ظپ ط§ظ„طھظ†ظپظٹط° ط§ظ„ط¬ط§ط±ظٹ ظپظٹ ط§ظ„ظ…ط´ط±ظˆط¹ ظ‚ط¨ظ„ ط­ط°ظپظ‡.')
    processes.killUnder(p.dir)
    await deleteProject(projectId)
    const sessions = deleteSessionsForProject(projectId)
    return { removed: true, sessions }
  })
  h('projects:deleteAll', async (): Promise<{ removed: number; sessions: number; failed: string[] }> => {
    if ([...allLive()].some((s) => s.running)) throw new Error('ط£ظˆظ‚ظپ ط§ظ„طھظ†ظپظٹط° ط§ظ„ط¬ط§ط±ظٹ ظ‚ط¨ظ„ ط­ط°ظپ ط§ظ„ظ…ط´ط§ط±ظٹط¹.')
    let removed = 0
    let sessions = 0
    const failed: string[] = []
    for (const p of listProjects()) {
      try {
        processes.killUnder(p.dir)
        await deleteProject(p.id)
        sessions += deleteSessionsForProject(p.id)
        removed++
      } catch (e) {
        failed.push(`${p.name}: ${e instanceof Error ? e.message : String(e)}`)
      }
    }
    return { removed, sessions, failed }
  })

  h('sessions:create', (_e, mode?: SessionMode) => loaded(createSession(mode ?? 'studio')))
  h('sessions:createForProject', (_e, projectId: string): LoadedSession => loaded(attachProject(createSession(), projectId)))
  h('sessions:openLatest', (_e, mode?: SessionMode) => {
    pruneEmptySessions()
    return loaded(openOrCreate(mode ?? 'studio'))
  })
  h('sessions:load', (_e, id: string) => loaded(sessionFor(id)))
  h('sessions:list', () => listSessions())
  h('sessions:deleteAll', () => deleteAllSessions())

  h('agent:send', (_e, id: string, text: string, model?: ModelRef, images?: ImageAttachment[]) => {
    const s = sessionFor(id)
    const safe = validateImages(images ?? [])
    if (safe.error) throw new Error(safe.error)
    if (s.running) s.pending.push({ text, images: safe.ok })
    else
      void runAgent(s, { userText: text, model, images: safe.ok }).catch((e) => {
        log.error('ظپط´ظ„ طھط´ط؛ظٹظ„ ط§ظ„ظˆظƒظٹظ„', errMsg(e))
        s.running = false
        s.abort = null
        s.save()
        send('agent:event', { t: 'notice', sessionId: s.id, level: 'error', text: `طھظˆظ‚ظپ ط§ظ„ظˆظƒظٹظ„: ${errMsg(e)}. ظٹظ…ظƒظ†ظƒ ط§ظ„ط¶ط؛ط· ط¹ظ„ظ‰ آ«ط¥ط±ط³ط§ظ„آ» ظ…ط¬ط¯ط¯ط§ظ‹.` })
        send('agent:event', { t: 'run_end', sessionId: s.id, reason: 'error' })
      })
  })
  h('agent:regenerate', (_e, id: string, model?: ModelRef) => {
    const s = sessionFor(id)
    const warn = (text: string) => send('agent:event', { t: 'notice', sessionId: s.id, level: 'warn', text })
    if (s.running) {
      warn('ط§ظ„ظˆظƒظٹظ„ ظٹط¹ظ…ظ„ ط§ظ„ط¢ظ† â€” ط£ظˆظ‚ظپظ‡ ظ‚ط¨ظ„ ط¥ط¹ط§ط¯ط© ط§ظ„طھظˆظ„ظٹط¯.')
      return
    }
    if (s.mode === 'agent') {
      warn('ط¥ط¹ط§ط¯ط© ط§ظ„طھظˆظ„ظٹط¯ ظ…طھط§ط­ط© ظپظٹ ظˆط¶ط¹ Studio ظپظ‚ط·.')
      return
    }
    const req = lastUserRequest(s.messages)
    if (!req) {
      warn('ظ„ط§ ظٹظˆط¬ط¯ ط·ظ„ط¨ ط³ط§ط¨ظ‚ ظ„ط¥ط¹ط§ط¯ط© طھظˆظ„ظٹط¯ظ‡.')
      return
    }
    s.messages = s.messages.slice(0, req.index)
    db().msgReplace(s.id, s.messages)
    s.save()
    log.info('agent:regenerate', id)
    void runAgent(s, { userText: req.text, model, images: req.images }).catch((e) => {
      log.error('ظپط´ظ„ ط¥ط¹ط§ط¯ط© طھظˆظ„ظٹط¯ ط§ظ„ظˆظƒظٹظ„', errMsg(e))
      s.running = false
      s.abort = null
      s.save()
      send('agent:event', { t: 'notice', sessionId: s.id, level: 'error', text: `طھظˆظ‚ظپ ط§ظ„ظˆظƒظٹظ„: ${errMsg(e)}` })
      send('agent:event', { t: 'run_end', sessionId: s.id, reason: 'error' })
    })
  })
  h('agent:resume', (_e, id: string, model?: ModelRef) => {
    const s = sessionFor(id)
    void runAgent(s, { model }).catch((e) => {
      log.error('ظپط´ظ„ ط§ط³طھط¦ظ†ط§ظپ ط§ظ„ظˆظƒظٹظ„', errMsg(e))
      s.running = false
      s.abort = null
      s.save()
      send('agent:event', { t: 'notice', sessionId: s.id, level: 'error', text: `ظپط´ظ„ ط§ط³طھط¦ظ†ط§ظپ ط§ظ„ط¹ظ…ظ„: ${errMsg(e)}. ظٹظ…ظƒظ†ظƒ ط§ظ„ط¶ط؛ط· ط¹ظ„ظ‰ آ«ط¥ط±ط³ط§ظ„آ» ظ…ط¬ط¯ط¯ط§ظ‹.` })
      send('agent:event', { t: 'run_end', sessionId: s.id, reason: 'error' })
    })
  })
  h('agent:stop', (_e, id: string) => {
    const s = sessionFor(id)
    log.info('agent:stop', id)
    s.pending.length = 0
    processes.killByOwner(s.id)
    s.abortAll()
    send('agent:event', { t: 'notice', sessionId: s.id, level: 'warn', text: 'ط£ظڈظˆظ‚ظپ ط§ظ„ظˆظƒظٹظ„.' })
  })
  h('agent:answer', (_e, askId: string, value: string) => {
    for (const s of allLive()) answerAsk(s, askId, value)
  })
  h('permission:answer', (_e, requestId: string, ok: boolean) => answerApproval(requestId, ok), true)
  h('agent:emergencyStop', () => {
    const live = allLive()
    for (const s of live) { s.pending.length = 0; s.abortAll() }
    processes.killAll()
    for (const s of live)
      send('agent:event', { t: 'notice', sessionId: s.id, level: 'warn', text: 'ط£ظڈظˆظ‚ظپ ظƒظ„ ط´ظٹط،: ط§ظ„ظˆظƒظٹظ„ ظˆظƒظ„ ط§ظ„ط¹ظ…ظ„ظٹط§طھ.' })
  })

  h('preview:setBounds', (_e, b: Bounds) => preview.setBounds(b))
  h('preview:setSuppressed', (_e, v: boolean) => preview.setSuppressed(v))
  h('preview:setDevice', (_e, d: DeviceKind) => preview.setDevice(d))
  h('preview:reload', () => preview.reload())
  h('preview:external', () => preview.external())
  h('preview:close', () => preview.close())
  h('preview:state', () => preview.state, false)

  desktopController.setStopHandler((sessionId?: string) => {
    const target = sessionId ? getSession(sessionId) : allLive().find((s) => s.running)
    if (target) {
      target.pending.length = 0
      processes.killByOwner(target.id)
      target.abortAll()
      send('agent:event', { t: 'notice', sessionId: target.id, level: 'warn', text: 'ط£ظڈظˆظ‚ظپ ط¥ظٹط¬ظ†طھ ط§ظ„ظƒظ…ط¨ظٹظˆطھط±.' })
    }
  })

  h('computer:state', () => desktopController.snapshot())
  h('computer:control', (_e, action: ComputerControlAction, sessionId?: string) => desktopController.control(action, sessionId))

  h('window:minimize', () => own()?.minimize())
  h('window:toggleMaximize', () => {
    const w = own()
    if (!w) return
    if (w.isMaximized()) w.unmaximize()
    else w.maximize()
  })
  h('window:close', () => own()?.close())
  h('window:isMaximized', () => !!own()?.isMaximized())

  h('app:info', (): AppInfo => ({
    version: app.getVersion(),
    electron: process.versions.electron ?? '',
    chrome: process.versions.chrome ?? '',
    node: process.versions.node ?? '',
    platform: process.platform,
    arch: process.arch,
    userData: app.getPath('userData'),
    logsDir: join(app.getPath('userData'), 'logs')
  }))
  h('app:openDataFolder', async (_e, which: 'data' | 'logs') => {
    const dir = which === 'logs' ? join(app.getPath('userData'), 'logs') : app.getPath('userData')
    mkdirSync(dir, { recursive: true })
    const err = await shell.openPath(dir)
    return err || null
  })

  h('fs:tree', async (_e, id: string): Promise<FileNode[]> => {
    const s = sessionFor(id)
    const dir = s.project?.dir ?? getSettings().workspaceRoot
    return dir && existsSync(dir) ? tree(dir, dir, 4, { n: 0 }) : []
  })
  h('fs:read', (_e, id: string, path: string) => {
    const s = sessionFor(id)
    const base = s.project?.dir ?? getSettings().workspaceRoot
    const full = isAbsolute(path) ? resolve(path) : join(base, path)
    if (!underDir(base, full)) throw new Error('ط§ظ„ظ…ط³ط§ط± ط®ط§ط±ط¬ ظ…ط³ط§ط­ط© ط§ظ„ظ…ط´ط±ظˆط¹')
    if (!existsSync(full)) throw new Error('ط§ظ„ظ…ظ„ظپ ط؛ظٹط± ظ…ظˆط¬ظˆط¯')
    const st = statSync(full)
    if (st.size > 1_500_000) return `(ظ…ظ„ظپ ظƒط¨ظٹط±: ${(st.size / 1024).toFixed(0)}KB)`
    const buf = readFileSync(full)
    return buf.subarray(0, 4000).includes(0) ? '(ظ…ظ„ظپ ط«ظ†ط§ط¦ظٹ)' : buf.toString('utf8')
  })
  h('fs:pickFiles', async (): Promise<PickedFile[]> => {
    const w = own()
    if (!w) return []
    const res = await dialog.showOpenDialog(w, {
      title: 'ط§ط®طھط± ظ…ظ„ظپط§طھ ظ„ط¥ط±ظپط§ظ‚ظ‡ط§',
      properties: ['openFile', 'multiSelections']
    })
    if (res.canceled || !res.filePaths.length) return []
    const out: PickedFile[] = []
    let previewBudget = 24_000
    for (const p of res.filePaths.slice(0, 10)) {
      try {
        const st = statSync(p)
        if (!st.isFile()) continue
        const ext = extname(p).toLowerCase()
        const mime = IMAGE_MIME[ext]
        if (mime && st.size <= 4 * 1024 * 1024) {
          const data = readFileSync(p).toString('base64')
          out.push({ path: p, name: basename(p), size: st.size, image: { mediaType: mime, data } })
          continue
        }
        let previewText: string | undefined
        if (st.size <= 250_000 && previewBudget > 0) {
          const buf = readFileSync(p)
          if (!buf.subarray(0, 2000).includes(0)) {
            const full = buf.toString('utf8').slice(0, 12000)
            const take = Math.min(full.length, previewBudget)
            previewText = take < full.length ? `${full.slice(0, take)}\nâ€¦[ط¨ط§ظ‚ظٹ ط§ظ„ظ…ظ„ظپ ظ…ظ‚طھط·ط¹ â€” ط§ط³طھط®ط¯ظ… read_file]` : full
            previewBudget -= take
          }
        }
        out.push({ path: p, name: basename(p), size: st.size, preview: previewText })
      } catch {}
    }
    return out
  })
  h('fs:pickFolder', async (): Promise<PickedFolder | null> => {
    const w = own()
    if (!w) return null
    const res = await dialog.showOpenDialog(w, {
      title: 'ط§ط®طھط± ظ…ط¬ظ„ط¯ط§ظ‹ ظ„ظ„ط¹ظ…ظ„ ط¹ظ„ظٹظ‡',
      properties: ['openDirectory']
    })
    if (res.canceled || !res.filePaths[0]) return null
    const dir = res.filePaths[0]
    let entries: string[] = []
    try {
      entries = readdirSync(dir, { withFileTypes: true })
        .slice(0, 40)
        .map((e) => (e.isDirectory() ? `${e.name}/` : e.name))
    } catch {}
    return { path: dir, name: basename(dir) || dir, entries }
  })

  h('term:procs', () => processes.list())
  h('term:replay', (_e, id: string) => processes.get(id)?.buf ?? '')
  h('term:input', (_e, id: string, data: string) => processes.get(id)?.write(data))
  h('term:stop', (_e, id: string) => processes.stop(id))

  db()
}
