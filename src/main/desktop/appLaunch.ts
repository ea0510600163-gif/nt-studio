import { shell } from 'electron'
import { execFile } from 'child_process'
import { existsSync, readdirSync, statSync } from 'fs'
import { join } from 'path'
import { learnApp, learnedApp } from '../agent/agentNotes'
import { sleep } from '../util/index'
import { externalUrlVerdict } from '../util/externalUrl'
import { APP_ALIASES } from './appAliases'

export function findStartMenuShortcut(query: string): string | null {
  const q = query.trim().toLowerCase()
  if (!q) return null
  const roots = [
    process.env['ProgramData'] ? join(process.env['ProgramData'], 'Microsoft', 'Windows', 'Start Menu', 'Programs') : '',
    process.env['APPDATA'] ? join(process.env['APPDATA'], 'Microsoft', 'Windows', 'Start Menu', 'Programs') : '',
    process.env['LOCALAPPDATA'] ? join(process.env['LOCALAPPDATA'], 'Programs') : ''
  ].filter((p) => p && existsSync(p))

  const matches: { path: string; score: number }[] = []
  const walk = (dir: string, depth: number) => {
    if (depth > 3 || matches.length > 25) return
    let entries: string[] = []
    try {
      entries = readdirSync(dir)
    } catch {
      return
    }
    for (const name of entries) {
      const full = join(dir, name)
      let st
      try {
        st = statSync(full)
      } catch {
        continue
      }
      if (st.isDirectory()) {
        walk(full, depth + 1)
      } else if (/\.(lnk|exe)$/i.test(name)) {
        const base = name.replace(/\.(lnk|exe)$/i, '').toLowerCase()
        if (base === q) matches.push({ path: full, score: 100 })
        else if (base.startsWith(q)) matches.push({ path: full, score: 80 })
        else if (base.includes(q)) matches.push({ path: full, score: 60 })
      }
    }
  }
  for (const r of roots) walk(r, 0)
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

  const shortcut = findStartMenuShortcut(raw) || (mapped !== raw ? findStartMenuShortcut(mapped) : null)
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
