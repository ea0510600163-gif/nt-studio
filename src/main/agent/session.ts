import type { IntegrationId, ModelRef, ProjectInfo, SessionInfo, SessionMode, TodoItem } from '@shared/types'
import { db } from '../store/db'
import { getProject } from '../workspace/projects'
import type { Msg } from '../providers/types'
import { uid } from '../util/index'
import { normalizeMemory, type AgentMemory } from './agentMemory'

interface SessionMeta {
  id: string
  projectId: string | null
  title: string
  updatedAt: number
  resumable: boolean
  plan: TodoItem[]
  model: ModelRef | null
  cumulativeSteps: number
  mode?: SessionMode
  memory?: AgentMemory | null
  cost?: number
  integrations?: IntegrationId[] | null
}

interface PendingUserMessage {
  text: string
  images?: { mediaType: string; data: string }[]
}

export class Session {
  running = false
  abort: AbortController | null = null
  pending: PendingUserMessage[] = []
  asks = new Map<string, (v: string) => void>()
  children = new Set<AbortController>()
  private childAbortHandlers = new Map<AbortController, () => void>()
  project: ProjectInfo | null = null
  id: string
  projectId: string | null
  title: string
  messages: Msg[]
  plan: TodoItem[]
  model: ModelRef | null
  resumable: boolean
  updatedAt: number
  cumulativeSteps: number
  mode: SessionMode
  memory: AgentMemory | null
  cost: number
  integrations: IntegrationId[] | null
  constructor(
    id: string,
    projectId: string | null,
    title: string,
    messages: Msg[] = [],
    plan: TodoItem[] = [],
    model: ModelRef | null = null,
    resumable = false,
    updatedAt = Date.now(),
    cumulativeSteps = 0,
    mode: SessionMode = 'studio',
    memory: AgentMemory | null = null,
    cost = 0,
    integrations: IntegrationId[] | null = null
  ) {
    this.id = id
    this.projectId = projectId
    this.title = title
    this.messages = messages
    this.plan = plan
    this.model = model
    this.resumable = resumable
    this.updatedAt = updatedAt
    this.cumulativeSteps = cumulativeSteps
    this.mode = mode
    this.memory = memory
    this.cost = cost
    this.integrations = integrations
    if (projectId) this.project = getProject(projectId) ?? null
  }
  meta(): SessionMeta {
    return { id: this.id, projectId: this.projectId, title: this.title, updatedAt: this.updatedAt, resumable: this.resumable, plan: this.plan, model: this.model, cumulativeSteps: this.cumulativeSteps, mode: this.mode, memory: this.memory, cost: this.cost, integrations: this.integrations }
  }
  info(): SessionInfo {
    return { id: this.id, projectId: this.projectId, title: this.title, updatedAt: this.updatedAt, running: this.running, mode: this.mode, integrations: this.integrations }
  }
  save() {
    this.updatedAt = Date.now()
    db().put('sessions', this.id, this.meta())
  }
  linkChild(): AbortController {
    const c = new AbortController()
    const onAbort = () => c.abort()
    if (this.abort?.signal.aborted) c.abort()
    else if (this.abort) {
      this.abort.signal.addEventListener('abort', onAbort, { once: true })
      this.childAbortHandlers.set(c, onAbort)
    }
    this.children.add(c)
    return c
  }
  unlinkChild(c: AbortController) {
    const onAbort = this.childAbortHandlers.get(c)
    if (onAbort) this.abort?.signal.removeEventListener('abort', onAbort)
    this.childAbortHandlers.delete(c)
    this.children.delete(c)
  }
  abortAll() {
    for (const c of [...this.children]) {
      try { c.abort() } catch {}
    }
    this.children.clear()
    this.childAbortHandlers.clear()
    this.abort?.abort()
  }
}

const live = new Map<string, Session>()
const LIVE_CAP = 8

function remember(s: Session) {
  live.set(s.id, s)
  if (live.size <= LIVE_CAP) return
  for (const [id, x] of [...live].sort((a, b) => a[1].updatedAt - b[1].updatedAt)) {
    if (id === s.id || x.running) continue
    live.delete(id)
    break
  }
}

const DEFAULT_TITLES = new Set(['محادثة جديدة', 'إيجنت الكمبيوتر', 'وكيل المتصفح'])

export function isDefaultSessionTitle(title: string): boolean {
  return DEFAULT_TITLES.has(title)
}

export function createSession(mode: SessionMode = 'studio'): Session {
  const s = new Session(uid('ses_'), null, mode === 'agent' ? 'إيجنت الكمبيوتر' : 'محادثة جديدة')
  s.mode = mode
  remember(s)
  s.save()
  return s
}

export function getSession(id: string): Session | undefined {
  const hit = live.get(id)
  if (hit) return hit
  const m = db().get<SessionMeta>('sessions', id)
  if (!m) return undefined
  const s = new Session(m.id, m.projectId, m.title, db().msgs<Msg>(id), Array.isArray(m.plan) ? m.plan : [], m.model ?? null, m.resumable, m.updatedAt, m.cumulativeSteps ?? 0, m.mode ?? 'studio', normalizeMemory(m.memory), m.cost ?? 0, Array.isArray(m.integrations) ? m.integrations : null)
  remember(s)
  return s
}

export function openOrCreate(mode: SessionMode = 'studio'): Session {
  const all = listSessions()
  const m =
    mode === 'agent'
      ? all.find((x) => x.mode === 'agent')
      : all.find((x) => x.mode !== 'agent' && (x.projectId || !isDefaultSessionTitle(x.title)))
  if (m) {
    const s = getSession(m.id)
    if (s) return s
  }
  return createSession(mode)
}

export function pruneEmptySessions(keepRecent = 5): number {
  const metas = db().all<SessionMeta>('sessions').sort((a, b) => b.updatedAt - a.updatedAt)
  let removed = 0
  for (const m of metas.slice(keepRecent)) {
    if (m.projectId || !isDefaultSessionTitle(m.title) || live.has(m.id)) continue
    db().msgDelete(m.id)
    db().del('sessions', m.id)
    removed++
  }
  return removed
}

export function deleteAllSessions(): number {
  let removed = 0
  for (const m of db().all<SessionMeta>('sessions')) {
    const s = live.get(m.id)
    if (s?.running) continue
    db().msgDelete(m.id)
    db().del('sessions', m.id)
    if (s) live.delete(m.id)
    removed++
  }
  return removed
}

export function deleteSessionsForProject(projectId: string): number {
  let removed = 0
  for (const m of db().all<SessionMeta>('sessions')) {
    if (m.projectId !== projectId) continue
    const s = live.get(m.id)
    if (s?.running) continue
    db().msgDelete(m.id)
    db().del('sessions', m.id)
    if (s) live.delete(m.id)
    removed++
  }
  return removed
}

export const listSessions = (): SessionInfo[] =>
  db().all<SessionMeta>('sessions').sort((a, b) => b.updatedAt - a.updatedAt).map((m) => ({ id: m.id, projectId: m.projectId, title: m.title, updatedAt: m.updatedAt, running: live.get(m.id)?.running ?? false, mode: m.mode ?? 'studio', integrations: m.integrations ?? null }))

export function latestSessionForProject(projectId: string): Session | undefined {
  const m = db().all<SessionMeta>('sessions').filter((x) => x.projectId === projectId).sort((a, b) => b.updatedAt - a.updatedAt)[0]
  return m ? getSession(m.id) : undefined
}

export const allLive = () => [...live.values()]
