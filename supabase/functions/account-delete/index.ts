import { createClient } from 'npm:@supabase/supabase-js@2.90.0'
import { billingError, verifiedUser } from '../_shared/billing.ts'
import { env, json, preflight, supabaseKeys } from '../_shared/util.ts'

const CHILD_TABLES = [
  'credit_ledger',
  'gumroad_payments',
  'welcome_credit_grants',
  'subscriptions',
  'usage_events',
  'billing_checkout_tickets',
  'account_bridge_tickets',
  'user_chats'
]

Deno.serve(async (req) => {
  const pre = preflight(req)
  if (pre) return pre
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  try {
    const user = await verifiedUser(req)
    if (!user) return json({ error: 'verified_session_required' }, 401)
    const url = env('SUPABASE_URL')
    const { secret } = supabaseKeys()
    if (!url || !secret) throw new Error('supabase_service_key_not_configured')
    const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } })
    for (const table of CHILD_TABLES) {
      const { error } = await admin.from(table).delete().eq('user_id', user.id)
      if (error) throw new Error('account_data_delete_failed')
    }
    const { error } = await admin.auth.admin.deleteUser(user.id)
    if (error) throw new Error('account_delete_failed')
    return json({ status: 'deleted' }, 200, { 'cache-control': 'no-store' })
  } catch (error) {
    return billingError(error)
  }
})
