const appUrl = process.env.SUPABASE_URL
const token = process.env.GUMROAD_ACCESS_TOKEN
const secret = process.env.GUMROAD_WEBHOOK_SECRET
if (!appUrl || !token || !secret || secret.length < 32) {
  throw new Error('SUPABASE_URL, GUMROAD_ACCESS_TOKEN and a webhook secret of at least 32 characters are required.')
}

const origin = new URL(appUrl)
if (origin.protocol !== 'https:' || origin.username || origin.password || origin.search || origin.hash) {
  throw new Error('SUPABASE_URL must be an HTTPS project URL.')
}

const resources = [
  'sale', 'refund', 'dispute', 'dispute_won',
  'cancellation', 'subscription_updated', 'subscription_ended', 'subscription_restarted'
]
const endpoint = new URL('/functions/v1/gumroad-webhook', origin)
endpoint.searchParams.set('secret', secret)

async function request(url, options) {
  try {
    return await fetch(url, { ...options, signal: AbortSignal.timeout(15000), redirect: 'error' })
  } catch {
    throw new Error('Connection to the billing service failed.')
  }
}

const probe = await request(endpoint, {
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: 'resource_name=sale&test=true'
})
if (!probe.ok || (await probe.json()).status !== 'test_ignored') {
  throw new Error('The Supabase receiver failed its test handshake. No Gumroad resources were created.')
}

const headers = { authorization: 'Bearer ' + token }
const resourceUrl = 'https://api.gumroad.com/v2/resource_subscriptions'

for (const resource of resources) {
  const params = new URLSearchParams({ resource_name: resource })
  const response = await request(resourceUrl + '?' + params, { headers })
  if (!response.ok) throw new Error('Could not list Gumroad hooks for ' + resource + ' (HTTP ' + response.status + ').')
  const data = await response.json()
  if (data.success !== true || !Array.isArray(data.resource_subscriptions)) throw new Error('Unexpected hook list for ' + resource + '.')
  if (data.resource_subscriptions.some((hook) => hook.post_url === endpoint.href)) {
    console.log(resource + ': already configured')
    continue
  }

  params.set('post_url', endpoint.href)
  const created = await request(resourceUrl, {
    method: 'PUT',
    headers: { ...headers, 'content-type': 'application/x-www-form-urlencoded' },
    body: params
  })
  if (!created.ok || (await created.json()).success !== true) throw new Error('Could not register ' + resource + '.')
  console.log(resource + ': configured')
}

const reconcileAfter = process.argv.find((argument) => argument.startsWith('--reconcile-after='))?.split('=')[1]
if (reconcileAfter !== undefined) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(reconcileAfter) || !Number.isFinite(Date.parse(reconcileAfter + 'T00:00:00Z'))) {
    throw new Error('Use --reconcile-after=YYYY-MM-DD.')
  }
  const publicKey = process.env.SUPABASE_PUBLISHABLE_KEY
  if (!publicKey) throw new Error('SUPABASE_PUBLISHABLE_KEY is required to reconcile recorded products.')
  const query = new URL('/rest/v1/plans', origin)
  query.search = new URLSearchParams({ select: 'id,gumroad_product_id', gumroad_product_id: 'not.is.null' })
  const catalogue = await request(query, { headers: { apikey: publicKey } })
  if (!catalogue.ok) throw new Error('Could not load Gumroad product bindings.')
  const plans = await catalogue.json()
  if (!Array.isArray(plans) || !plans.length) throw new Error('No Gumroad product bindings are configured.')

  const salesBase = new URL('https://api.gumroad.com/v2/sales')
  for (const plan of plans) {
    let page = new URL(salesBase)
    page.search = new URLSearchParams({ product_id: plan.gumroad_product_id, after: reconcileAfter })
    const seen = new Set()
    let verified = 0
    let deferred = 0
    while (page) {
      if (seen.has(page.href)) throw new Error('Gumroad repeated a pagination URL.')
      seen.add(page.href)
      const response = await request(page, { headers })
      if (!response.ok) throw new Error('Could not read sales for ' + plan.id + '.')
      const result = await response.json()
      if (result.success !== true || !Array.isArray(result.sales)) throw new Error('Unexpected Gumroad sales response.')
      for (const sale of result.sales) {
        if (sale.product_id !== plan.gumroad_product_id || typeof sale.id !== 'string' || sale.paid !== true) continue
        const applied = await request(endpoint, {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ resource_name: 'sale', sale_id: sale.id })
        })
        if (!applied.ok) throw new Error('A payment could not be reconciled for ' + plan.id + '. Retry this command.')
        const body = await applied.json()
        if (body.status === 'applied' || body.status === 'stale') verified += 1
        else deferred += 1
      }
      page = result.next_page_url ? new URL(result.next_page_url, salesBase) : null
      if (page && (page.origin !== salesBase.origin || page.pathname !== salesBase.pathname ||
          page.username || page.password || page.hash)) throw new Error('Unexpected Gumroad pagination destination.')
      if (page) page.searchParams.delete('access_token')
    }
    console.log(plan.id + ': ' + verified + ' reconciled, ' + deferred + ' deferred')
  }
}
