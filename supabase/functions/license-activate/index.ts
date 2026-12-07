// Supabase Edge Function: license-activate
//
// Lets a signed-in user attach a Gumroad purchase to their account with the
// license key they received by email (covers purchases made with another
// email). Verification happens against the Gumroad API; the grant shares the
// same ledger ref as the webhook so credits are never applied twice.
//
// Deploy: supabase functions deploy license-activate

import { createClient } from 'npm:@supabase/supabase-js@2'
import { env, json, preflight } from '../_shared/util.ts'

const PERIOD_DAYS = 31
const GRANT_REASON = 'subscription_grant'

Deno.serve(async (req: Request): Promise<Response> => {
  const pre = preflight(req)
  if (pre) return pre
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)

  const supabaseUrl = env('SUPABASE_URL')
  const anonKey = env('SUPABASE_ANON_KEY')
  const serviceKey = env('SUPABASE_SERVICE_ROLE_KEY')

  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim()
  if (!token) return json({ error: 'unauthorized' }, 401)

  const userClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` } }
  })
  const { data: userData, error: userError } = await userClient.auth.getUser(token)
  const user = userData?.user
  if (userError || !user) return json({ error: 'unauthorized' }, 401)

  const body = (await req.json().catch(() => null)) as { license_key?: string } | null
  const licenseKey = (body?.license_key ?? '').trim()
  if (!licenseKey) return json({ error: 'license_key_required' }, 400)

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } })
  const { data: plans } = await admin
    .from('plans')
    .select('id, credits, gumroad_product_id')
    .not('gumroad_product_id', 'is', null)
    .eq('active', true)

  const accessToken = env('GUMROAD_ACCESS_TOKEN')

  for (const plan of plans ?? []) {
    const params = new URLSearchParams({
      product_id: String(plan.gumroad_product_id),
      license_key: licenseKey,
      increment_uses_count: 'false'
    })
    if (accessToken) params.set('access_token', accessToken)

    const res = await fetch('https://api.gumroad.com/v2/licenses/verify', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: params
    })
    const data = await res.json().catch(() => null)
    if (!res.ok || !data?.success) continue

    const purchase = data.purchase ?? {}
    if (purchase.refunded || purchase.chargebacked || purchase.subscription_cancelled_at) {
      return json({ error: 'license_inactive' }, 409)
    }

    const saleId = String(purchase.sale_id ?? purchase.id ?? licenseKey)
    const subscriptionId = purchase.subscription_id ? String(purchase.subscription_id) : null
    const periodEnd = new Date(Date.now() + PERIOD_DAYS * 86_400_000).toISOString()

    await admin
      .from('profiles')
      .update({ plan_id: plan.id, subscription_status: 'active', current_period_end: periodEnd })
      .eq('user_id', user.id)

    if (subscriptionId) {
      await admin.from('subscriptions').upsert(
        {
          user_id: user.id,
          plan_id: plan.id,
          gumroad_subscription_id: subscriptionId,
          gumroad_sale_id: saleId,
          status: 'active',
          current_period_end: periodEnd
        },
        { onConflict: 'gumroad_subscription_id' }
      )
    }

    const { data: grant } = await admin.rpc('grant_credits', {
      p_user: user.id,
      p_amount: plan.credits,
      p_reason: GRANT_REASON,
      p_ref: saleId,
      p_meta: { source: 'license', product_id: plan.gumroad_product_id, subscription_id: subscriptionId },
      p_cap: plan.credits * 2
    })

    return json({
      ok: true,
      plan: plan.id,
      credits: plan.credits,
      granted: grant?.granted ?? 0,
      duplicate: grant?.duplicate ?? false
    })
  }

  return json({ error: 'invalid_license' }, 404)
})
