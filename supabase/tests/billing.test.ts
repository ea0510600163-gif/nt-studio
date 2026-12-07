import assert from 'node:assert/strict'
import { PGlite } from 'npm:@electric-sql/pglite@0.3.14'
import { normalizePayment } from '../functions/_shared/billing.ts'

const starter = 'JRwNtPP8qpc0xs9_qttjPw=='
const buyer = '9f9b651e-31e4-4f60-be44-af9edab52d03'
const other = '596a3bf6-709f-4f8e-9864-0e78307ea0a8'
const newBuyer = '4b35f916-78d5-4b8b-9e55-115ac9a284bd'
const email = 'customer@example.test'
const instant = '2026-12-07T12:00:00.000Z'

Deno.test('Gumroad sale verification, recurring membership and refunds', () => {
  const subscriber = { id: 'subscription', product_id: starter, purchase_ids: ['receipt'], recurrence: 'monthly', status: 'alive' }
  const sale = {
    id: 'receipt',
    product_id: starter,
    seller_id: 'seller',
    subscription_id: subscriber.id,
    is_recurring_billing: true,
    price: 299,
    currency: 'usd',
    paid: true,
    created_at: instant,
    purchase_email: ' Customer@Example.Test ',
    url_params: { nt_checkout: buyer }
  }
  assert.equal(normalizePayment(sale, subscriber, instant)?.email, email)
  assert.equal(normalizePayment(sale, subscriber, instant)?.ticket, buyer)
  assert.equal(normalizePayment(sale, { ...subscriber, purchase_ids: [] }, instant), null)
  assert.equal(normalizePayment(sale, { ...subscriber, product_id: 'wrong' }, instant), null)
  assert.equal(normalizePayment(sale, { ...subscriber, recurrence: 'yearly' }, instant), null)
  assert.equal(normalizePayment({ ...sale, paid: false }, subscriber, instant), null)
  assert.equal(normalizePayment({ ...sale, refunded: true }, subscriber, instant)?.retained_cents, 0)
  assert.equal(normalizePayment({ ...sale, partially_refunded: true, amount_refundable_in_currency: '1.99' }, subscriber, instant)?.retained_cents, 199)
  assert.throws(() => normalizePayment({ ...sale, partially_refunded: true, amount_refundable_in_currency: 'bad' }, subscriber, instant))
  assert.equal(normalizePayment({ ...sale, disputed: true }, subscriber, instant)?.state, 'disputed')
  assert.equal(normalizePayment({ ...sale, disputed: true, dispute_won: true }, subscriber, instant)?.state, 'paid')
  assert.equal(normalizePayment(sale, { ...subscriber, status: 'pending_cancellation' }, instant)?.provider_status, 'cancelled')
})

Deno.test('wallet transaction grants once, reverses receipts and enforces ownership and permissions', async () => {
  const db = new PGlite()
  try {
    await db.exec(
      "create role anon; create role authenticated; create role service_role bypassrls;" +
      "create schema auth;" +
      "create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz, is_anonymous boolean not null default false);" +
      "create function auth.uid() returns uuid language sql stable as 'select nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';" +
      "grant usage on schema auth to authenticated, anon;"
    )
    const base = await Deno.readTextFile(new URL('../migrations/202612070001_subscriptions_core.sql', import.meta.url))
    const migration = await Deno.readTextFile(new URL('../migrations/20261207155741_verified_gumroad_payments.sql', import.meta.url))
    await db.exec(base.replace('create extension if not exists pgcrypto;', ''))
    await db.exec(migration)
    assert.equal((await db.query('select * from public.get_billing_catalog()')).rows.length, 4)
    assert.ok((await db.query<{ checkout_available: boolean }>('select * from public.get_billing_catalog()')).rows.every((plan) => !plan.checkout_available))
    await db.query('insert into auth.users(id,email,email_confirmed_at) values ($1,$2,now()), ($3,$4,now())', [buyer, email, other, 'other@example.test'])

    const payment = {
      sale_id: 'receipt-1', subscription_id: 'subscription-1', product_id: starter,
      email, amount_cents: 299, retained_cents: 299, state: 'paid', provider_status: 'active',
      paid_at: instant, observed_at: instant
    }
    const apply = async (overrides: Record<string, unknown> = {}) =>
      (await db.query<{ ok: { status: string; delta?: number } }>(
        'select public.apply_gumroad_payment($1::jsonb) as ok', [JSON.stringify({ ...payment, ...overrides })])).rows[0].ok
    const balance = async (id = buyer) =>
      (await db.query<{ credits: number }>('select credits from public.profiles where user_id = $1', [id])).rows[0].credits

    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [buyer])
    await db.exec('set role authenticated')
    assert.equal((await db.query<{ result: { status: string } }>("select public.claim_welcome_credits(repeat('a',64)) as result")).rows[0].result.status, 'granted')
    assert.equal((await db.query<{ result: { status: string } }>("select public.claim_welcome_credits(repeat('b',64)) as result")).rows[0].result.status, 'already_claimed')
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [other])
    assert.equal((await db.query<{ result: { status: string } }>("select public.claim_welcome_credits(repeat('a',64)) as result")).rows[0].result.status, 'already_claimed')
    await db.exec('reset role')
    assert.equal((await apply({ product_id: 'unknown' })).status, 'unknown_product')
    assert.equal((await apply()).delta, 1000)
    assert.equal((await apply()).delta, 0)
    assert.equal(await balance(), 1100)
    assert.equal((await apply({ state: 'partial_refund', retained_cents: 150, observed_at: '2026-12-08T12:00:00Z' })).delta, -499)
    assert.equal((await apply({ state: 'disputed', retained_cents: 0, observed_at: '2026-12-09T12:00:00Z' })).delta, -501)
    assert.equal((await apply({ state: 'partial_refund', retained_cents: 150, observed_at: '2026-12-10T12:00:00Z' })).delta, 501)
    assert.equal((await apply({ state: 'refunded', retained_cents: 0, observed_at: '2026-12-11T12:00:00Z' })).delta, -501)
    assert.equal((await apply({ state: 'paid' })).status, 'stale')
    assert.equal((await apply({ state: 'paid', observed_at: '2026-12-12T12:00:00Z' })).delta, 0)
    assert.equal(await balance(), 100)
    assert.equal((await apply({ sale_id: 'renewal', email: 'other@example.test', renewal: true,
      paid_at: '2027-01-07T12:00:00Z', observed_at: '2027-01-07T12:00:00Z' })).delta, 1000)
    assert.equal(await balance(other), 0)
    assert.equal(await balance(), 1100)
    assert.equal((await apply({ state: 'refunded', retained_cents: 0, provider_status: 'cancelled',
      cancelled_at: '2027-02-07T12:00:00Z', observed_at: '2027-01-09T12:00:00Z' })).delta, 0)
    assert.equal((await db.query<{ subscription_status: string }>('select subscription_status from public.profiles where user_id = $1', [buyer])).rows[0].subscription_status, 'cancelled')
    assert.equal(await balance(), 1100)

    const missing = { sale_id: 'receipt-2', subscription_id: 'subscription-2', email: 'new@example.test' }
    assert.equal((await apply(missing)).status, 'pending_account')
    await db.query('insert into auth.users(id,email,email_confirmed_at) values ($1,$2,now())', [newBuyer, missing.email])
    assert.equal((await apply(missing)).delta, 1000)
    assert.equal(await balance(newBuyer), 1000)

    const allowed = await db.query<{ value: boolean }>(
      "select has_function_privilege('authenticated','public.apply_gumroad_payment(jsonb)','EXECUTE') as value")
    assert.equal(allowed.rows[0].value, false)
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [buyer])
    await db.exec('set role authenticated')
    await assert.rejects(db.query("select public.create_billing_checkout('starter')"), /checkout_unavailable/)
    await db.exec('reset role')
    await db.query("update public.billing_products set checkout_enabled = true where plan_id = 'starter'")
    await db.exec('set role authenticated')
    const request = () => db.query<{ ticket: string }>("select public.create_billing_checkout('starter') as ticket")
    const ticket = (await request()).rows[0].ticket
    assert.equal((await request()).rows[0].ticket, ticket)
    await db.exec('reset role')
    const purchase = await apply({ sale_id: 'receipt-3', subscription_id: 'subscription-3',
      email: 'other@example.test', ticket, paid_at: new Date().toISOString(), observed_at: new Date().toISOString() })
    assert.equal(purchase.delta, 1000)
    assert.equal(await balance(), 2100)
    assert.equal(await balance(other), 0)
  } finally {
    await db.close()
  }
})
