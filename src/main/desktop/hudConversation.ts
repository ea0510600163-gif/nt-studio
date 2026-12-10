import type { AgentEvent, ComputerAgentStatus } from '@shared/types'

export class HudConversation {
  sessionId = ''
  message = ''
  activity = ''
  tool = ''
  turn = 0
  status: ComputerAgentStatus = 'idle'
  private running = false
  private questions = new Map<string, string>()

  get ask() {
    return this.questions.entries().next().value
  }

  get isRunning() {
    return this.running
  }

  clear() {
    this.sessionId = ''
    this.questions.clear()
    this.message = ''
    this.activity = ''
    this.tool = ''
    this.running = false
    this.status = 'idle'
    this.turn++
  }

  select(sessionId: string) {
    if (sessionId === this.sessionId) return
    this.sessionId = sessionId
    this.questions.clear()
    this.message = ''
    this.activity = ''
    this.tool = ''
    this.running = false
    this.status = 'idle'
    this.turn++
  }

  apply(event: AgentEvent, owner?: string | null): boolean {
    if ((owner && event.sessionId !== owner) || (!owner && this.running && event.sessionId !== this.sessionId)) return false
    switch (event.t) {
      case 'text_reset':
      case 'text_delta':
      case 'assistant_done':
      case 'ask':
      case 'ask_answered':
      case 'status':
      case 'tool_start':
      case 'run_end':
        break
      default: return false
    }
    this.select(event.sessionId)
    switch (event.t) {
      case 'text_reset':
        this.turn++
        this.running = true
        this.status = 'thinking'
        this.message = ''
        this.activity = ''
        this.tool = ''
        break
      case 'text_delta': this.message = (this.message + event.text).slice(-4000); break
      case 'assistant_done':
        if (event.text !== undefined) this.message = event.text.slice(-4000)
        break
      case 'ask': this.questions.set(event.askId, event.question); break
      case 'ask_answered': this.questions.delete(event.askId); break
      case 'status':
        if (event.phase !== 'idle') this.status = event.phase === 'waiting' ? 'waiting' : event.phase === 'acting' || event.phase === 'testing' ? 'acting' : 'thinking'
        this.activity = event.label ?? ''
        break
      case 'tool_start':
        this.tool = event.name
        this.status = 'acting'
        break
      case 'run_end':
        this.running = false
        this.questions.clear()
        this.tool = ''
        this.activity = ''
        this.status = event.reason === 'done' ? 'done' : event.reason === 'error' ? 'error' : 'idle'
        break
    }
    return true
  }
}
