import { safeStorage } from 'electron'
import { log, registerSecret } from '../logger'
import { db } from './db'

function available(): boolean {
  if (safeStorage.isEncryptionAvailable()) return true
  log.error('التشفير غير متاح على هذا الجهاز؛ لن تُحفظ الأسرار')
  return false
}

export function saveSecret(key: string, value: string): void {
  if (!value) return
  if (!available()) throw new Error('التشفير غير متاح على هذا الجهاز')
  registerSecret(value)
  db().put('secrets', key, { enc: safeStorage.encryptString(value).toString('base64') })
}

export function readSecret(key: string): string | null {
  const rec = db().get<{ enc: string }>('secrets', key)
  if (!rec || !safeStorage.isEncryptionAvailable()) return null
  try {
    const value = safeStorage.decryptString(Buffer.from(rec.enc, 'base64'))
    if (!value) return null
    registerSecret(value)
    return value
  } catch {
    try { db().del('secrets', key) } catch {}
    return null
  }
}

export function deleteSecret(key: string): void {
  db().del('secrets', key)
}
