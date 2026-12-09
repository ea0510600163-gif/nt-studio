import type {
  AgentEvent,
  AppInfo,
  ApprovalRequest,
  Bounds,
  ComputerControlAction,
  ComputerState,
  DeviceKind,
  FileNode,
  HudPayload,
  ImageAttachment,
  IntegrationId,
  IntegrationState,
  LoadedSession,
  LocalAgentInfo,
  ModelInfo,
  ModelRef,
  PickedFile,
  PickedFolder,
  PreviewState,
  ProcInfo,
  ProjectInfo,
  ProviderInput,
  ProviderPublic,
  SessionInfo,
  SessionMode,
  Settings,
  SkillInfo
} from './types'

export const EVENT_CHANNELS = [
  'agent:event',
  'account:changed',
  'account:wallet-changed',
  'account:welcome-granted',
  'preview:state',
  'computer:state',
  'computer:hud',
  'computer:hudMotion',
  'ui:focus',
  'fs:changed',
  'term:data',
  'term:procs',
  'providers:changed',
  'skills:changed',
  'integrations:changed',
  'permission:request',
  'window:state'
] as const
export type EventChannel = (typeof EVENT_CHANNELS)[number]

export interface TestResult {
  ok: boolean
  message: string
}

export interface AccountState {
  authenticated: boolean
  email: string | null
  lastEmail: string | null
  pending: boolean
  error: string | null
}

export interface AccountWallet {
  plan_id: string
  subscription_status: string
  credits: number
  reserved: number
  available: number
  current_period_end: string | null
  lifetime_access?: boolean
}

export interface AccountActivation {
  status: 'applied' | 'stale'
  delta?: number
}

export interface AccountWalletEvent {
  wallet: AccountWallet | null
  error: string | null
}

export interface NtApi {
  account: {
    state(): Promise<AccountState>
    wallet(): Promise<AccountWallet>
    activateLicense(licenseKey: string): Promise<AccountActivation>
    signIn(): Promise<void>
    signOut(): Promise<void>
    deleteAccount(): Promise<void>
    openCheckout(plan: string | null): Promise<void>
  }
  providers: {
    list(): Promise<ProviderPublic[]>
    save(input: ProviderInput): Promise<ProviderPublic>
    remove(id: string): Promise<void>
    test(id: string, modelId?: string): Promise<TestResult>
    fetchModels(input: Pick<ProviderInput, 'baseUrl' | 'apiKey' | 'apiStyle' | 'id'>): Promise<ModelInfo[]>
  }
  agents: {
    scan(): Promise<LocalAgentInfo[]>
    link(id: string, modelIds: string[]): Promise<ProviderPublic>
  }
  settings: {
    get(): Promise<Settings>
    set(patch: Partial<Settings>): Promise<Settings>
    defaults(): Promise<{ studioPrompt: string; agentPrompt: string; workspaceRoot: string }>
  }
  skills: {
    list(): Promise<SkillInfo[]>
    save(input: { id: string; label: string; labelAr?: string; description: string; descriptionAr?: string; content: string }): Promise<SkillInfo>
    remove(id: string): Promise<void>
    import(): Promise<{ imported: SkillInfo[]; failed: string[] }>
  }
  projects: {
    list(): Promise<(ProjectInfo & { sessionId: string | null })[]>
    open(projectId: string, currentSessionId?: string | null): Promise<LoadedSession>
    import(): Promise<LoadedSession | null>
    undo(projectId: string): Promise<string>
    reveal(projectId: string): Promise<void>
    delete(projectId: string): Promise<{ removed: boolean; sessions: number }>
    deleteAll(): Promise<{ removed: number; sessions: number; failed: string[] }>
  }
  sessions: {
    create(mode?: SessionMode): Promise<LoadedSession>
    createForProject(projectId: string): Promise<LoadedSession>
    openLatest(mode?: SessionMode): Promise<LoadedSession>
    load(sessionId: string): Promise<LoadedSession>
    list(): Promise<SessionInfo[]>
    deleteAll(): Promise<number>
    setIntegrations(sessionId: string, ids: IntegrationId[]): Promise<SessionInfo>
  }
  agent: {
    send(sessionId: string, text: string, model?: ModelRef, images?: ImageAttachment[]): Promise<void>
    regenerate(sessionId: string, model?: ModelRef): Promise<void>
    stop(sessionId: string): Promise<void>
    resume(sessionId: string, model?: ModelRef): Promise<void>
    answer(askId: string, value: string): Promise<void>
    emergencyStop(): Promise<void>
  }
  permission: {
    answer(requestId: string, ok: boolean): Promise<void>
  }
  integrations: {
    list(): Promise<IntegrationState[]>
    connect(id: IntegrationId): Promise<IntegrationState[]>
    submitToken(id: IntegrationId, token: string): Promise<IntegrationState[]>
    submitClient(id: IntegrationId, clientId: string, clientSecret: string): Promise<IntegrationState[]>
    cancel(id: IntegrationId): Promise<IntegrationState[]>
    disconnect(id: IntegrationId): Promise<IntegrationState[]>
    refresh(id: IntegrationId): Promise<IntegrationState[]>
  }
  preview: {
    setBounds(b: Bounds): Promise<void>
    setSuppressed(v: boolean): Promise<void>
    setDevice(d: DeviceKind): Promise<void>
    reload(): Promise<void>
    external(): Promise<string | null>
    close(): Promise<void>
    state(): Promise<PreviewState>
  }
  computer: {
    state(): Promise<ComputerState>
    control(action: ComputerControlAction, sessionId?: string): Promise<ComputerState>
  }
  hud: {
    payload(): Promise<HudPayload | null>
    control(action: ComputerControlAction): Promise<void>
    setExpanded(expanded: boolean): Promise<void>
    setPanelHeight(height: number): Promise<void>
    quit(): Promise<void>
    setInteractive(interactive: boolean): Promise<void>
    hide(): Promise<void>
    answer(askId: string, value: string): Promise<void>
    dragStart(x: number, y: number): Promise<void>
    dragMove(x: number, y: number): Promise<void>
    dragEnd(): Promise<void>
  }
  window: {
    minimize(): Promise<void>
    toggleMaximize(): Promise<void>
    close(): Promise<void>
    isMaximized(): Promise<boolean>
  }
  app: {
    info(): Promise<AppInfo>
    openDataFolder(which: 'data' | 'logs'): Promise<string | null>
  }
  fs: {
    tree(sessionId: string): Promise<FileNode[]>
    read(sessionId: string, path: string): Promise<string>
    pickFiles(): Promise<PickedFile[]>
    pickFolder(): Promise<PickedFolder | null>
  }
  term: {
    procs(): Promise<ProcInfo[]>
    replay(procId: string): Promise<string>
    input(procId: string, data: string): Promise<void>
    stop(procId: string): Promise<void>
  }
  on<T = unknown>(channel: EventChannel, cb: (payload: T) => void): () => void
}

export type { AgentEvent, ApprovalRequest }
