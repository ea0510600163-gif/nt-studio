// Supabase Edge Function: gumroad-webhook
//
// Receives Gumroad "Ping" notifications, verifies the shared secret, applies
// each event at most once, and moves credits through the ledger functions.
//
// Deploy: supabase functions deploy gumroad-webhook --no-verify-jwt
// Gumroad Ping URL: https://<ref>.supabase.co/functions/v1/gumroad-webhook?secret=<GUMROAD_WEBHOOK_SECRET>

import { createClient } from 'npm:@supabase/supabase-js@2'
import { env, timingSafeEqual } from '../_shared/util.ts'

const PERIOD_DAYS = 31
const GRANT_REASON = 'subscription_grant'

function flag(value: string | undefined): boolean {
  return value === 'true'
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method !== 'POST') return new Response('ok')

  const url = new URL(req.url)
  const secret = env('GUMROAD_WEBHOOK_SECRET')
  if (!secret || !timingSafeEqual(url.searchParams.get('secret') ?? '', secret)) {
    return new Response('unauthorized', { status: 401 })
  }

  const form = await req.formData().catch(() => null)
  if (!form) return new Response('bad request', { status: 400 })
  const e: Record<string, string> = {}
  for (const [k, v] of form) e[k] = typeof v === 'string' ? v : ''

  const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false }
  })

  const saleId = e.sale_id || e.order_number || ''
  if (!saleId) return new Response('ok')

  const refunded = flag(e.refunded)
  const disputed = flag(e.disputed) || flag(e.chargeback)
  const cancelled = flag(e.cancelled) || flag(e.ended)
  const renewal = flag(e.is_recurring_charge)
  const kind = refunded ? 'refund' : disputed ? 'dispute' : cancelled ? 'cancel' : renewal ? 'renewal' : 'sale'
  const eventId = `${saleId}:${kind}`

  // Idempotency: a retried event is ignored unless a previous attempt failed.
  const { data: existing } = await admin.from('gumroad_events').select('status').eq('id', eventId).maybeSingle()
  if (existing) {
    if (existing.status !== 'failed') return new Response('ok')
    await admin.from('gumroad_events').delete().eq('id', eventId)
  }

  const { error: insertError } = await admin.from('gumroad_events').insert({ id: eventId, event: e, status: 'failed' })
  if (insertError) return new Response('storage error', { status: 500 })

  const finish = async (status: 'processed' | 'orphan' | 'ignored', note?: string) => {
    await admin.from('gumroad_events').update({ status, note }).eq('id', eventId)
    return new Response('ok')
  }

  const productId = e.product_id ?? ''
  const { data: plan } = await admin
    .from('plans')
    .select('id, credits')
    .eq('gumroad_product_id', productId)
    .eq('active', true)
    .maybeSingle()

  const email = (e.email ?? '').trim().toLowerCase()
  const { data: profile } = email
    ? await admin.from('profiles').select('user_id').ilike('email', email).limit(1).maybeSingle()
    : { data: null }

  if (!plan || !profile) return finish('orphan', !plan ? 'unknown_product' : 'unknown_email')

  const userId = profile.user_id as string
  const subscriptionId = e.subscription_id || null
  const periodEnd = new Date(Date.now() + PERIOD_DAYS * 86_400_000).toISOString()

  if (kind === 'sale' || kind === 'renewal') {
    await admin
      .from('profiles')
      .update({ plan_id: plan.id, subscription_status: 'active', current_period_end: periodEnd })
      .eq('user_id', userId)

    if (subscriptionId) {
      await admin.from('subscriptions').upsert(
        {
          user_id: userId,
          plan_id: plan.id,
          gumroad_subscription_id: subscriptionId,
          gumroad_sale_id: saleId,
          status: 'active',
          current_period_end: periodEnd
        },
        { onConflict: 'gumroad_subscription_id' }
      )
    } else {
      await admin.from('subscriptions').insert({
        user_id: userId,
        plan_id: plan.id,
        gumroad_sale_id: saleId,
        status: 'active',
        current_period_end: periodEnd
      })
    }

    // Rollover ceiling: a wallet never stacks more than two months of the plan.
    await admin.rpc('grant_credits', {
      p_user: userId,
      p_amount: plan.credits,
      p_reason: GRANT_REASON,
      p_ref: saleId,
      p_meta: { source: 'gumroad', product_id: productId, subscription_id: subscriptionId, renewal },
      p_cap: plan.credits * 2
    })

    return finish('processed')
  }

  if (kind === 'cancel') {
    await admin.from('profiles').update({ subscription_status: 'cancelled' }).eq('user_id', userId)
    if (subscriptionId) {
      await admin
        .from('subscriptions')
        .update({ status: 'cancelled', cancelled_at: new Date().toISOString() })
        .eq('gumroad_subscription_id', subscriptionId)
    }
    return finish('processed')
  }

  // Refund / chargeback: take back exactly what this sale granted.
  const { data: granted } = await admin
    .from('credit_ledger')
    .select('delta')
    .eq('user_id', userId)
    .eq('reason', GRANT_REASON)
    .eq('ref', saleId)
    .maybeSingle()

  if (granted?.delta) {
    await admin.rpc('grant_credits', {
      p_user: userId,
      p_amount: -granted.delta,
      p_reason: kind === 'refund' ? 'refund_clawback' : 'dispute_clawback',
      p_ref: saleId,
      p_meta: { source: 'gumroad', product_id: productId }
    })
  }

  await admin
    .from('profiles')
    .update({ subscription_status: kind === 'refund' ? 'refunded' : 'disputed' })
    .eq('user_id', userId)
  if (subscriptionId) {
    await admin
      .from('subscriptions')
      .update({ status: kind === 'refund' ? 'refunded' : 'disputed' })
      .eq('gumroad_subscription_id', subscriptionId)
  }

  return finish('processed')
})
