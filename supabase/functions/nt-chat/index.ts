// Supabase Edge Function: nt-chat
//
// OpenAI-compatible proxy for the built-in "NT Studio" model.
// The upstream provider key lives ONLY in this function's secrets; the app
// never sees it. Every request reserves credits first and settles afterwards.
//
// Deploy: supabase functions deploy nt-chat --no-verify-jwt
// (the function verifies the user JWT itself through supabase.auth.getUser)

import { createClient } from 'npm:@supabase/supabase-js@2'
import { creditsFor, env, estimateTokens, json, preflight } from '../_shared/util.ts'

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
const MAX_OUTPUT_TOKENS = 8_192
const DEFAULT_OUTPUT_TOKENS = 1_024
// Prompt + tool definitions overhead of the NT Studio agent loop.
const PROMPT_OVERHEAD_TOKENS = 2_000

Deno.serve(async (req: Request): Promise<Response> => {
  const pre = preflight(req)
  if (pre) return pre
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)

  const supabaseUrl = env('SUPABASE_URL')
  const anonKey = env('SUPABASE_ANON_KEY')
  const serviceKey = env('SUPABASE_SERVICE_ROLE_KEY')
  const upstreamBase = env('UPSTREAM_BASE_URL')
  const upstreamKey = env('UPSTREAM_API_KEY')
  const upstreamModel = env('UPSTREAM_MODEL')

  if (!supabaseUrl || !anonKey || !serviceKey || !upstreamBase || !upstreamKey || !upstreamModel) {
    return json({ error: 'server_not_configured' }, 500)
  }

  // --- identity -------------------------------------------------------------
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim()
  if (!token) return json({ error: 'unauthorized' }, 401)

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } })
  const userClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` } }
  })

  const { data: userData, error: userError } = await userClient.auth.getUser(token)
  const user = userData?.user
  if (userError || !user) return json({ error: 'unauthorized' }, 401)
  if (!user.email_confirmed_at) return json({ error: 'email_not_verified' }, 403)

  // --- abuse limits ---------------------------------------------------------
  const minuteAgo = new Date(Date.now() - 60_000).toISOString()
  const { count: lastMinute } = await admin
    .from('usage_events')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', user.id)
    .gte('created_at', minuteAgo)
  if ((lastMinute ?? 0) >= REQUESTS_PER_MINUTE) return json({ error: 'rate_limited' }, 429)

  const { data: profile } = await admin
    .from('profiles')
    .select('plan_id, subscription_status, credits, reserved')
    .eq('user_id', user.id)
    .maybeSingle()
  if (!profile) return json({ error: 'no_profile' }, 403)

  if (profile.subscription_status !== 'active') {
    const dayAgo = new Date(Date.now() - 86_400_000).toISOString()
    const { count: today } = await admin
      .from('usage_events')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .gte('created_at', dayAgo)
    if ((today ?? 0) >= FREE_REQUESTS_PER_DAY) {
      return json({ error: 'daily_limit', message: 'Subscribe for more credits' }, 429)
    }
  }

  // --- request --------------------------------------------------------------
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
  if (!body || !Array.isArray(body.messages) || body.messages.length === 0) {
    return json({ error: 'bad_request', message: 'messages required' }, 400)
  }
  if (body.messages.length > MAX_MESSAGES) return json({ error: 'bad_request', message: 'too many messages' }, 400)

  const promptText = JSON.stringify(body.messages)
  if (promptText.length > MAX_PROMPT_CHARS) return json({ error: 'context_too_large' }, 413)

  const requestedMax = Number(body.max_tokens ?? body.max_completion_tokens ?? DEFAULT_OUTPUT_TOKENS)
  const maxTokens = Math.min(Math.max(Number.isFinite(requestedMax) ? requestedMax : DEFAULT_OUTPUT_TOKENS, 1), MAX_OUTPUT_TOKENS)
  const estInput = estimateTokens(promptText) + PROMPT_OVERHEAD_TOKENS
  const reserve = creditsFor(estInput, maxTokens)

  const requestId = crypto.randomUUID()
  const { data: reservation, error: reserveError } = await admin.rpc('reserve_credits', {
    p_user: user.id,
    p_amount: reserve,
    p_request_id: requestId
  })
  if (reserveError) return json({ error: 'credit_service_error' }, 500)
  if (!reservation?.ok) {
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

  // --- forward (whitelisted fields only; the model is always ours) ----------
  const payload: Record<string, unknown> = { model: upstreamModel }
  for (const key of ALLOWED_FIELDS) {
    if (body[key] !== undefined) payload[key] = body[key]
  }
  payload.max_tokens = maxTokens
  payload.stream = body.stream !== false
  if (payload.stream) payload.stream_options = { include_usage: true }

  let upstream: Response
  try {
    upstream = await fetch(`${upstreamBase.replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${upstreamKey}` },
      body: JSON.stringify(payload)
    })
  } catch {
    await admin.rpc('release_credits', { p_request_id: requestId })
    return json({ error: 'upstream_unreachable' }, 502, { 'x-nt-request-id': requestId })
  }

  if (!upstream.ok || !upstream.body) {
    await upstream.text().catch(() => '')
    await admin.rpc('release_credits', { p_request_id: requestId })
    return json({ error: 'upstream_error', status: upstream.status }, 502, { 'x-nt-request-id': requestId })
  }

  const responseHeaders: Record<string, string> = {
    'x-nt-request-id': requestId,
    'x-nt-credits-reserved': String(reserve)
  }

  // --- non-streaming: settle before answering -------------------------------
  if (!payload.stream) {
    const data = await upstream.json().catch(() => null)
    const usage = data?.usage ?? {}
    const inTok = Number(usage.prompt_tokens) || estInput
    const outTok = Number(usage.completion_tokens) || 0
    await admin.rpc('settle_credits', {
      p_request_id: requestId,
      p_input_tokens: inTok,
      p_output_tokens: outTok,
      p_credits: creditsFor(inTok, outTok),
      p_model: upstreamModel
    })
    return json(data, 200, responseHeaders)
  }

  // --- streaming: pass through and settle on the final usage chunk ----------
  let buffer = ''
  const decoder = new TextDecoder()
  let usage: { prompt_tokens?: number; completion_tokens?: number } | null = null

  const transform = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      controller.enqueue(chunk)
      buffer += decoder.decode(chunk, { stream: true })
      let idx = buffer.indexOf('\n')
      while (idx >= 0) {
        const line = buffer.slice(0, idx).trim()
        buffer = buffer.slice(idx + 1)
        if (line.startsWith('data:')) {
          const raw = line.slice(5).trim()
          if (raw && raw !== '[DONE]') {
            try {
              const parsed = JSON.parse(raw)
              if (parsed?.usage) usage = parsed.usage
            } catch {
              // partial JSON line: wait for the next chunk
            }
          }
        }
        idx = buffer.indexOf('\n')
      }
    },
    async flush() {
      const inTok = Number(usage?.prompt_tokens) || estInput
      const outTok = Number(usage?.completion_tokens) || maxTokens
      await admin.rpc('settle_credits', {
        p_request_id: requestId,
        p_input_tokens: inTok,
        p_output_tokens: outTok,
        p_credits: creditsFor(inTok, outTok),
        p_model: upstreamModel
      })
    }
  })

  return new Response(upstream.body.pipeThrough(transform), {
    status: 200,
    headers: {
      ...responseHeaders,
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache'
    }
  })
})
