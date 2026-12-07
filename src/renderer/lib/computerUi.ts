import type { ComputerAgentStatus, Lang } from '@shared/types'

type StatusTone = 'brass' | 'jade' | 'coral' | 'sky' | 'mute'

export function statusMeta(status: ComputerAgentStatus, lang: Lang): { label: string; tone: StatusTone } {
  const ar = lang === 'ar'
  switch (status) {
    case 'thinking':
      return { label: ar ? 'يحلّل ويخطّط' : 'Analyzing & planning', tone: 'brass' }
    case 'acting':
      return { label: ar ? 'ينفّذ' : 'Executing', tone: 'jade' }
    case 'waiting':
      return { label: ar ? 'بانتظار تأكيدك' : 'Waiting for you', tone: 'sky' }
    case 'paused':
      return { label: ar ? 'متوقف مؤقتاً' : 'Paused', tone: 'brass' }
    case 'takeover':
      return { label: ar ? 'الجهاز بين يديك' : 'You have control', tone: 'sky' }
    case 'done':
      return { label: ar ? 'مهمة منجزة' : 'Task done', tone: 'jade' }
    case 'error':
      return { label: ar ? 'خطأ في التنفيذ' : 'Execution error', tone: 'coral' }
    default:
      return { label: ar ? 'جاهز للعمل' : 'Ready', tone: 'mute' }
  }
}

export function formatElapsed(ms: number): string {
  const totalSec = Math.max(0, Math.floor((ms || 0) / 1000))
  const mm = String(Math.floor(totalSec / 60)).padStart(2, '0')
  const ss = String(totalSec % 60).padStart(2, '0')
  return `${mm}:${ss}`
}
