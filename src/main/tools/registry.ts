import type { IntegrationId } from '@shared/types'
import type { ToolSchema } from '../providers/types'
import { integrationTools } from '../integrations/tools'
import { browserTools } from './browser'
import { computerTools } from './computer'
import { fileTools } from './files'
import { memoryTools } from './memory'
import { projectTools } from './project'
import { publishTools } from './publish'
import { shellTools } from './shell'
import { skillTools } from './skills'
import { subagentTools } from './subagent'
import { systemTools } from './system'
import type { Tool } from './types'
import { uploadTools } from './upload'
import { verifyTools } from './verify'
import { webTools } from './web'
import { worktreeTools } from './worktree'

export const ALL_TOOLS: Tool[] = [
  ...computerTools,
  ...memoryTools,
  ...projectTools,
  ...fileTools,
  ...shellTools,
  ...systemTools,
  ...webTools,
  ...publishTools,
  ...browserTools,
  ...uploadTools,
  ...verifyTools,
  ...skillTools,
  ...worktreeTools,
  ...subagentTools
]

const BY_NAME = new Map<string, Tool>()
for (const t of ALL_TOOLS) {
  if (BY_NAME.has(t.name)) throw new Error(`Duplicate tool name: ${t.name}`)
  BY_NAME.set(t.name, t)
}

export const allTools = (integrations?: IntegrationId[] | null): Tool[] => [...ALL_TOOLS, ...integrationTools(integrations)]

export const getTool = (name: string): Tool | undefined => BY_NAME.get(name) ?? integrationTools().find((t) => t.name === name)

export const toSchemas = (tools: Tool[]): ToolSchema[] =>
  tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.schema }))
