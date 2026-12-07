import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PRESETS, inferModel } from '../src/shared/models.ts'
import { catalogIssues } from './helpers/catalogIssues.mjs'

const at = (name) => PRESETS.find((p) => p.name === name)

test('SubQ Savant 1.4 إعداد جاهز بمواصفات الموقع الرسمي', () => {
  const p = at('SubQ Savant')
  assert.ok(p, 'لا يوجد إعداد SubQ')
  assert.equal(p.baseUrl, 'https://api.subq.ai/v1')
  assert.equal(p.apiStyle, 'openai')
  assert.equal(p.keyUrl, 'https://console.subq.ai')
  assert.equal(p.docsUrl, 'https://docs.subq.ai/using-the-api/generate-text/')
  const model = p.models.find((m) => m.id === 'subq-savant-1.4')
  assert.ok(model, 'لا يوجد النموذج subq-savant-1.4')
  assert.equal(model.contextWindow, 4_000_000)
  assert.equal(model.vision, true)
  assert.equal(model.tools, true)
  assert.deepEqual(model.cost, { input: 0.1, output: 0.5, cacheRead: 0.01 })
})

test('المزوّدون الجاهزون يغطون المنصات المطلوبة', () => {
  const expected = {
    OpenAI: 'https://api.openai.com/v1',
    Anthropic: 'https://api.anthropic.com',
    DeepSeek: 'https://api.deepseek.com',
    'DeepSeek (Anthropic)': 'https://api.deepseek.com/anthropic',
    'Google Gemini': 'https://generativelanguage.googleapis.com/v1beta/openai',
    Grok: 'https://api.x.ai/v1',
    Groq: 'https://api.groq.com/openai/v1',
    Mistral: 'https://api.mistral.ai/v1',
    OpenRouter: 'https://openrouter.ai/api/v1'
  }
  for (const [name, baseUrl] of Object.entries(expected)) assert.equal(at(name)?.baseUrl, baseUrl, name)
  assert.equal(PRESETS.length, 14)
})

test('كل مزوّد جاهز بمفتاح له رابط مفتاح ووثائق رسميان', () => {
  for (const p of PRESETS.filter((x) => x.keyUrl)) {
    assert.match(p.keyUrl, /^https:\/\//, `${p.name}: رابط المفتاح`)
    assert.match(p.docsUrl, /^https:\/\//, `${p.name}: رابط الوثائق`)
    assert.ok(p.summary?.ar && p.summary?.en, `${p.name}: وصف`)
  }
  assert.ok(PRESETS.filter((p) => p.keyUrl).length >= 9)
})

test('نماذج المزوّدين الجاهزين سليمة البنية', () => {
  for (const p of PRESETS) {
    if (!p.models) continue
    assert.deepEqual(catalogIssues({ ...p, models: p.models.map((m) => ({ ...m, apiStyle: m.apiStyle ?? p.apiStyle })) }), [], p.name)
  }
})

test('نمط الدعوة يطابق المنصات التي تخدم Responses فقط', () => {
  assert.equal(at('Grok').apiStyle, 'responses')
  assert.equal(at('DeepSeek (Anthropic)').models.every((m) => m.apiStyle === 'anthropic'), true)
  assert.equal(at('Anthropic').models.every((m) => m.apiStyle === 'anthropic'), true)
})

test('استنتاج النموذج يعرف SubQ تلقائيا', () => {
  const m = inferModel('subq-savant-1.4')
  assert.equal(m.contextWindow, 4_000_000)
  assert.equal(m.vision, true)
  assert.equal(m.tools, true)
})
