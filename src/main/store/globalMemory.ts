import { db } from './db'

interface GlobalMemory {
  prefs: Record<string, string>
}

export const readGlobalMemory = (): GlobalMemory => {
  const m = db().get<GlobalMemory>('kv', 'globalMemory')
  const prefs = m?.prefs && typeof m.prefs === 'object' && !Array.isArray(m.prefs) ? m.prefs : {}
  return { prefs: Object.fromEntries(Object.entries(prefs).filter(([k, v]) => k && typeof v === 'string')) }
}

export function writeGlobalPreference(key: string, value: string): void {
  const memory = readGlobalMemory()
  memory.prefs[key] = value
  db().put('kv', 'globalMemory', memory)
}
