import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { registerHooks } from 'node:module'

const ROOT = new URL('..', import.meta.url).href
const stub = (code) => ({ url: 'data:text/javascript,' + encodeURIComponent(code), format: 'module', shortCircuit: true })

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '../store/db' || specifier === './db') return stub('export function db(){ throw new Error("db stub") }')
    if (specifier === '../store/providers') return stub('export function getSettings(){ return { workspaceRoot: process.cwd() } }')
    let s = specifier
    if (s.startsWith('@shared/')) s = ROOT + '/src/shared/' + s.slice('@shared/'.length) + '.ts'
    else if (s.startsWith('.') && !/\.(ts|mjs|js|json|cjs)$/.test(s)) s = new URL(s + '.ts', context.parentURL).href
    return nextResolve(s, context)
  }
})

const { undoLast } = await import(ROOT + '/src/main/workspace/projects.ts')

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' })
const commit = (cwd, msg) => git(cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', msg)

test('undoLast يحفظ التغييرات والملفات غير المتتبعة في فرع أمان قبل reset --hard', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'nt-undo-'))
  try {
    git(dir, 'init', '-q')
    writeFileSync(join(dir, 'tracked.txt'), 'v1')
    git(dir, 'add', '-A')
    commit(dir, 'base')
    writeFileSync(join(dir, 'tracked.txt'), 'v2-unsaved')
    writeFileSync(join(dir, 'untracked.txt'), 'new-unsaved')

    const r = await undoLast(dir)
    assert.equal(r.code, 0, r.text)
    assert.equal(readFileSync(join(dir, 'tracked.txt'), 'utf8'), 'v1', 'الملف المتتبع عاد إلى نقطة الاسترجاع')
    assert.equal(existsSync(join(dir, 'untracked.txt')), false, 'الملف غير المتتبع أُزيل من العمل')

    const branch = /nt-backup-[a-z0-9]+/.exec(r.text)?.[0]
    assert.ok(branch, `اسم النسخة في الرسالة: ${r.text}`)
    assert.equal(git(dir, 'show', `${branch}:tracked.txt`), 'v2-unsaved', 'التغييرات غير المحفوظة موجودة في فرع الأمان')
    assert.equal(git(dir, 'show', `${branch}:untracked.txt`), 'new-unsaved', 'الملفات غير المتتبعة موجودة في فرع الأمان')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('undoLast على شجرة نظيفة يرجع إلى الـ commit السابق مع فرع أمان', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'nt-undo-'))
  try {
    git(dir, 'init', '-q')
    writeFileSync(join(dir, 'a.txt'), 'one')
    git(dir, 'add', '-A')
    commit(dir, 'first')
    writeFileSync(join(dir, 'a.txt'), 'two')
    git(dir, 'add', '-A')
    commit(dir, 'second')

    const r = await undoLast(dir)
    assert.equal(r.code, 0, r.text)
    assert.equal(readFileSync(join(dir, 'a.txt'), 'utf8'), 'one')
    assert.match(r.text, /nt-backup-/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('undoLast في مستودع بلا commits يشرح بوضوح ولا يلمس الملفات', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'nt-undo-'))
  try {
    git(dir, 'init', '-q')
    writeFileSync(join(dir, 'wip.txt'), 'keep')
    const r = await undoLast(dir)
    assert.equal(r.code, 1)
    assert.match(r.text, /لا توجد نقطة استرجاع/)
    assert.equal(readFileSync(join(dir, 'wip.txt'), 'utf8'), 'keep')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
