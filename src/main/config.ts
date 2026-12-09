import { homedir } from 'os'
import { join } from 'path'
import {
  DEFAULT_COMMAND_TIMEOUT_SEC,
  DEFAULT_COMPACT_AT_PERCENT,
  DEFAULT_MAX_OUTPUT_TOKENS,
  DEFAULT_MAX_RUN_MS,
  DEFAULT_MAX_STEPS,
  DEFAULT_MAX_TOTAL_STEPS,
  type ModelRef,
  type Settings
} from '@shared/types'

function defaultWorkspaceRoot(): string {
  return join(homedir(), 'nt')
}

export const DEFAULT_SETTINGS = (): Settings => ({
  language: 'ar',
  workspaceRoot: defaultWorkspaceRoot(),
  maxSteps: DEFAULT_MAX_STEPS,
  commandTimeoutSec: DEFAULT_COMMAND_TIMEOUT_SEC,
  maxOutputTokens: DEFAULT_MAX_OUTPUT_TOKENS,
  compactAtPercent: DEFAULT_COMPACT_AT_PERCENT,
  defaultModel: null,
  fallbackModel: null,
  permissionMode: 'ask',
  persona: '',
  studioPrompt: '',
  agentPrompt: '',
  maxRunMs: DEFAULT_MAX_RUN_MS,
  maxTotalStepsAcrossResumes: DEFAULT_MAX_TOTAL_STEPS
})

const bounded = (value: unknown, fallback: number, min: number, max: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback

export function normalizeSettings(s: Settings): Settings {
  const d = DEFAULT_SETTINGS()
  const text = (value: unknown, fallback: string): string => (typeof value === 'string' ? value.trim() : fallback)
  const ref = (value: unknown): ModelRef | null => {
    if (!value || typeof value !== 'object') return null
    const r = value as { providerId?: unknown; modelId?: unknown }
    return typeof r.providerId === 'string' && r.providerId.trim() && typeof r.modelId === 'string' && r.modelId.trim() ? { providerId: r.providerId, modelId: r.modelId } : null
  }
  return {
    language: s.language === 'en' ? 'en' : 'ar',
    workspaceRoot: text(s.workspaceRoot, d.workspaceRoot) || d.workspaceRoot,
    maxSteps: Math.floor(bounded(s.maxSteps, d.maxSteps, 1, 100_000)),
    commandTimeoutSec: Math.floor(bounded(s.commandTimeoutSec, d.commandTimeoutSec, 1, 86_400)),
    maxOutputTokens: Math.floor(bounded(s.maxOutputTokens, d.maxOutputTokens, 256, 2_000_000)),
    compactAtPercent: Math.floor(bounded(s.compactAtPercent, d.compactAtPercent, 10, 99)),
    maxRunMs: Math.floor(bounded(s.maxRunMs, d.maxRunMs, 60_000, 86_400_000)),
    maxTotalStepsAcrossResumes: Math.floor(bounded(s.maxTotalStepsAcrossResumes, d.maxTotalStepsAcrossResumes, 1, 1_000_000)),
    defaultModel: ref(s.defaultModel),
    fallbackModel: ref(s.fallbackModel),
    permissionMode: s.permissionMode === 'full' ? 'full' : 'ask',
    persona: text(s.persona, ''),
    studioPrompt: text(s.studioPrompt, ''),
    agentPrompt: text(s.agentPrompt, '')
  }
}

export const LIMITS = {
  toolOutputChars: 120000,
  uiOutputChars: 16000,
  llmConnectMs: 75_000,
  llmIdleMs: 180_000,
  llmTotalMs: 600_000,
  thinkingChars: 100_000,
  retryAttempts: 10
}

export const PRIMARY_ATTEMPTS = 10
export const FALLBACK_ATTEMPTS = 5
export const SUMMARIZER_ATTEMPTS = 4

const IDLE_MS_FIRST_ATTEMPTS = 90_000
export const IDLE_MS_PATIENT = 180_000

export function idleMsForAttempt(attempt: number): number {
  return attempt <= 2 ? IDLE_MS_FIRST_ATTEMPTS : IDLE_MS_PATIENT
}

export function compactAtThreshold(contextWindow: number, basePercent: number): number {
  if (contextWindow < 64_000) return Math.min(basePercent, 75)
  if (contextWindow < 128_000) return Math.min(basePercent, 80)
  return basePercent
}
