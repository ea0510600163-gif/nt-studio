import { adminClient, billingError, paymentConfigured, validTicket } from '../_shared/billing.ts'
import { json, preflight } from '../_shared/util.ts'

Deno.serve(async (req) => {
  const pre = preflight(req)
  if (pre) return pre
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  if (!paymentConfigured()) return json({ error: 'checkout_unavailable' }, 503)
  if (Number(req.headers.get('content-length')) > 1024) return json({ error: 'request_too_large' }, 413)
  const body = await req.json().catch(() => null)
  if (!validTicket(body?.ticket) || typeof body?.plan !== 'string' || !/^[a-z0-9-]{1,32}$/.test(body.plan)) {
    return json({ error: 'invalid_checkout' }, 400)
  }

  try {
    const admin = adminClient()
    const { data: offer, error: offerError } = await admin.from('billing_products').select('checkout_url, plans!inner(active)')
      .eq('plan_id', body.plan).eq('checkout_enabled', true).eq('plans.active', true).maybeSingle()
    if (offerError) throw new Error('checkout_offer_lookup_failed')
    if (!offer) return json({ error: 'checkout_unavailable' }, 503)

    const { data: ticket, error: ticketError } = await admin.from('billing_checkout_tickets').select('email')
      .eq('id', body.ticket).eq('plan_id', body.plan).gt('expires_at', new Date().toISOString())
      .is('sale_id', null).maybeSingle()
    if (ticketError) throw new Error('checkout_ticket_lookup_failed')
    if (!ticket) return json({ error: 'checkout_expired' }, 410)

    const url = new URL(offer.checkout_url)
    url.searchParams.set('wanted', 'true')
    url.searchParams.set('email', ticket.email)
    url.searchParams.set('nt_checkout', body.ticket)
    return json({ url: url.toString() }, 200, { 'cache-control': 'no-store' })
  } catch (error) {
    return billingError(error)
  }
})
