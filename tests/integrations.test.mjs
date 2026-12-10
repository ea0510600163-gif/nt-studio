import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

const ROOT = new URL('..', import.meta.url).href

registerHooks({
  resolve(specifier, context, nextResolve) {
    let s = specifier
    if (s.startsWith('@shared/')) s = new URL('src/shared/' + s.slice('@shared/'.length) + '.ts', ROOT).href
    else if (s.startsWith('.') && !/\.(ts|mjs|js|json|cjs)$/.test(s)) s = new URL(s + '.ts', context.parentURL).href
    return nextResolve(s, context)
  }
})

const {
  PLATFORM_IDS,
  PLATFORMS,
  CATEGORIES,
  parseIntegrationTool,
  namespacedToolName,
  isIntegrationId,
  isConnectorEnabled,
  classifyTool,
  operationTitle,
  describeOperation
} = await import(ROOT + 'src/shared/integrations.ts')

test('كتالوج المنصات يغطي كل الموصلات بهوية ووصف وصلاحيات ثنائية اللغة', () => {
  assert.ok(PLATFORM_IDS.length >= 30)
  assert.equal(new Set(PLATFORM_IDS).size, PLATFORM_IDS.length)
  for (const id of PLATFORM_IDS) {
    const p = PLATFORMS[id]
    assert.ok(p.name.ar && p.name.en, id)
    assert.ok(p.description.ar && p.description.en, id)
    assert.ok(p.auth.ar && p.auth.en && p.authDetail.ar && p.authDetail.en, id)
    assert.ok(p.accent.startsWith('#'), id)
    assert.ok(p.capabilities.length > 0, id)
    assert.ok(CATEGORIES.includes(p.category), id)
    assert.match(p.url, /^https:\/\//, id)
    assert.ok(['oauth-dcr', 'oauth-manual', 'api-key', 'none'].includes(p.authKind), id)
    assert.ok(p.exampleTools.length > 0, id)
    assert.ok(isIntegrationId(id))
  }
  assert.equal(isIntegrationId('dropbox'), false)
})

test('اختيار الموصلات لكل محادثة: بلا اختيار يعني الكل، والمصفوفة تحدّد المفعّل', () => {
  assert.equal(isConnectorEnabled(null, 'github'), true)
  assert.equal(isConnectorEnabled(undefined, 'stripe'), true)
  assert.equal(isConnectorEnabled([], 'stripe'), false)
  assert.equal(isConnectorEnabled(['stripe'], 'stripe'), true)
  assert.equal(isConnectorEnabled(['stripe'], 'notion'), false)
})

test('كل فئة تحوي موصلًا واحدًا على الأقل', () => {
  for (const category of CATEGORIES) {
    assert.ok(PLATFORM_IDS.some((id) => PLATFORMS[id].category.en === category.en), category.en)
  }
})

test('تسمية الأدوات تمنع التصادم بين المنصات ويمكن تحليلها', () => {
  for (const id of PLATFORM_IDS) {
    const name = namespacedToolName(id, 'list_things')
    assert.equal(name, `${id}_list_things`)
    assert.deepEqual(parseIntegrationTool(name), { platform: id, tool: 'list_things' })
  }
  assert.equal(parseIntegrationTool('read_file'), null)
  assert.equal(parseIntegrationTool('github_'), null)
  assert.equal(namespacedToolName('github', 'a'.repeat(80)).length, 64)
})

test('تصنيف الأدوات: القراءة لا تتطلب موافقة والتعديل يتطلبها', () => {
  assert.equal(classifyTool({ name: 'list_pull_requests' }).readOnly, true)
  assert.equal(classifyTool({ name: 'get_file_contents' }).readOnly, true)
  assert.equal(classifyTool({ name: 'issue_read' }).readOnly, true)
  assert.equal(classifyTool({ name: 'create_pull_request' }).readOnly, false)
  assert.equal(classifyTool({ name: 'execute_sql' }).readOnly, false)
  assert.equal(classifyTool({ name: 'delete_repo' }).destructive, true)
  assert.equal(classifyTool({ name: 'get_file_contents', readOnly: false }).readOnly, false)
  assert.equal(classifyTool({ name: 'custom_tool', readOnly: true }).readOnly, true)
})

test('الوصف بالعربية والإنجليزية يشرح العملية والهدف بلغة طبيعية', () => {
  const ar = describeOperation('github', { name: 'create_pull_request' }, { owner: 'nt', repo: 'studio', base: 'main', head: 'feat' })
  assert.equal(ar.title.ar, 'إنشاء طلبات السحب')
  assert.match(ar.summary.ar, /سيقوم الذكاء الاصطناعي بـإنشاء طلبات السحب على حسابك في GitHub/)
  assert.deepEqual(ar.details.map((d) => d.label.ar), ['المالك', 'المستودع', 'الفرع الأساس', 'فرع المصدر'])

  const en = describeOperation('supabase', { name: 'execute_sql' }, { project_id: 'abc', sql: 'select 1' })
  assert.equal(en.title.en, 'Run an SQL query')
  assert.match(en.summary.en, /on your Supabase account/)
  assert.deepEqual(en.details.map((d) => d.label.en), ['Project', 'SQL query'])
})

test('الوصف يقتطع المعطيات الطويلة ويحدّد عدد التفاصيل', () => {
  const args = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`k${i}`, 'x'.repeat(400)]))
  const d = describeOperation('gumroad', { name: 'update_product' }, args)
  assert.equal(d.details.length, 6)
  assert.ok(d.details.every((x) => x.value.length <= 161))
})

test('أيقونات المنصات: صورة ملونة لكل موصّل وبديل حرفي احتياطي', async () => {
  const fs = await import('node:fs/promises')
  const source = await fs.readFile(new URL('src/renderer/lib/platforms.tsx', ROOT), 'utf8')
  assert.match(source, /export function PlatformIcon/)
  assert.match(source, /connector-imgs\/\$\{id\}\.png/)
  assert.match(source, /brand-img/)
  const pngMagic = [137, 80, 78, 71, 13, 10, 26, 10]
  for (const id of PLATFORM_IDS) {
    const png = await fs.readFile(new URL(`src/renderer/assets/connector-imgs/${id}.png`, ROOT))
    assert.ok(png.length > 5000, id)
    assert.deepEqual([...png.subarray(0, 8)], pngMagic, id)
  }
  assert.match(source, /PLATFORMS\[id\]\.name\.en\.charAt\(0\)\.toUpperCase\(\)/)
})

test('سجل أدوات التكامل يبدأ فارغًا ويقبل الاستبدال لكل منصة', async () => {
  const idx = await import(ROOT + 'src/main/integrations/toolIndex.ts')
  idx.setPlatformTools('github', [{ tool: 'a', title: 'A', description: 'a', schema: {}, readOnly: true, destructive: false }])
  assert.ok(idx.integrationToolEntry('github_a'))
  assert.equal(idx.allIntegrationToolEntries().length, 1)
  idx.setPlatformTools('github', [{ tool: 'b', title: 'B', description: 'b', schema: {}, readOnly: false, destructive: false }])
  assert.equal(idx.integrationToolEntry('github_a'), undefined)
  assert.equal(idx.integrationToolEntry('github_b').platform, 'github')
  idx.clearPlatformTools('github')
  assert.equal(idx.allIntegrationToolEntries().length, 0)
})

test('خادم Gumroad المحلي يعرّف الأدوات الحقيقية لواجهة API v2', async () => {
  const source = await (await import('node:fs/promises')).readFile(new URL('src/main/integrations/gumroadServer.ts', ROOT), 'utf8')
  for (const tool of ['list_products', 'get_product', 'list_sales', 'get_sale', 'list_customers', 'get_account', 'update_product']) {
    assert.match(source, new RegExp(`name: '${tool}'`))
  }
  assert.match(source, /api\.gumroad\.com\/v2/)
  assert.match(source, /ELECTRON_RUN_AS_NODE|GUMROAD_ACCESS_TOKEN/)
  assert.match(source, /tools\/call/)
})

test('خادم GitHub البعيد يعمل عبر تفويض bearer ونطاق محدد', async () => {
  const source = await (await import('node:fs/promises')).readFile(new URL('src/main/integrations/hub.ts', ROOT), 'utf8')
  assert.match(source, /api\.githubcopilot\.com\/mcp/)
  assert.match(source, /authorization: `Bearer \$\{token\}`/)
  assert.match(source, /x-mcp-toolsets/)
  assert.match(source, /mcp\.supabase\.com\/mcp/)
  assert.match(source, /pkceChallenge/)
  assert.match(source, /refreshSupabaseToken/)
  assert.match(source, /safeStorage|\bsecrets\b/)
})
