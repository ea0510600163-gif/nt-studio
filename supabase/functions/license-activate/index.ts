import { adminClient, applySale, billingError, normalizedEmail, paymentConfigured, verifiedUser } from '../_shared/billing.ts'
import { env, json, preflight } from '../_shared/util.ts'

// Gumroad license keys are opaque identifiers; keep the check conservative.
const LICENSE = /^[A-Za-z0-9-]{8,64}$/

type VerifiedPurchase = {
  id?: string
  product_id?: string
  email?: string
  purchase_email?: string
}

/**
 * Looks the license key up against every monthly plan product we sell.
 * The Gumroad licenses endpoint is public, so no access token is required,
 * but we still send it when present for older API deployments.
 */
async function verifyLicense(licenseKey: string, products: string[]): Promise<VerifiedPurchase | null> {
  for (const product of products) {
    const form = new URLSearchParams({ product_id: product, license_key: licenseKey })
    const token = env('GUMROAD_ACCESS_TOKEN')
    if (token) form.set('access_token', token)
    const response = await fetch('https://api.gumroad.com/v2/licenses/verify', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
      signal: AbortSignal.timeout(8000),
      redirect: 'error'
    })
    if (response.status === 404 || response.status === 422) continue
    if (!response.ok) throw new Error('gumroad_' + response.status)
    const data = await response.json().catch(() => null)
    if (!data?.success || !data.purchase || data.purchase.refunded) continue
    if (data.purchase.product_id !== product) throw new Error('invalid_gumroad_response')
    return data.purchase as VerifiedPurchase
  }
  return null
}

Deno.serve(async (req) => {
  const pre = preflight(req)
  if (pre) return pre
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  if (Number(req.headers.get('content-length')) > 1024) return json({ error: 'request_too_large' }, 413)

  try {
    const user = await verifiedUser(req)
    if (!user) return json({ error: 'verified_session_required' }, 401)
    if (!paymentConfigured()) return json({ error: 'billing_unavailable' }, 503)
    const body = await req.json().catch(() => null)
    if (typeof body?.license_key !== 'string' || !LICENSE.test(body.license_key)) {
      return json({ error: 'invalid_license' }, 400)
    }

    const admin = adminClient()
    const email = normalizedEmail(user.email)
    const { data: offers, error: offersError } = await admin.from('plans')
      .select('gumroad_product_id').eq('active', true).eq('interval', 'month').gt('price_usd_cents', 0)
      .not('gumroad_product_id', 'is', null)
    if (offersError) throw new Error('license_products_lookup_failed')
    const products = [...new Set((offers ?? []).map((plan) => plan.gumroad_product_id as string))]

    const purchase = await verifyLicense(body.license_key, products)
    // Same generic answer for an unknown license and for someone else's key.
    if (!purchase?.id || normalizedEmail(purchase.purchase_email || purchase.email) !== email) {
      return json({ error: 'license_not_matched' }, 403, { 'cache-control': 'no-store' })
    }

    const result = await applySale(admin, purchase.id, email)
    if (!['applied', 'stale'].includes(result.status)) {
      return json({ error: 'license_not_eligible' }, 422, { 'cache-control': 'no-store' })
    }

    const { data: payment, error: paymentError } = await admin.from('gumroad_payments')
      .select('user_id').eq('sale_id', purchase.id).maybeSingle()
    if (paymentError) throw new Error('license_payment_lookup_failed')
    if (!payment || payment.user_id !== user.id) {
      return json({ error: 'license_not_matched' }, 403, { 'cache-control': 'no-store' })
    }

    return json(result, 200, { 'cache-control': 'no-store' })
  } catch (error) {
    return billingError(error)
  }
})
