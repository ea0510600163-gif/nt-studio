import { test } from 'node:test'
import assert from 'node:assert/strict'
import { authHeaders, endpointUrl, isAzureOpenAi, isMadarEndpoint, normalizeBase } from '../src/shared/endpoint.ts'
import { MADAR_ENDPOINT } from '../src/shared/accountService.ts'

test('normalizeBase يقبل الجذر و/v1 ويجرّد عملية كاملة ملصوقة', () => {
  assert.equal(normalizeBase('https://api.openai.com'), 'https://api.openai.com')
  assert.equal(normalizeBase('https://api.openai.com/v1/'), 'https://api.openai.com/v1')
  assert.equal(normalizeBase('https://api.openai.com/v1/chat/completions'), 'https://api.openai.com/v1')
  assert.equal(normalizeBase('https://api.anthropic.com/v1/messages'), 'https://api.anthropic.com/v1')
  assert.equal(normalizeBase('https://generativelanguage.googleapis.com/v1beta/openai/models'), 'https://generativelanguage.googleapis.com/v1beta/openai')
})

test('OpenAI: الجذر بلا /v1 ينتهي إلى المسار الصحيح', () => {
  assert.equal(endpointUrl('https://api.openai.com', 'openai', 'chat'), 'https://api.openai.com/v1/chat/completions')
  assert.equal(endpointUrl('https://api.openai.com/v1', 'openai', 'chat'), 'https://api.openai.com/v1/chat/completions')
  assert.equal(endpointUrl('https://api.openai.com/v1/chat/completions', 'openai', 'chat'), 'https://api.openai.com/v1/chat/completions')
})

test('Anthropic: الجذر و/v1 والـ base المخصص مثل DeepSeek Anthropic', () => {
  assert.equal(endpointUrl('https://api.anthropic.com', 'anthropic', 'messages'), 'https://api.anthropic.com/v1/messages')
  assert.equal(endpointUrl('https://api.anthropic.com/v1', 'anthropic', 'messages'), 'https://api.anthropic.com/v1/messages')
  assert.equal(endpointUrl('https://api.deepseek.com/anthropic', 'anthropic', 'messages'), 'https://api.deepseek.com/anthropic/v1/messages')
  assert.equal(endpointUrl('https://api.anthropic.com', 'anthropic', 'models'), 'https://api.anthropic.com/v1/models')
})

test('البوابات الموثّقة: OpenRouter وGemini وGroq وOllama', () => {
  assert.equal(endpointUrl('https://openrouter.ai/api/v1', 'openai', 'chat'), 'https://openrouter.ai/api/v1/chat/completions')
  assert.equal(endpointUrl('https://generativelanguage.googleapis.com/v1beta/openai', 'openai', 'chat'), 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions')
  assert.equal(endpointUrl('https://api.groq.com/openai/v1', 'openai', 'chat'), 'https://api.groq.com/openai/v1/chat/completions')
  assert.equal(endpointUrl('http://localhost:11434', 'openai', 'chat'), 'http://localhost:11434/v1/chat/completions')
})

test('قوائم النماذج وResponses تستخدم نفس الأساس الصحيح', () => {
  assert.equal(endpointUrl('https://api.openai.com', 'openai', 'models'), 'https://api.openai.com/v1/models')
  assert.equal(endpointUrl('https://generativelanguage.googleapis.com/v1beta/openai', 'openai', 'models'), 'https://generativelanguage.googleapis.com/v1beta/openai/models')
  assert.equal(endpointUrl('https://api.openai.com/v1', 'responses', 'responses'), 'https://api.openai.com/v1/responses')
})

test('المسار الجذري (bare) يلغي إضافة /v1 عند الجذر وبعده', () => {
  assert.equal(endpointUrl('http://127.0.0.1:8899', 'openai', 'chat', true), 'http://127.0.0.1:8899/chat/completions')
  assert.equal(endpointUrl('http://127.0.0.1:8899', 'openai', 'models', true), 'http://127.0.0.1:8899/models')
  assert.equal(endpointUrl('http://127.0.0.1:8899/gw', 'anthropic', 'messages', true), 'http://127.0.0.1:8899/gw/messages')
  assert.equal(endpointUrl('http://127.0.0.1:8899', 'openai', 'chat'), 'http://127.0.0.1:8899/v1/chat/completions')
})

test('Azure: api-version تلقائي وترويسة api-key', () => {
  const base = 'https://res.openai.azure.com/openai/deployments/dep'
  assert.equal(isAzureOpenAi(base), true)
  assert.equal(endpointUrl(base, 'openai', 'chat'), 'https://res.openai.azure.com/openai/deployments/dep/chat/completions?api-version=2024-10-21')
  const withVersion = `${base}?api-version=2025-01-01-preview`
  assert.equal(endpointUrl(withVersion, 'openai', 'chat'), 'https://res.openai.azure.com/openai/deployments/dep/chat/completions?api-version=2025-01-01-preview')
  assert.deepEqual(authHeaders('openai', base, 'k'), { 'api-key': 'k' })
})

test('Madar يستخدم مسار Edge Function المباشر ولا يضيف /v1/chat/completions', () => {
  assert.equal(isMadarEndpoint(MADAR_ENDPOINT), true)
  assert.equal(endpointUrl(MADAR_ENDPOINT, 'openai', 'chat'), MADAR_ENDPOINT)
  assert.equal(endpointUrl(MADAR_ENDPOINT, 'openai', 'models'), MADAR_ENDPOINT)
})

test('الترويسات: Bearer للعادي وx-api-key لأنثروبيك وبلا مفتاح لا ترويسة', () => {
  assert.deepEqual(authHeaders('openai', 'https://api.openai.com/v1', 'sk'), { authorization: 'Bearer sk' })
  assert.deepEqual(authHeaders('responses', 'https://api.openai.com/v1', 'sk'), { authorization: 'Bearer sk' })
  assert.deepEqual(authHeaders('anthropic', 'https://api.anthropic.com', 'sk'), { 'x-api-key': 'sk', authorization: 'Bearer sk' })
  assert.deepEqual(authHeaders('openai', 'http://localhost:11434/v1', ''), {})
})
