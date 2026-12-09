import { createClient } from 'npm:@supabase/supabase-js@2.90.0'

const corsHeaders: Record<string, string> = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type, x-client-info, apikey',
  'access-control-allow-methods': 'POST, OPTIONS'
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'content-type': 'application/json; charset=utf-8', ...headers }
  })
}

function preflight(req: Request): Response | null {
  return req.method === 'OPTIONS' ? new Response(null, { headers: corsHeaders }) : null
}

function keyFromDictionary(name: string): string {
  const raw = Deno.env.get(name)
  if (!raw) return ''
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return ''
    const value = (parsed as Record<string, unknown>).default
    return typeof value === 'string' ? value : ''
  } catch {
    return ''
  }
}

function secretKey(): string {
  return keyFromDictionary('SUPABASE_SECRET_KEYS') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('')
}

Deno.serve(async (req) => {
  const pre = preflight(req)
  if (pre) return pre
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  if (Number(req.headers.get('content-length')) > 1024) return json({ error: 'request_too_large' }, 413)
  const body = await req.json().catch(() => null) as { action?: unknown; ticket?: unknown } | null
  const ticket = body?.ticket
  if (body?.action !== 'exchange' || typeof ticket !== 'string' || !/^[a-f0-9]{64}$/.test(ticket)) {
    return json({ error: 'invalid_bridge_ticket' }, 400)
  }

  try {
    const url = Deno.env.get('SUPABASE_URL') || ''
    const secret = secretKey()
    if (!url || !secret) throw new Error('supabase_service_key_not_configured')
    const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } })
    const hash = await sha256Hex(ticket)
    const { data: claimed, error: claimError } = await admin
      .from('account_bridge_tickets')
      .update({ consumed_at: new Date().toISOString() })
      .eq('token_hash', hash)
      .is('consumed_at', null)
      .gt('expires_at', new Date().toISOString())
      .select('user_id')
      .maybeSingle()
    if (claimError) throw new Error('bridge_claim_failed')
    if (!claimed) return json({ error: 'bridge_invalid_or_expired' }, 401)

    const { data: userData, error: userError } = await admin.auth.admin.getUserById(claimed.user_id)
    const email = userData?.user?.email
    if (userError || !email || !userData.user.email_confirmed_at || userData.user.is_anonymous) {
      return json({ error: 'bridge_invalid_or_expired' }, 401)
    }

    const { data, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email })
    if (error || !data?.properties?.hashed_token) throw new Error('bridge_session_failed')
    return json({ token_hash: data.properties.hashed_token, email }, 200, { 'cache-control': 'no-store' })
  } catch (error) {
    const issue = error instanceof Error && /^[a-z0-9_]{1,64}$/.test(error.message) ? error.message : 'unhandled_error'
    console.error('NT Studio account bridge:', issue)
    return json({ error: 'billing_unavailable' }, 503, { 'cache-control': 'no-store' })
  }
})
