import { createClient } from 'npm:@supabase/supabase-js@2.90.0'
import { env, json, supabaseKeys } from './util.ts'

const ID = /^[A-Za-z0-9_=-]{1,128}$/
const TICKET = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i

type Sale = {
  id: string
  product_id: string
  seller_id: string
  subscription_id?: string
  subscription_duration?: string
  is_recurring_billing?: boolean
  recurring_charge?: boolean
  price: number
  currency: string
  paid: boolean
  created_at: string
  purchase_email?: string
  email?: string
  refunded?: boolean
  partially_refunded?: boolean
  amount_refundable_in_currency?: string
  chargedback?: boolean
  disputed?: boolean
  dispute_won?: boolean
  url_params?: Record<string, unknown>
}

export type Subscriber = {
  id: string
  product_id: string
  purchase_ids: string[]
  recurrence: string
  status: string
  cancelled_at?: string
  ended_at?: string
  failed_at?: string
}

export function adminClient() {
  const url = env('SUPABASE_URL')
  const { secret } = supabaseKeys()
  if (!url || !secret) throw new Error('supabase_service_key_not_configured')
  return createClient(url, secret, {
    auth: { persistSession: false, autoRefreshToken: false }
  })
}

export type BillingAdmin = ReturnType<typeof adminClient>

export async function verifiedUser(req: Request) {
  const token = req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]
  if (!token) return null
  const url = env('SUPABASE_URL')
  const { publishable } = supabaseKeys()
  if (!url || !publishable) throw new Error('supabase_publishable_key_not_configured')
  const auth = createClient(url, publishable, {
    auth: { persistSession: false, autoRefreshToken: false }
  }).auth
  const { data, error } = await auth.getUser(token)
  if (error) {
    if (error.status && error.status >= 500) throw new Error('auth_service_unavailable')
    return null
  }
  const user = data.user
  return user?.email_confirmed_at && user.email && !user.is_anonymous ? user : null
}

export function paymentConfigured(): boolean {
  return !!env('GUMROAD_ACCESS_TOKEN') && env('GUMROAD_WEBHOOK_SECRET').length >= 32
}

export function validSaleId(id: unknown): id is string {
  return typeof id === 'string' && ID.test(id)
}

export function validTicket(ticket: unknown): ticket is string {
  return typeof ticket === 'string' && TICKET.test(ticket)
}

export function normalizedEmail(value: string | undefined): string {
  return (value || '').trim().toLowerCase()
}

async function gumroad<T>(endpoint: 'sales' | 'subscribers', id: string, field: 'sale' | 'subscriber'): Promise<T | null> {
  if (!validSaleId(id)) return null
  const response = await fetch('https://api.gumroad.com/v2/' + endpoint + '/' + encodeURIComponent(id), {
    headers: { authorization: 'Bearer ' + env('GUMROAD_ACCESS_TOKEN') },
    signal: AbortSignal.timeout(8000),
    redirect: 'error'
  })
  if (response.status === 404) return null
  if (!response.ok) throw new Error('gumroad_' + response.status)
  const data = await response.json()
  if (!data.success || !data[field]) throw new Error('invalid_gumroad_response')
  return data[field] as T
}

export function getSubscriber(id: string): Promise<Subscriber | null> {
  return gumroad('subscribers', id, 'subscriber')
}

function timestamp(value: string | undefined): string | null {
  const time = value ? Date.parse(value) : NaN
  return Number.isFinite(time) ? new Date(time).toISOString() : null
}

function remainingCents(value: string | undefined, max: number): number {
  if (typeof value !== 'string' || !/^(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)(?:[.][0-9]{1,2})?$/.test(value)) {
    throw new Error('invalid_partial_refund')
  }
  const [amount, cents = ''] = value.replaceAll(',', '').split('.')
  const remaining = Number(amount) * 100 + Number(cents.padEnd(2, '0'))
  if (!Number.isSafeInteger(remaining) || remaining < 0 || remaining > max) throw new Error('invalid_partial_refund')
  return remaining
}

export function normalizePayment(sale: Sale, subscriber: Subscriber, seen: string) {
  const paidAt = timestamp(sale.created_at)
  if (!paidAt || !sale.paid || !Number.isSafeInteger(sale.price) || sale.price < 1 || sale.price > 2147483647 ||
      sale.currency?.toLowerCase() !== 'usd' || !sale.is_recurring_billing ||
      !validSaleId(sale.id) || !validSaleId(sale.seller_id) || !validSaleId(sale.product_id) ||
      !validSaleId(sale.subscription_id) || subscriber.id !== sale.subscription_id ||
      subscriber.product_id !== sale.product_id || !Array.isArray(subscriber.purchase_ids) ||
      !subscriber.purchase_ids.includes(sale.id) || !['monthly', 'month'].includes(subscriber.recurrence)) return null

  const cancelledAt = timestamp(subscriber.cancelled_at)
  const status = timestamp(subscriber.ended_at) || (cancelledAt && Date.parse(cancelledAt) <= Date.parse(seen))
    ? 'ended'
    : subscriber.failed_at || ['pending_failure', 'payment_method_update_required'].includes(subscriber.status)
      ? 'past_due'
      : cancelledAt || subscriber.status === 'pending_cancellation' ? 'cancelled' : 'active'
  const state = sale.refunded
    ? 'refunded'
    : sale.chargedback || (sale.disputed && !sale.dispute_won)
      ? 'disputed'
      : sale.partially_refunded ? 'partial_refund' : 'paid'
  const retained = state === 'partial_refund' ? remainingCents(sale.amount_refundable_in_currency, sale.price)
    : state === 'paid' ? sale.price : 0
  const ticket = sale.url_params?.nt_checkout
  return {
    sale_id: sale.id,
    subscription_id: subscriber.id,
    product_id: sale.product_id,
    email: normalizedEmail(sale.purchase_email || sale.email),
    ticket: validTicket(ticket) ? ticket : null,
    renewal: sale.recurring_charge === true,
    paid_at: paidAt,
    observed_at: seen,
    cancelled_at: cancelledAt || timestamp(subscriber.ended_at),
    state,
    provider_status: status,
    amount_cents: sale.price,
    retained_cents: retained
  }
}

export async function applySale(admin: BillingAdmin, saleId: string, requiredEmail?: string, membership?: Subscriber) {
  const observed = new Date().toISOString()
  const sale = await gumroad<Sale>('sales', saleId, 'sale')
  if (!sale || sale.id !== saleId || !validSaleId(sale.subscription_id) ||
      (requiredEmail && normalizedEmail(sale.purchase_email || sale.email) !== requiredEmail)) return { status: 'unverified' }
  const subscriber = membership ?? await getSubscriber(sale.subscription_id)
  if (!subscriber) return { status: 'unverified' }
  const payment = normalizePayment(sale, subscriber, observed)
  if (!payment) return { status: 'ineligible' }
  const { data, error } = await admin.rpc('apply_gumroad_payment', { p_payment: payment })
  if (error || !data || typeof data.status !== 'string') throw new Error('payment_transaction_failed')
  return data as { status: string; delta?: number }
}

export function billingError(error: unknown) {
  const issue = error instanceof Error && /^[a-z0-9_]{1,64}$/.test(error.message) ? error.message : 'unhandled_error'
  console.error('NT Studio billing:', issue)
  return json({ error: 'billing_unavailable' }, 503, { 'cache-control': 'no-store' })
}
