import { adminClient, applySale, billingError, normalizedEmail, paymentConfigured, validSaleId, verifiedUser } from '../_shared/billing.ts'
import { json, preflight } from '../_shared/util.ts'

Deno.serve(async (req) => {
  const pre = preflight(req)
  if (pre) return pre
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  if (Number(req.headers.get('content-length')) > 1024) return json({ error: 'request_too_large' }, 413)

  try {
    const user = await verifiedUser(req)
    if (!user) return json({ error: 'verified_session_required' }, 401)
    const email = normalizedEmail(user.email)
    const body = await req.json().catch(() => null)
    if (body?.sale_id !== undefined && !validSaleId(body.sale_id)) return json({ error: 'invalid_sale' }, 400)
    if (body?.sale_id && !paymentConfigured()) return json({ error: 'billing_unavailable' }, 503)
    const admin = adminClient()
    const { data: pending, error: pendingError } = await admin.from('gumroad_payments').select('sale_id')
      .eq('buyer_email', email).is('user_id', null).order('paid_at').limit(10)
    if (pendingError) throw new Error('pending_payments_lookup_failed')

    let paymentStatus: string | undefined
    const saleIds = [...new Set([...pending.map((payment) => payment.sale_id), ...(body?.sale_id ? [body.sale_id] : [])])]
    if (paymentConfigured()) {
      for (let offset = 0; offset < saleIds.length; offset += 4) {
        await Promise.all(saleIds.slice(offset, offset + 4).map(async (saleId) => {
          const payment = await applySale(admin, saleId, email)
          if (saleId === body?.sale_id) paymentStatus = payment.status
        }))
      }
    }
    const { count: remaining, error: remainingError } = await admin.from('gumroad_payments').select('sale_id', { count: 'exact', head: true })
      .eq('buyer_email', email).is('user_id', null)
    if (remainingError) throw new Error('pending_payments_lookup_failed')
    if ((remaining ?? 0) > 0) return json({ error: 'wallet_sync_incomplete', remaining }, 503, { 'cache-control': 'no-store' })
    const { data, error } = await admin.from('profiles')
      .select('credits, reserved, plan_id, subscription_status, current_period_end, updated_at, lifetime_access').eq('user_id', user.id).maybeSingle()
    if (error) throw new Error('wallet_lookup_failed')
    if (!data) return json({ error: 'wallet_not_found' }, 404)
    return json({ ...data, available: Math.max(data.credits - data.reserved, 0), payment_status: paymentStatus }, 200, { 'cache-control': 'no-store' })
  } catch (error) {
    return billingError(error)
  }
})
