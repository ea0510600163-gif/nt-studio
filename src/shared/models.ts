import type { ApiStyle, ModelInfo } from './types'
import { CODECRAFT, OPENCODE_GO } from './catalogs'
import { MADAR_ENDPOINT } from './accountService'

export function inferModel(id: string): ModelInfo {
  const s = id.toLowerCase()
  if (/^subq-savant/.test(s)) return { id, tools: true, vision: true, contextWindow: 4_000_000, maxOutput: 2_000_000 }
  const vision = /vision|-vl|vl-|gpt-4o|gpt-4\.1|gpt-5|claude|gemini|pixtral|llava|omni|gemma-3|llama-4|grok-4/.test(s)
  let contextWindow = 128000
  if (/claude/.test(s)) contextWindow = 200000
  else if (/gemini|gpt-4\.1|llama-4/.test(s)) contextWindow = 1000000
  else if (/gpt-4-turbo|gpt-4o|gpt-5|deepseek|qwen|kimi|glm|mistral|grok/.test(s)) contextWindow = 128000
  else if (/gpt-3\.5/.test(s)) contextWindow = 16000
  return { id, tools: !/instruct-v0|base$|embed|whisper|tts|dall/.test(s), vision, contextWindow, maxOutput: 64_000 }
}

export interface Preset {
  name: string
  nameAr?: string
  baseUrl: string
  apiStyle: ApiStyle
  opencode?: boolean
  models?: ModelInfo[]
  keyUrl?: string
  docsUrl?: string
}

const O = 'openai' as const
const A = 'anthropic' as const

const m = (
  id: string,
  contextWindow: number,
  maxOutput: number,
  opts: { tools?: boolean; vision?: boolean; apiStyle?: ApiStyle; cost?: ModelInfo['cost'] } = {}
): ModelInfo => ({
  id,
  tools: opts.tools ?? true,
  vision: opts.vision ?? false,
  contextWindow,
  apiStyle: opts.apiStyle ?? O,
  maxOutput,
  cost: opts.cost
})

const DEEPSEEK_MODELS = [
  m('deepseek-flash', 1_000_000, 384_000, { vision: true, cost: { input: 0.3, output: 1.2, cacheRead: 0.006 } }),
  m('deepseek-v4-pro', 1_000_000, 384_000, { cost: { input: 1.32, output: 3.96, cacheRead: 0.044 } })
]
const DEEPSEEK_ANTHROPIC_MODELS = DEEPSEEK_MODELS.map((model) => ({ ...model, apiStyle: 'anthropic' as const }))

export const PRESETS: Preset[] = [
  {
    name: 'Madar',
    nameAr: 'مدار',
    baseUrl: MADAR_ENDPOINT,
    apiStyle: 'openai',
    models: [m('nt-studio-madar', 128_000, 20_000, { vision: true })]
  },
  {
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    apiStyle: 'openai',
    keyUrl: 'https://platform.openai.com/api-keys',
    docsUrl: 'https://platform.openai.com/docs/models',
    models: [
      m('gpt-6.2-astra', 1_050_000, 128_000, { vision: true, cost: { input: 8, output: 40 } }),
      m('gpt-6.2-sol', 1_050_000, 128_000, { vision: true, cost: { input: 2, output: 10 } }),
      m('gpt-6.1-terra', 1_050_000, 128_000, { vision: true, cost: { input: 1, output: 5 } }),
      m('gpt-6-luna', 1_050_000, 128_000, { vision: true, cost: { input: 0.1, output: 0.5 } })
    ]
  },
  {
    name: 'Anthropic',
    baseUrl: 'https://api.anthropic.com',
    apiStyle: 'anthropic',
    keyUrl: 'https://console.anthropic.com/settings/keys',
    docsUrl: 'https://docs.anthropic.com/en/about-claude/models/overview',
    models: [
      m('claude-fable-5-2', 1_000_000, 128_000, { apiStyle: A, vision: true, cost: { input: 8, output: 40 } }),
      m('claude-opus-5-5', 1_000_000, 128_000, { apiStyle: A, vision: true, cost: { input: 4, output: 20 } }),
      m('claude-sonnet-5-5', 1_000_000, 128_000, { apiStyle: A, vision: true, cost: { input: 2, output: 10 } }),
      m('claude-haiku-5-5', 1_000_000, 128_000, { apiStyle: A, vision: true, cost: { input: 0.1, output: 0.5 } })
    ]
  },
  {
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com',
    apiStyle: 'openai',
    keyUrl: 'https://platform.deepseek.com/api_keys',
    docsUrl: 'https://api-docs.deepseek.com/quick_start/pricing',
    models: DEEPSEEK_MODELS
  },
  {
    name: 'DeepSeek (Anthropic)',
    baseUrl: 'https://api.deepseek.com/anthropic',
    apiStyle: 'anthropic',
    keyUrl: 'https://platform.deepseek.com/api_keys',
    docsUrl: 'https://api-docs.deepseek.com/guides/anthropic_api/',
    models: DEEPSEEK_ANTHROPIC_MODELS
  },
  {
    name: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    apiStyle: 'openai',
    keyUrl: 'https://aistudio.google.com/apikey',
    docsUrl: 'https://ai.google.dev/gemini-api/docs/models',
    models: [
      m('gemini-4-carbon', 1_000_000, 65_536, { vision: true }),
      m('gemini-4-neon', 1_000_000, 65_536, { vision: true }),
      m('gemini-4-hydrogen', 1_000_000, 65_536, { vision: true })
    ]
  },
  {
    name: 'Grok',
    nameAr: 'غروك',
    baseUrl: 'https://api.x.ai/v1',
    apiStyle: 'responses',
    keyUrl: 'https://console.x.ai/team/default/api-keys',
    docsUrl: 'https://docs.grok.com/developers/models',
    models: [m('grok-4.7', 500_000, 128_000, { vision: true, cost: { input: 2, output: 6, cacheRead: 0.5 } })]
  },
  {
    name: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    apiStyle: 'openai',
    keyUrl: 'https://console.groq.com/keys',
    docsUrl: 'https://console.groq.com/docs/models',
    models: [
      m('openai/gpt-oss-120b', 131_072, 65_536, { cost: { input: 0.33, output: 0.71 } }),
      m('openai/gpt-oss-20b', 131_072, 65_536, { cost: { input: 0.17, output: 0.36 } }),
      m('llama-3.1-8b-instant', 131_072, 131_072),
      m('llama-3.3-70b-versatile', 131_072, 32_768),
      m('qwen/qwen3.8-27b', 131_072, 16_384, { vision: true, cost: { input: 0.8, output: 4 } })
    ]
  },
  {
    name: 'Mistral',
    baseUrl: 'https://api.mistral.ai/v1',
    apiStyle: 'openai',
    keyUrl: 'https://console.mistral.ai/api-keys/',
    docsUrl: 'https://docs.mistral.ai/models',
    models: [
      m('mistral-large-4-0', 1_000_000, 65_536, { vision: true, cost: { input: 0.7, output: 2.1, cacheRead: 0.07 } }),
      m('mistral-small-4-0-26-03', 256_000, 65_536, { vision: true, cost: { input: 0.15, output: 0.6 } })
    ]
  },
  {
    name: 'Meta',
    baseUrl: 'https://api.meta.ai/v1',
    apiStyle: 'openai',
    keyUrl: 'https://dev.meta.ai/api/auth/login',
    docsUrl: 'https://dev.meta.ai/docs/authentication',
    models: [
      m('muse-ember-1.1', 1_048_576, 524_288, { vision: true, cost: { input: 0.07, output: 0.35, cacheRead: 0.002 } })
    ]
  },
  {
    name: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    apiStyle: 'openai',
    keyUrl: 'https://openrouter.ai/keys',
    docsUrl: 'https://openrouter.ai/docs/api-reference/overview',
    models: [
      m('openai/gpt-4o', 128_000, 65_536, { vision: true }),
      m('anthropic/claude-sonnet-4.5', 1_000_000, 65_536, { vision: true })
    ]
  },
  { name: 'OpenCode Go', baseUrl: OPENCODE_GO.baseUrl, apiStyle: OPENCODE_GO.apiStyle, opencode: true, models: OPENCODE_GO.models },
  { name: 'CodeCraft API', baseUrl: CODECRAFT.baseUrl, apiStyle: CODECRAFT.apiStyle, models: CODECRAFT.models },
  { name: 'محلي (Ollama)', baseUrl: 'http://localhost:11434/v1', apiStyle: 'openai' },
  { name: 'Ollama Cloud', baseUrl: 'https://ollama.com/v1', apiStyle: 'openai' }
]
