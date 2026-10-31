import { shell } from 'electron'
import { log } from '../logger'
import { externalUrlVerdict } from './externalUrl'

export async function openExternalUrl(raw: string): Promise<string | null> {
  const verdict = externalUrlVerdict(raw)
  if (!verdict.ok) {
    log.warn('رُفض فتح رابط خارجي', `${verdict.reason}: ${raw}`)
    return `${verdict.reason}: ${raw}`
  }
  try {
    await shell.openExternal(verdict.url)
    return null
  } catch (e) {
    log.warn('تعذّر فتح رابط خارجي', `${verdict.url}: ${String(e)}`)
    return `تعذّر فتح الرابط: ${String(e)}`
  }
}
