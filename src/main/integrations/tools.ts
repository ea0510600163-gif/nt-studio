import { PLATFORMS } from '@shared/integrations'
import type { Tool } from '../tools/types'
import { fail, ok } from '../tools/types'
import { errMsg } from '../util/index'
import { callIntegrationTool } from './hub'
import { allIntegrationToolEntries, toolIndexVersion } from './toolIndex'

let cache: { version: number; tools: Tool[] } | null = null

export function integrationTools(): Tool[] {
  const version = toolIndexVersion()
  if (cache?.version === version) return cache.tools
  const tools = allIntegrationToolEntries().map<Tool>((entry) => ({
    name: entry.fullName,
    description: `[${PLATFORMS[entry.platform].name.en}] ${entry.description || entry.title}`,
    schema: entry.schema,
    phase: 'acting',
    async run(input, ctx) {
      try {
        const res = await callIntegrationTool(entry.fullName, input, ctx.signal)
        return res.isError ? fail(res.text) : ok(res.text)
      } catch (e) {
        return fail(`تعذّر تنفيذ العملية عبر ${PLATFORMS[entry.platform].name.en}: ${errMsg(e)}`)
      }
    }
  }))
  cache = { version, tools }
  return tools
}
