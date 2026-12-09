const API = 'https://api.gumroad.com/v2'
const PROTOCOL = '2025-06-18'
const token = process.env['GUMROAD_ACCESS_TOKEN'] ?? ''

type Args = Record<string, unknown>

interface ToolDef {
  name: string
  title: string
  description: string
  readOnly: boolean
  inputSchema: Record<string, unknown>
  run(args: Args): Promise<unknown>
}

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

async function call(method: 'GET' | 'PUT', path: string, query?: Record<string, string>, body?: Record<string, unknown>): Promise<unknown> {
  if (!token) throw new Error('لا يوجد توكن Gumroad')
  const url = new URL(API + path)
  for (const [key, value] of Object.entries(query ?? {})) if (value) url.searchParams.set(key, value)
  const res = await fetch(url, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      accept: 'application/json',
      ...(body ? { 'content-type': 'application/json' } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  })
  const text = await res.text()
  let data: Record<string, unknown>
  try {
    data = JSON.parse(text) as Record<string, unknown>
  } catch {
    throw new Error(`Gumroad ${res.status}: ${text.slice(0, 200)}`)
  }
  if (!res.ok || data.success === false) throw new Error(`Gumroad ${res.status}: ${String(data.message ?? text.slice(0, 200))}`)
  return data
}

interface Sale {
  id?: string
  order_id?: number
  created_at?: string
  email?: string
  purchase_email?: string
  full_name?: string
  product_id?: string
  product_name?: string
  price?: number
  gumroad_fee?: number
  currency?: string
  quantity?: number
  refunded?: boolean
  partially_refunded?: boolean
  chargedback?: boolean
  subscription_id?: string
  recurring_charge?: boolean
}

async function salesPages(args: Args, maxPages: number): Promise<Sale[]> {
  const out: Sale[] = []
  let pageKey = str(args.page_key)
  for (let page = 0; page < maxPages; page++) {
    const data = (await call('GET', '/sales', {
      after: str(args.after),
      before: str(args.before),
      product_id: str(args.product_id),
      email: str(args.email),
      order_id: str(args.order_id),
      page_key: pageKey
    })) as { sales?: Sale[]; next_page_key?: string }
    out.push(...(data.sales ?? []))
    if (!data.next_page_key) break
    pageKey = data.next_page_key
  }
  return out
}

const TOOLS: ToolDef[] = [
  {
    name: 'list_products',
    title: 'List products',
    description: 'List every product on the connected Gumroad account with its price, permalink, published state and sales count.',
    readOnly: true,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    run: () => call('GET', '/products')
  },
  {
    name: 'get_product',
    title: 'Get product',
    description: 'Read one Gumroad product by its id, including variants, offer codes and file details.',
    readOnly: true,
    inputSchema: {
      type: 'object',
      properties: { product_id: { type: 'string', description: 'Gumroad product id' } },
      required: ['product_id'],
      additionalProperties: false
    },
    run: (args) => call('GET', `/products/${encodeURIComponent(str(args.product_id))}`)
  },
  {
    name: 'list_sales',
    title: 'List sales',
    description: 'List sales (orders) on the connected Gumroad account, newest first. Supports date range, product, buyer email and order id filters, and cursor pagination through page_key.',
    readOnly: true,
    inputSchema: {
      type: 'object',
      properties: {
        after: { type: 'string', description: 'Only sales on or after this date (YYYY-MM-DD)' },
        before: { type: 'string', description: 'Only sales on or before this date (YYYY-MM-DD)' },
        product_id: { type: 'string', description: 'Only sales of this product' },
        email: { type: 'string', description: 'Only sales from this buyer email' },
        order_id: { type: 'string', description: 'Only the sale with this order number' },
        page_key: { type: 'string', description: 'Cursor from a previous response next_page_key' }
      },
      additionalProperties: false
    },
    run: (args) =>
      call('GET', '/sales', {
        after: str(args.after),
        before: str(args.before),
        product_id: str(args.product_id),
        email: str(args.email),
        order_id: str(args.order_id),
        page_key: str(args.page_key)
      })
  },
  {
    name: 'get_sale',
    title: 'Get sale',
    description: 'Read one Gumroad sale (order) by its id, including buyer, product, amounts and refund state.',
    readOnly: true,
    inputSchema: {
      type: 'object',
      properties: { sale_id: { type: 'string', description: 'Gumroad sale id' } },
      required: ['sale_id'],
      additionalProperties: false
    },
    run: (args) => call('GET', `/sales/${encodeURIComponent(str(args.sale_id))}`)
  },
  {
    name: 'list_customers',
    title: 'List customers',
    description: 'List the customers of the connected Gumroad account, aggregated from its sales: buyer email, name, number of purchases, total spent and last purchase date. Gumroad has no separate customer endpoint, so this reads the sales pages (ten sales per page).',
    readOnly: true,
    inputSchema: {
      type: 'object',
      properties: {
        after: { type: 'string', description: 'Only sales on or after this date (YYYY-MM-DD)' },
        before: { type: 'string', description: 'Only sales on or before this date (YYYY-MM-DD)' },
        product_id: { type: 'string', description: 'Only customers of this product' },
        max_pages: { type: 'number', description: 'How many sales pages to read (1-30, default 10)' }
      },
      additionalProperties: false
    },
    async run(args) {
      const requested = Number(args.max_pages)
      const maxPages = Number.isFinite(requested) ? Math.min(30, Math.max(1, Math.floor(requested))) : 10
      const sales = await salesPages(args, maxPages)
      const byEmail = new Map<string, { email: string; name: string; purchases: number; total_cents: number; currency: string; last_purchase_at: string; products: Set<string> }>()
      for (const sale of sales) {
        const email = (sale.email || sale.purchase_email || '').toLowerCase()
        if (!email) continue
        const existing = byEmail.get(email) ?? {
          email,
          name: sale.full_name ?? '',
          purchases: 0,
          total_cents: 0,
          currency: sale.currency ?? 'usd',
          last_purchase_at: sale.created_at ?? '',
          products: new Set<string>()
        }
        existing.purchases += 1
        existing.total_cents += Number(sale.price ?? 0)
        if (sale.product_name) existing.products.add(sale.product_name)
        if ((sale.created_at ?? '') > existing.last_purchase_at) existing.last_purchase_at = sale.created_at ?? existing.last_purchase_at
        if (!existing.name && sale.full_name) existing.name = sale.full_name
        byEmail.set(email, existing)
      }
      const customers = [...byEmail.values()]
        .map((c) => ({ ...c, products: [...c.products] }))
        .sort((a, b) => b.purchases - a.purchases || b.total_cents - a.total_cents)
      return { success: true, customers, sales_read: sales.length, pages_read: Math.min(maxPages, Math.max(1, Math.ceil(sales.length / 10))) }
    }
  },
  {
    name: 'get_account',
    title: 'Get account',
    description: 'Read the connected Gumroad account: name, email, currency and payout details.',
    readOnly: true,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    run: () => call('GET', '/user')
  },
  {
    name: 'update_product',
    title: 'Update product',
    description: 'Update a Gumroad product: name, description, price in cents and published state. Only the supplied fields change.',
    readOnly: false,
    inputSchema: {
      type: 'object',
      properties: {
        product_id: { type: 'string', description: 'Gumroad product id' },
        name: { type: 'string', description: 'New product name' },
        description: { type: 'string', description: 'New product description' },
        price: { type: 'number', description: 'New price in cents' },
        published: { type: 'boolean', description: 'Whether the product is publicly listed' }
      },
      required: ['product_id'],
      additionalProperties: false
    },
    run: (args) => {
      const body: Record<string, unknown> = {}
      if (str(args.name)) body.name = str(args.name)
      if (str(args.description)) body.description = str(args.description)
      if (typeof args.price === 'number' && Number.isFinite(args.price)) body.price = args.price
      if (typeof args.published === 'boolean') body.published = args.published
      return call('PUT', `/products/${encodeURIComponent(str(args.product_id))}`, undefined, body)
    }
  }
]

function send(msg: unknown): void {
  process.stdout.write(`${JSON.stringify(msg)}\n`)
}

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e))

async function handle(msg: Record<string, unknown>): Promise<void> {
  const id = msg.id
  const method = String(msg.method ?? '')
  const params = (msg.params ?? {}) as { name?: string; arguments?: Args }
  if (method === 'initialize') {
    send({ jsonrpc: '2.0', id, result: { protocolVersion: PROTOCOL, capabilities: { tools: {} }, serverInfo: { name: 'gumroad', version: '1.0.0' } } })
    return
  }
  if (method.startsWith('notifications/')) return
  if (method === 'ping') {
    send({ jsonrpc: '2.0', id, result: {} })
    return
  }
  if (method === 'tools/list') {
    send({
      jsonrpc: '2.0',
      id,
      result: {
        tools: TOOLS.map((t) => ({
          name: t.name,
          title: t.title,
          description: t.description,
          inputSchema: t.inputSchema,
          annotations: { readOnlyHint: t.readOnly, destructiveHint: !t.readOnly }
        }))
      }
    })
    return
  }
  if (method === 'tools/call') {
    const tool = TOOLS.find((t) => t.name === params.name)
    if (!tool) {
      send({ jsonrpc: '2.0', id, error: { code: -32602, message: `أداة غير معروفة: ${String(params.name)}` } })
      return
    }
    try {
      const data = await tool.run(params.arguments ?? {})
      send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] } })
    } catch (e) {
      send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: `تعذّر تنفيذ العملية: ${messageOf(e)}` }], isError: true } })
    }
    return
  }
  if (typeof id === 'number') send({ jsonrpc: '2.0', id, error: { code: -32601, message: `طريقة غير مدعومة: ${method}` } })
}

let buffer = ''
process.stdin.setEncoding('utf8')
process.stdin.on('data', (chunk: string) => {
  buffer += chunk
  for (let nl = buffer.indexOf('\n'); nl >= 0; nl = buffer.indexOf('\n')) {
    const line = buffer.slice(0, nl).trim()
    buffer = buffer.slice(nl + 1)
    if (!line) continue
    try {
      void handle(JSON.parse(line) as Record<string, unknown>)
    } catch {}
  }
})
