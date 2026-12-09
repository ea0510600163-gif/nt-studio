// Supabase Edge Function: nt-chat
//
// OpenAI-compatible proxy for the built-in "NT Studio" model.
// The upstream provider key lives ONLY in this function's secrets; the app
// never sees it. Every request reserves credits first and settles afterwards.
//
// Deploy: supabase functions deploy nt-chat --no-verify-jwt
// (the function verifies the user JWT itself through supabase.auth.getUser)

import { createClient } from 'npm:@supabase/supabase-js@2.90.0'
import { creditRates, creditsFor, env, estimateTokens, json, preflight, supabaseKeys } from '../_shared/util.ts'

const ALLOWED_FIELDS = [
  'messages',
  'temperature',
  'top_p',
  'stop',
  'tools',
  'tool_choice',
  'response_format',
  'presence_penalty',
  'frequency_penalty',
  'seed'
] as const

const MAX_MESSAGES = 200
const MAX_PROMPT_CHARS = 400_000
const REQUESTS_PER_MINUTE = 20
const FREE_REQUESTS_PER_DAY = 40
const MAX_OUTPUT_TOKENS = 20_000
const DEFAULT_OUTPUT_TOKENS = 1_024
// Prompt + tool definitions overhead of the NT Studio agent loop.
const PROMPT_OVERHEAD_TOKENS = 2_000

function objectValue(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

function usageTokens(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : fallback
}

Deno.serve(async (req: Request): Promise<Response> => {
  const pre = preflight(req)
  if (pre) return pre
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)

  const supabaseUrl = env('SUPABASE_URL')
  const { publishable, secret } = supabaseKeys()
  // Experimental defaults match supabase/.env.example; set the env vars to override.
  const upstreamBase = env('UPSTREAM_BASE_URL', 'https://api.subq.ai/v1')
  const upstreamKey = env('UPSTREAM_API_KEY')
  const upstreamModel = env('UPSTREAM_MODEL', 'subq-savant-1.4')
  const rates = creditRates() ?? { inputPerMillion: 0.14, outputPerMillion: 0.28, creditUsd: 0.001 }

  if (!supabaseUrl || !publishable || !secret || !upstreamKey) {
    return json({ error: 'server_not_configured' }, 500)
  }

  // --- identity -------------------------------------------------------------
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim()
  if (!token) return json({ error: 'unauthorized' }, 401)

  const admin = createClient(supabaseUrl, secret, { auth: { persistSession: false } })
  const userClient = createClient(supabaseUrl, publishable, {
    auth: { persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` } }
  })

  const { data: userData, error: userError } = await userClient.auth.getUser(token)
  const user = userData?.user
  if (userError || !user) return json({ error: 'unauthorized' }, 401)
  if (!user.email_confirmed_at) return json({ error: 'email_not_verified' }, 403)
  if ((user as { is_anonymous?: boolean }).is_anonymous) return json({ error: 'anonymous_not_allowed' }, 403)

  // --- profile (rate limits are enforced atomically inside claim_reservation) -
  const { data: profile, error: profileError } = await admin
    .from('profiles')
    .select('plan_id, subscription_status, credits, reserved, lifetime_access')
    .eq('user_id', user.id)
    .maybeSingle()
  if (profileError) return json({ error: 'usage_service_error' }, 503)
  if (!profile) return json({ error: 'no_profile' }, 403)
  const lifetime = profile.lifetime_access === true

  // --- request --------------------------------------------------------------
  const rawBody = await req.text().catch(() => '')
  if (rawBody.length > 512_000) return json({ error: 'context_too_large' }, 413)
  let body: Record<string, unknown> | null = null
  try {
    body = rawBody ? (JSON.parse(rawBody) as Record<string, unknown>) : null
  } catch {
    body = null
  }
  if (!body || !Array.isArray(body.messages) || body.messages.length === 0) {
    return json({ error: 'bad_request', message: 'messages required' }, 400)
  }
  if (body.messages.length > MAX_MESSAGES) return json({ error: 'bad_request', message: 'too many messages' }, 400)

  const requestedMax = Number(body.max_tokens ?? body.max_completion_tokens ?? DEFAULT_OUTPUT_TOKENS)
  const maxTokens = Math.min(Math.max(Number.isFinite(requestedMax) ? Math.floor(requestedMax) : DEFAULT_OUTPUT_TOKENS, 1), MAX_OUTPUT_TOKENS)
  const isSubqModel = upstreamModel.toLowerCase() === 'subq-savant-1.4'
  const payload: Record<string, unknown> = { model: upstreamModel }
  for (const key of ALLOWED_FIELDS) {
    if (body[key] !== undefined) payload[key] = body[key]
  }
  payload.max_tokens = maxTokens
  payload.stream = body.stream !== false
  if (isSubqModel) payload.temperature = 1
  else if (payload.stream) payload.stream_options = { include_usage: true }

  const promptText = JSON.stringify(payload)
  if (promptText.length > MAX_PROMPT_CHARS) return json({ error: 'context_too_large' }, 413)
  const estInput = Math.ceil(estimateTokens(promptText) * 1.25) + PROMPT_OVERHEAD_TOKENS
  const reserve = creditsFor(estInput, maxTokens, rates)

  const requestId = crypto.randomUUID()
  const { data: reservation, error: reserveError } = await admin.rpc('claim_reservation', {
    p_user: user.id,
    p_request_id: requestId,
    p_model: upstreamModel,
    p_amount: lifetime ? 0 : reserve,
    p_apply_daily: !lifetime && profile.subscription_status !== 'active',
    p_minute_limit: REQUESTS_PER_MINUTE,
    p_daily_limit: FREE_REQUESTS_PER_DAY
  })
  if (reserveError) return json({ error: 'credit_service_error' }, 500)
  if (!reservation?.ok) {
    if (reservation?.error === 'rate_limited') return json({ error: 'rate_limited' }, 429, { 'x-nt-request-id': requestId })
    if (reservation?.error === 'daily_limit')
      return json({ error: 'daily_limit', message: 'Subscribe for more credits' }, 429, { 'x-nt-request-id': requestId })
    return json(
      {
        error: reservation?.error === 'insufficient_credits' ? 'insufficient_credits' : (reservation?.error ?? 'reservation_failed'),
        available: reservation?.available ?? 0,
        required: reservation?.required ?? reserve,
        message: 'Top up your credits to continue'
      },
      402,
      { 'x-nt-request-id': requestId }
    )
  }

  const releaseReservation = async () => {
    const { error } = await admin.rpc('release_credits', { p_request_id: requestId })
    if (error) console.error('NT Studio credit release failed:', requestId, error.code ?? 'release_failed')
  }

  const settleReservation = async (inputTokens: number, outputTokens: number) => {
    const { data, error } = await admin.rpc('settle_credits', {
      p_request_id: requestId,
      p_input_tokens: inputTokens,
      p_output_tokens: outputTokens,
      p_credits: creditsFor(inputTokens, outputTokens, rates),
      p_model: upstreamModel
    })
    if (error || data?.ok !== true) {
      await releaseReservation()
      throw new Error('credit_settlement_failed')
    }
  }

  // --- forward (whitelisted fields only; the model is always ours) ----------
  let upstream: Response
  try {
    upstream = await fetch(`${upstreamBase.replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${upstreamKey}` },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(120000)
    })
  } catch {
    await releaseReservation()
    return json({ error: 'upstream_unreachable' }, 502, { 'x-nt-request-id': requestId })
  }

  if (!upstream.ok || !upstream.body) {
    await upstream.body?.cancel()
    await releaseReservation()
    return json({ error: 'upstream_error', status: upstream.status }, 502, { 'x-nt-request-id': requestId })
  }

  const responseHeaders: Record<string, string> = {
    'x-nt-request-id': requestId,
    'x-nt-credits-reserved': String(reserve)
  }

  // --- non-streaming: settle before answering -------------------------------
  if (!payload.stream) {
    let data: Record<string, unknown>
    try {
      const parsed: unknown = await upstream.json()
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('invalid_upstream_response')
      data = parsed as Record<string, unknown>
    } catch {
      await releaseReservation()
      return json({ error: 'invalid_upstream_response' }, 502, { 'x-nt-request-id': requestId })
    }
    const usage = objectValue(data.usage)
    const choices = Array.isArray(data.choices) ? data.choices : []
    const message = objectValue(objectValue(choices[0]).message)
    const inTok = usageTokens(usage.prompt_tokens, estInput)
    const outTok = usageTokens(usage.completion_tokens, estimateTokens(JSON.stringify(message)))
    try {
      await settleReservation(inTok, outTok)
    } catch {
      return json({ error: 'credit_settlement_failed' }, 503, { 'x-nt-request-id': requestId })
    }
    return json(data, 200, responseHeaders)
  }

  // --- streaming: pass through and settle on the final usage chunk ----------
  let buffer = ''
  const decoder = new TextDecoder()
  let usage: Record<string, unknown> | null = null
  let outputText = ''
  let done = false

  const consumeLine = (line: string) => {
    if (!line.startsWith('data:')) return
    const raw = line.slice(5).trim()
    if (!raw) return
    if (raw === '[DONE]') {
      done = true
      return
    }
    const parsed = objectValue(JSON.parse(raw))
    if (parsed.usage !== undefined) usage = objectValue(parsed.usage)
    for (const choice of Array.isArray(parsed.choices) ? parsed.choices : []) {
      const delta = objectValue(objectValue(choice).delta)
      if (typeof delta.content === 'string') outputText += delta.content
      if (typeof delta.reasoning === 'string') outputText += delta.reasoning
      if (typeof delta.reasoning_content === 'string') outputText += delta.reasoning_content
      for (const call of Array.isArray(delta.tool_calls) ? delta.tool_calls : []) {
        const args = objectValue(objectValue(call).function).arguments
        if (typeof args === 'string') outputText += args
      }
    }
  }

  const consumeChunk = (text: string) => {
    buffer += text
    let idx = buffer.indexOf('\n')
    while (idx >= 0) {
      const line = buffer.slice(0, idx).trim()
      buffer = buffer.slice(idx + 1)
      consumeLine(line)
      idx = buffer.indexOf('\n')
    }
  }

  const reader = upstream.body.getReader()
  let forwarded = false
  let settlementClaimed = false
  const claimSettlement = (): boolean => {
    if (settlementClaimed) return false
    settlementClaimed = true
    return true
  }
  const settleForwarded = async () => {
    if (!claimSettlement()) return
    if (!forwarded) {
      await releaseReservation()
      return
    }
    try {
      const inTok = usageTokens(usage?.prompt_tokens, estInput)
      const outTok = usageTokens(usage?.completion_tokens, estimateTokens(outputText))
      await settleReservation(inTok, outTok)
    } catch (e) {
      console.error('NT Studio partial settle failed:', requestId, e instanceof Error ? e.message : 'unknown_error')
    }
  }
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const next = await reader.read()
        if (next.done) {
          consumeChunk(decoder.decode())
          if (buffer.trim()) consumeLine(buffer.trim())
          if (!done) throw new Error('upstream_stream_incomplete')
          if (claimSettlement()) {
            const inTok = usageTokens(usage?.prompt_tokens, estInput)
            const outTok = usageTokens(usage?.completion_tokens, estimateTokens(outputText))
            await settleReservation(inTok, outTok)
          }
          controller.close()
          return
        }
        consumeChunk(decoder.decode(next.value, { stream: true }))
        controller.enqueue(next.value)
        forwarded = true
      } catch (error) {
        await settleForwarded()
        controller.error(error)
      }
    },
    async cancel() {
      await reader.cancel().catch(() => {})
      await settleForwarded()
    }
  })

  return new Response(stream, {
    status: 200,
    headers: {
      ...responseHeaders,
      'access-control-allow-origin': '*',
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-store'
    }
  })
})
