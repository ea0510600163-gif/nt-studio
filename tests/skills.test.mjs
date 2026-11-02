import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DEFAULT_SKILL_FILES, importSkillFile, listSkills, saveSkill } from '../src/main/agent/skills.ts'

const makeDir = () => mkdtempSync(join(tmpdir(), 'nt-skills-'))

test('حفظ مهارة ثنائية الاسم يولد سطور #ar و >ar', () => {
  const dir = makeDir()
  try {
    const saved = saveSkill(dir, {
      id: 'pdf-tools',
      label: 'PDF Tools',
      labelAr: 'أدوات PDF',
      description: 'Merge and split PDFs',
      descriptionAr: 'دمج وتقسيم ملفات PDF',
      content: '- Merge two pdfs.\n- Split pages.'
    })
    assert.equal(saved.label, 'PDF Tools')
    assert.equal(saved.labelAr, 'أدوات PDF')
    assert.equal(saved.descriptionAr, 'دمج وتقسيم ملفات PDF')
    const raw = readFileSync(join(dir, 'pdf-tools.md'), 'utf8')
    assert.match(raw, /^# PDF Tools$/m)
    assert.match(raw, /^#ar أدوات PDF$/m)
    assert.match(raw, /^>ar /m)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('ملف قديم بلا سطور عربية يبقى متوافقاً', () => {
  const dir = makeDir()
  try {
    writeFileSync(join(dir, 'legacy.md'), '# Legacy Skill\n> Old desc\n\n- Do things.\n', 'utf8')
    const [s] = listSkills(dir)
    assert.equal(s.label, 'Legacy Skill')
    assert.equal(s.labelAr, undefined)
    assert.equal(s.description, 'Old desc')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('إعادة الحفظ من المحرر لا تفقد الاسم العربي', () => {
  const dir = makeDir()
  try {
    const first = saveSkill(dir, { id: 's1', label: 'EN', labelAr: 'عربي', description: 'd', descriptionAr: 'وصف', content: '- step.' })
    const again = saveSkill(dir, { id: first.id, label: 'EN2', labelAr: 'عربي2', description: 'd2', descriptionAr: 'وصف2', content: first.content })
    assert.equal(again.labelAr, 'عربي2')
    assert.match(readFileSync(join(dir, 's1.md'), 'utf8'), /^# EN2$/m)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('الاستيراد يحفظ الملف الأصلي كما هو', () => {
  const dir = makeDir()
  try {
    const src = join(dir, 'src-note.md')
    const raw = '# My Note\n\nSome body.\n'
    writeFileSync(src, raw, 'utf8')
    const s = importSkillFile(dir, src)
    assert.equal(s.label, 'My Note')
    assert.equal(readFileSync(join(dir, `${s.id}.md`), 'utf8'), raw)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('default skill-creator template is bilingual with quality gate', () => {
  const tpl = DEFAULT_SKILL_FILES['skill-creator']
  assert.ok(tpl.includes('#ar '))
  assert.ok(tpl.includes('Quality gate'))
  assert.ok(tpl.includes('Anti-patterns'))
  const dir = makeDir()
  try {
    writeFileSync(join(dir, 'skill-creator.md'), tpl, 'utf8')
    const [s] = listSkills(dir)
    assert.equal(s.label, 'Skill Creator')
    assert.ok((s.labelAr ?? '').length > 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
