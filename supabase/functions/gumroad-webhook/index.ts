import { adminClient, applySale, billingError, paymentConfigured, validSaleId } from '../_shared/billing.ts'
import { env, json, timingSafeEqual } from '../_shared/util.ts'

const saleEvents = new Set(['sale', 'refund', 'dispute', 'dispute_won'])
const subscriptionEvents = new Set(['cancellation', 'subscription_updated', 'subscription_ended', 'subscription_restarted'])

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  if (!paymentConfigured()) return json({ error: 'billing_unavailable' }, 503)
  if (!timingSafeEqual(new URL(req.url).searchParams.get('secret') ?? '', env('GUMROAD_WEBHOOK_SECRET'))) {
    return json({ error: 'unauthorized' }, 401)
  }

  const type = req.headers.get('content-type') ?? ''
  if (!type.startsWith('application/x-www-form-urlencoded')) return json({ error: 'invalid_content_type' }, 415)
  if (Number(req.headers.get('content-length')) > 32_768) return json({ error: 'request_too_large' }, 413)
  const content = await req.text()
  if (content.length > 32_768) return json({ error: 'request_too_large' }, 413)
  const event = new URLSearchParams(content)
  if (event.get('test') === 'true' || event.get('is_test') === 'true' || event.get('is_test_purchase') === 'true') {
    return json({ status: 'test_ignored' })
  }
  const resource = event.get('resource_name') || 'sale'

  try {
    const admin = adminClient()
    if (saleEvents.has(resource)) {
      const sale = event.get('sale_id')
      if (!validSaleId(sale)) return json({ error: 'missing_sale_id' }, 400)
      const result = await applySale(admin, sale)
      if (result.status === 'unverified') return json({ error: 'sale_not_verified' }, 503)
      return json(result)
    }
    if (!subscriptionEvents.has(resource)) return json({ status: 'ignored' })

    const subscription = event.get('subscription_id')
    if (!validSaleId(subscription)) return json({ error: 'missing_subscription_id' }, 400)
    const { data, error } = await admin.from('gumroad_payments').select('sale_id')
      .eq('subscription_id', subscription).order('paid_at', { ascending: false })
      .order('sale_id', { ascending: false }).limit(1).maybeSingle()
    if (error) throw new Error('billing_subscription_lookup_failed')
    if (!data) return json({ status: 'no_recorded_payment' })
    const result = await applySale(admin, data.sale_id)
    if (result.status === 'unverified') return json({ error: 'sale_not_verified' }, 503)
    return json(result)
  } catch (error) {
    return billingError(error)
  }
})
