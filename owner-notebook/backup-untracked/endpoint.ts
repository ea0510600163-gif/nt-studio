export type EndpointStyle = 'openai' | 'anthropic' | 'responses'
export type EndpointOp = 'chat' | 'messages' | 'responses' | 'models'

const OPERATION_SUFFIXES = ['/chat/completions', '/completions', '/messages', '/responses', '/models']
const VERSION_SEGMENT = /\/v\d+(?:[a-z0-9.]*)?$/i
const AZURE_API_VERSION = '2024-10-21'

export function normalizeBase(baseUrl: string): string {
  const raw = String(baseUrl ?? '').trim()
  if (!raw) return ''
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`
  let u: URL
  try {
    u = new URL(withScheme)
  } catch {
    return raw.replace(/\/+$/, '')
  }
  let path = u.pathname.replace(/\/+$/, '')
  const lower = path.toLowerCase()
  for (const suffix of OPERATION_SUFFIXES) {
    if (lower.endsWith(suffix)) {
      path = path.slice(0, -suffix.length)
      break
    }
  }
  u.pathname = path || '/'
  u.hash = ''
  return u.toString().replace(/\/+$/, '')
}

export function isAzureOpenAi(baseUrl: string): boolean {
  try {
    return /\.openai\.azure\.com$/i.test(new URL(normalizeBase(baseUrl)).hostname)
  } catch {
    return false
  }
}

function operationSuffix(op: EndpointOp): string {
  if (op === 'models') return '/models'
  if (op === 'responses') return '/responses'
  if (op === 'messages') return '/messages'
  return '/chat/completions'
}

export function endpointUrl(baseUrl: string, style: EndpointStyle, op: EndpointOp): string {
  const normalized = normalizeBase(baseUrl)
  if (!normalized) return ''
  let u: URL
  try {
    u = new URL(normalized)
  } catch {
    return normalized
  }
  const path = u.pathname === '/' ? '' : u.pathname.replace(/\/+$/, '')
  const suffix = operationSuffix(op)
  if (!path) u.pathname = `/v1${suffix}`
  else if (style === 'anthropic' && !VERSION_SEGMENT.test(path)) u.pathname = `${path}/v1${suffix}`
  else u.pathname = `${path}${suffix}`
  if (isAzureOpenAi(normalized) && op !== 'models' && !u.searchParams.has('api-version')) u.searchParams.set('api-version', AZURE_API_VERSION)
  return u.toString()
}

export function authHeaders(style: EndpointStyle, baseUrl: string, apiKey: string): Record<string, string> {
  if (!apiKey) return {}
  if (isAzureOpenAi(baseUrl)) return { 'api-key': apiKey }
  if (style === 'anthropic') return { 'x-api-key': apiKey, authorization: `Bearer ${apiKey}` }
  return { authorization: `Bearer ${apiKey}` }
}

export function operationForStyle(style: EndpointStyle): EndpointOp {
  return style === 'anthropic' ? 'messages' : style === 'responses' ? 'responses' : 'chat'
}
