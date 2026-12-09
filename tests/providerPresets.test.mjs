import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PRESETS, inferModel } from '../src/shared/models.ts'
import { catalogIssues } from './helpers/catalogIssues.mjs'

const at = (name) => PRESETS.find((p) => p.name === name)

test('SubQ remains behind Madar and is not offered as a direct client preset', () => {
  assert.equal(at('SubQ Savant'), undefined)
  assert.equal(at('Madar')?.models[0]?.id, 'nt-studio-madar')
  assert.equal(at('Madar')?.models[0]?.maxOutput, 20_000)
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
    Meta: 'https://api.meta.ai/v1',
    OpenRouter: 'https://openrouter.ai/api/v1'
  }
  for (const [name, baseUrl] of Object.entries(expected)) assert.equal(at(name)?.baseUrl, baseUrl, name)
  assert.equal(PRESETS.length, 15)
  assert.equal(at('Meta')?.apiStyle, 'openai')
  assert.equal(at('Meta')?.models[0]?.id, 'muse-ember-1.1')
  assert.equal(at('Madar')?.apiStyle, 'openai')
  assert.equal(at('Madar')?.models[0]?.id, 'nt-studio-madar')
  assert.equal(at('Madar')?.models[0]?.maxOutput, 20_000)
})

test('كل مزوّد جاهز بمفتاح له رابط مفتاح ووثائق رسميان', () => {
  for (const p of PRESETS.filter((x) => x.keyUrl)) {
    assert.match(p.keyUrl, /^https:\/\//, `${p.name}: رابط المفتاح`)
    assert.match(p.docsUrl, /^https:\/\//, `${p.name}: رابط الوثائق`)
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
