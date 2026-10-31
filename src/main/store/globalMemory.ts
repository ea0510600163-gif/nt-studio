import { db } from './db'

interface GlobalMemory {
  prefs: Record<string, string>
}

export const readGlobalMemory = (): GlobalMemory => db().get<GlobalMemory>('kv', 'globalMemory') ?? { prefs: {} }

export function writeGlobalPreference(key: string, value: string): void {
  const memory = readGlobalMemory()
  memory.prefs[key] = value
  db().put('kv', 'globalMemory', memory)
}
