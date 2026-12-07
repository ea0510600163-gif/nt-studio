import { PLATFORMS } from '@shared/integrations'
import type { IntegrationId } from '@shared/types'
import type { Tool } from '../tools/types'
import { fail, ok } from '../tools/types'
import { errMsg } from '../util/index'
import { callIntegrationTool } from './hub'
import { allIntegrationToolEntries, toolIndexVersion } from './toolIndex'

let cache: { version: number; byPlatform: Map<IntegrationId, Tool[]> } | null = null

function indexed(): Map<IntegrationId, Tool[]> {
  const version = toolIndexVersion()
  if (cache?.version === version) return cache.byPlatform
  const byPlatform = new Map<IntegrationId, Tool[]>()
  for (const entry of allIntegrationToolEntries()) {
    const list = byPlatform.get(entry.platform) ?? []
    list.push({
      name: entry.fullName,
      description: `[${PLATFORMS[entry.platform].name.en}] ${entry.description || entry.title}`,
      schema: entry.schema,
      phase: 'acting',
      parallel: entry.readOnly,
      async run(input, ctx) {
        try {
          const res = await callIntegrationTool(entry.fullName, input, ctx.signal)
          return res.isError ? fail(res.text) : ok(res.text)
        } catch (e) {
          return fail(`تعذّر تنفيذ العملية عبر ${PLATFORMS[entry.platform].name.en}: ${errMsg(e)}`)
        }
      }
    })
    byPlatform.set(entry.platform, list)
  }
  cache = { version, byPlatform }
  return byPlatform
}

export function integrationTools(enabled?: IntegrationId[] | null): Tool[] {
  const byPlatform = indexed()
  if (!enabled) return [...byPlatform.values()].flat()
  return enabled.flatMap((id) => byPlatform.get(id) ?? [])
}
