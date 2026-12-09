import { shell } from 'electron'
import { execFile } from 'child_process'
import { existsSync } from 'fs'
import { readdir } from 'node:fs/promises'
import { join } from 'path'
import { learnApp, learnedApp } from '../agent/agentNotes'
import { sleep } from '../util/index'
import { externalUrlVerdict } from '../util/externalUrl'
import { APP_ALIASES } from './appAliases'

export async function findStartMenuShortcut(query: string): Promise<string | null> {
  let q = query.trim().toLowerCase()
  if (q.endsWith('.exe')) q = q.slice(0, -4)
  if (!q) return null
  const alt = q === 'mspaint' ? 'paint' : q === 'paint' ? 'mspaint' : ''
  const roots = [
    process.env['ProgramData'] ? join(process.env['ProgramData'], 'Microsoft', 'Windows', 'Start Menu', 'Programs') : '',
    process.env['APPDATA'] ? join(process.env['APPDATA'], 'Microsoft', 'Windows', 'Start Menu', 'Programs') : '',
    process.env['LOCALAPPDATA'] ? join(process.env['LOCALAPPDATA'], 'Programs') : ''
  ].filter(Boolean)

  const matches: { path: string; score: number }[] = []
  const walk = async (dir: string, depth: number): Promise<void> => {
    if (depth > 3 || matches.length > 25) return
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch (error) {
      if (['ENOENT', 'ENOTDIR', 'EACCES', 'EPERM'].includes((error as NodeJS.ErrnoException).code ?? '')) return
      throw error
    }
    for (const entry of entries) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) await walk(full, depth + 1)
      else if (entry.isFile() && /\.(lnk|exe)$/i.test(entry.name)) {
        const base = entry.name.replace(/\.(lnk|exe)$/i, '').toLowerCase()
        const score = base === q || (alt && base === alt) ? 100 : base.startsWith(q) ? 80 : base.includes(q) ? 60 : 0
        if (score) matches.push({ path: full, score })
      }
    }
  }
  for (const root of roots) await walk(root, 0)
  matches.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path))
  return matches[0]?.path ?? null
}

export function appQueryHint(appName: string): string {
  const raw = appName.trim()
  const mapped = APP_ALIASES[raw.toLowerCase()]
  return mapped ?? raw
}

function quoteArg(arg: string): string {
  return /[\s"]/.test(arg) ? `"${arg.replace(/"/g, '\\"')}"` : arg
}

function startWithPowerShell(target: string, args: string[]): Promise<string | null> {
  const script = args.length
    ? 'Start-Process -FilePath $env:NT_LAUNCH_TARGET -ArgumentList $env:NT_LAUNCH_ARGS'
    : 'Start-Process -FilePath $env:NT_LAUNCH_TARGET'
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-Command', script],
      {
        windowsHide: true,
        env: { ...process.env, NT_LAUNCH_TARGET: target, NT_LAUNCH_ARGS: args.map(quoteArg).join(' ') }
      },
      (err, _stdout, stderr) => resolve(err ? String(stderr).trim() || err.message : null)
    )
  })
}

async function startTarget(target: string, args: string[]): Promise<string | null> {
  if (args.length === 0) {
    const err = await shell.openPath(target)
    if (!err) return null
  }
  return startWithPowerShell(target, args)
}

export async function launchApplication(
  appNameOrPath: string,
  args: string[] = [],
  minimizeStudioFirst = true,
  minimizeStudio: () => void = () => {}
): Promise<{ ok: boolean; message: string }> {
  const raw = appNameOrPath.trim()
  if (!raw) return { ok: false, message: 'اسم التطبيق فارغ.' }

  if (minimizeStudioFirst) {
    minimizeStudio()
    await sleep(80)
  }

  const lower = raw.toLowerCase()
  const mapped = APP_ALIASES[lower] ?? raw

  const learned = learnedApp(raw)
  if (learned && existsSync(learned) && !(await startTarget(learned, args))) {
    return { ok: true, message: `أُرسل أمر تشغيل التطبيق من مساره المحفوظ في الذاكرة: ${learned}` }
  }

  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(mapped) || /^ms-[a-z0-9-]+:/i.test(mapped)) {
    const verdict = externalUrlVerdict(mapped)
    if (!verdict.ok) return { ok: false, message: `${verdict.reason}: ${mapped}` }
    await shell.openExternal(verdict.url)
    return { ok: true, message: `فُتح البروتوكول/الرابط: ${mapped}` }
  }

  if (existsSync(mapped) && !(await startTarget(mapped, args))) {
    learnApp(raw, mapped)
    return { ok: true, message: `أُرسل أمر تشغيل البرنامج من المسار: ${mapped}` }
  }

  const shortcut = await findStartMenuShortcut(raw) || (mapped !== raw ? await findStartMenuShortcut(mapped) : null)
  if (shortcut && !(await startTarget(shortcut, args))) {
    learnApp(raw, shortcut)
    return { ok: true, message: `أُرسل أمر تشغيل التطبيق من قائمة ابدأ: ${shortcut}` }
  }

  const err = await startWithPowerShell(mapped, args)
  if (err) {
    return { ok: false, message: `تعذّر تشغيل "${raw}": ${err}. جرّب البحث عن مساره أو التحقق من اسمه.` }
  }
  return { ok: true, message: `أُرسل أمر تشغيل التطبيق: ${mapped}. لم يتحقق النظام من ظهور نافذته بعد` }
}
