import { app } from 'electron'
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { join } from 'path'
import { log } from '../logger'

export interface Db {
  kind: 'sqlite' | 'json'
  get<T>(coll: string, id: string): T | undefined
  put(coll: string, id: string, val: unknown): void
  del(coll: string, id: string): void
  all<T>(coll: string): T[]
  msgs<T>(sessionId: string): T[]
  msgAppend(sessionId: string, items: unknown[]): void
  msgReplace(sessionId: string, items: unknown[]): void
  msgDelete(sessionId: string): void
  flushNow(): void
}

class SqliteDb implements Db {
  kind = 'sqlite' as const
  private d: any
  private cache = new Map<string, any>()
  private sequences = new Map<string, number>()
  constructor(file: string, Database: any) {
    this.d = new Database(file)
    try {
      this.d.pragma('journal_mode = WAL')
      this.d.pragma('synchronous = NORMAL')
      this.d.exec(`
        CREATE TABLE IF NOT EXISTS docs (coll TEXT NOT NULL, id TEXT NOT NULL, json TEXT NOT NULL, PRIMARY KEY (coll, id));
        CREATE TABLE IF NOT EXISTS messages (session_id TEXT NOT NULL, seq INTEGER NOT NULL, json TEXT NOT NULL, PRIMARY KEY (session_id, seq));
      `)
    } catch (e) {
      this.d.close()
      throw e
    }
  }
  stmt(sql: string) {
    let s = this.cache.get(sql)
    if (!s) this.cache.set(sql, (s = this.d.prepare(sql)))
    return s
  }
  get<T>(coll: string, id: string) {
    const r = this.stmt('SELECT json FROM docs WHERE coll=? AND id=?').get(coll, id)
    if (!r) return undefined
    try {
      return JSON.parse(r.json) as T
    } catch (e) {
      log.error(`سجل تالف في ${coll}/${id}`, String(e))
      return undefined
    }
  }
  put(coll: string, id: string, val: unknown) {
    this.stmt('INSERT INTO docs(coll,id,json) VALUES(?,?,?) ON CONFLICT(coll,id) DO UPDATE SET json=excluded.json').run(coll, id, JSON.stringify(val))
  }
  del(coll: string, id: string) {
    this.stmt('DELETE FROM docs WHERE coll=? AND id=?').run(coll, id)
  }
  all<T>(coll: string) {
    const out: T[] = []
    for (const r of this.stmt('SELECT json FROM docs WHERE coll=? ORDER BY rowid').all(coll) as { json: string }[]) {
      try {
        out.push(JSON.parse(r.json) as T)
      } catch (e) {
        log.error(`سجل تالف في ${coll}`, String(e))
      }
    }
    return out
  }
  msgs<T>(sid: string) {
    const out: T[] = []
    for (const r of this.stmt('SELECT json FROM messages WHERE session_id=? ORDER BY seq').all(sid) as { json: string }[]) {
      try {
        out.push(JSON.parse(r.json) as T)
      } catch (e) {
        log.error(`رسالة تالفة في الجلسة ${sid}`, String(e))
      }
    }
    return out
  }
  msgAppend(sid: string, items: unknown[]) {
    if (!items.length) return
    const max = this.sequences.get(sid) ?? (this.stmt('SELECT COALESCE(MAX(seq),-1) AS m FROM messages WHERE session_id=?').get(sid).m as number)
    const ins = this.stmt('INSERT INTO messages(session_id,seq,json) VALUES(?,?,?)')
    this.d.transaction(() => items.forEach((m, i) => ins.run(sid, max + 1 + i, JSON.stringify(m))))()
    this.sequences.set(sid, max + items.length)
  }
  msgReplace(sid: string, items: unknown[]) {
    const ins = this.stmt('INSERT INTO messages(session_id,seq,json) VALUES(?,?,?)')
    this.d.transaction(() => {
      this.stmt('DELETE FROM messages WHERE session_id=?').run(sid)
      items.forEach((m, i) => ins.run(sid, i, JSON.stringify(m)))
    })()
    this.sequences.set(sid, items.length - 1)
  }
  msgDelete(sid: string) {
    this.stmt('DELETE FROM messages WHERE session_id=?').run(sid)
    this.sequences.delete(sid)
  }
  flushNow() {}
}

type JsonStore = { docs: Record<string, Record<string, unknown>>; msgs: Record<string, unknown[]> }

function parseStore(text: string): JsonStore {
  const v = JSON.parse(text)
  if (!v || typeof v !== 'object' || !v.docs || typeof v.docs !== 'object' || !v.msgs || typeof v.msgs !== 'object') {
    throw new Error('شكل ملف البيانات غير صالح')
  }
  return v as JsonStore
}

function backupPath(file: string) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  let candidate = `${file}.corrupt-${stamp}`
  for (let i = 1; existsSync(candidate); i++) candidate = `${file}.corrupt-${stamp}-${i}`
  return candidate
}

class JsonDb implements Db {
  kind = 'json' as const
  private data: JsonStore = { docs: {}, msgs: {} }
  private timer: NodeJS.Timeout | null = null
  private file: string
  private corrupt = false
  constructor(file: string) {
    this.file = file
    if (!existsSync(file)) return
    try {
      this.data = parseStore(readFileSync(file, 'utf8'))
    } catch (e) {
      this.corrupt = true
      log.error('ملف البيانات تالف، سيُنقل إلى نسخة احتياطية قبل أول حفظ', String(e))
    }
  }
  private flush() {
    if (this.timer) return
    this.timer = setTimeout(() => {
      this.timer = null
      this.write()
    }, 250)
  }
  private write() {
    try {
      if (this.corrupt) {
        if (existsSync(this.file)) renameSync(this.file, backupPath(this.file))
        this.corrupt = false
      }
      const tmp = this.file + '.tmp'
      const fd = openSync(tmp, 'w')
      try {
        writeFileSync(fd, JSON.stringify(this.data))
        fsyncSync(fd)
      } finally {
        closeSync(fd)
      }
      renameSync(tmp, this.file)
    } catch (e) {
      log.error('فشل حفظ ملف البيانات', String(e))
    }
  }
  flushNow() {
    if (this.timer) { clearTimeout(this.timer); this.timer = null }
    this.write()
  }
  get<T>(c: string, id: string) {
    const v = this.data.docs[c]?.[id]
    return v === undefined ? undefined : (structuredClone(v) as T)
  }
  put(c: string, id: string, v: unknown) {
    ;(this.data.docs[c] ??= {})[id] = structuredClone(v)
    this.flush()
  }
  del(c: string, id: string) {
    delete this.data.docs[c]?.[id]
    this.flush()
  }
  all<T>(c: string) {
    return structuredClone(Object.values(this.data.docs[c] ?? {})) as T[]
  }
  msgs<T>(sid: string) {
    return structuredClone(this.data.msgs[sid] ?? []) as T[]
  }
  msgAppend(sid: string, items: unknown[]) {
    ;(this.data.msgs[sid] ??= []).push(...structuredClone(items))
    this.flush()
  }
  msgReplace(sid: string, items: unknown[]) {
    this.data.msgs[sid] = structuredClone(items)
    this.flush()
  }
  msgDelete(sid: string) {
    delete this.data.msgs[sid]
    this.flush()
  }
}

const CORRUPT_SQLITE_CODES = new Set(['SQLITE_CORRUPT', 'SQLITE_NOTADB'])

function isSqliteError(e: unknown) {
  return e instanceof Error && 'code' in e && typeof e.code === 'string' && e.code.startsWith('SQLITE_')
}

function sqliteUnavailable(e: unknown) {
  log.warn('better-sqlite3 غير متاح، سيُستخدم ملف JSON بدلاً منه', String(e))
  return null
}

function isTransientLock(e: unknown) {
  return e instanceof Error && 'code' in e && typeof (e as { code?: unknown }).code === 'string' &&
    ['SQLITE_BUSY', 'SQLITE_LOCKED', 'SQLITE_IOERR', 'SQLITE_IOERR_LOCK'].includes((e as { code: string }).code)
}

function sleepSync(ms: number): void {
  try {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Math.max(0, Math.min(ms, 1000)))
  } catch {}
}

function openSqlite(file: string): SqliteDb | null {
  let Database: any
  try {
    Database = require('better-sqlite3')
  } catch (e) {
    if (existsSync(file)) {
      log.error('ملف قاعدة البيانات موجود لكن محرك SQLite غير متاح — إيقاف صريح بدل فتح مخزن JSON منفصل يفقد البيانات عند عودة المحرك', file)
      throw new Error('قاعدة بيانات موجودة على هذا الجهاز لكن محركها (better-sqlite3) غير متاح. أعد تثبيت التطبيق أو شغّل npm rebuild better-sqlite3 — لم تُفتح قاعدة بديلة حتى لا تضيع بياناتك.')
    }
    return sqliteUnavailable(e)
  }
  for (let attempt = 1; ; attempt++) {
    try {
      return new SqliteDb(file, Database)
    } catch (e) {
      if (isTransientLock(e) && attempt < 3) {
        sleepSync(250)
        continue
      }
      if (!isSqliteError(e)) return sqliteUnavailable(e)
      if (!CORRUPT_SQLITE_CODES.has((e as { code: string }).code)) throw e
      if (attempt >= 4) throw e
      log.error('ملف قاعدة البيانات تالف أو غير قابل للفتح، سيُنقل إلى نسخة احتياطية', String(e))
      for (const path of [file, `${file}-wal`, `${file}-shm`]) {
        if (!existsSync(path)) continue
        try {
          renameSync(path, backupPath(path))
        } catch (renameErr) {
          log.error(`تعذّر نقل ملف قاعدة البيانات التالف ${path} إلى نسخة احتياطية`, String(renameErr))
        }
      }
    }
  }
}

let instance: Db | null = null
export function db(): Db {
  if (instance) return instance
  const dir = app.getPath('userData')
  mkdirSync(dir, { recursive: true })
  instance = openSqlite(join(dir, 'nt-studio.db')) ?? new JsonDb(join(dir, 'nt-studio.json'))
  log.info(`قاعدة البيانات: ${instance.kind}`)
  return instance
}

export function flushOnQuit() {
  instance?.flushNow()
}
