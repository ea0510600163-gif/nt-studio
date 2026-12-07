import type { IntegrationId } from '@shared/types'
import { namespacedToolName } from '@shared/integrations'

export interface IntegrationToolEntry {
  fullName: string
  platform: IntegrationId
  tool: string
  title: string
  description: string
  schema: Record<string, unknown>
  readOnly: boolean
  destructive: boolean
}

export type IntegrationToolSeed = Omit<IntegrationToolEntry, 'fullName' | 'platform'>

const index = new Map<string, IntegrationToolEntry>()
let version = 0

function uniqueName(platform: IntegrationId, tool: string): string {
  const base = namespacedToolName(platform, tool)
  if (!index.has(base)) return base
  for (let n = 2; ; n++) {
    const candidate = `${base.slice(0, 60)}_${n}`
    if (!index.has(candidate)) return candidate
  }
}

export function setPlatformTools(platform: IntegrationId, seeds: IntegrationToolSeed[]): void {
  for (const [key, entry] of index) if (entry.platform === platform) index.delete(key)
  for (const seed of seeds) {
    const fullName = uniqueName(platform, seed.tool)
    index.set(fullName, { ...seed, fullName, platform })
  }
  version++
}

export function clearPlatformTools(platform: IntegrationId): void {
  let changed = false
  for (const [key, entry] of index) {
    if (entry.platform !== platform) continue
    index.delete(key)
    changed = true
  }
  if (changed) version++
}

export const integrationToolEntry = (name: string): IntegrationToolEntry | undefined => index.get(name)
export const allIntegrationToolEntries = (): IntegrationToolEntry[] => [...index.values()]
export const toolIndexVersion = (): number => version
