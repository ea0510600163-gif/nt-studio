export const corsHeaders: Record<string, string> = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type, x-client-info, apikey',
  'access-control-allow-methods': 'POST, OPTIONS'
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'content-type': 'application/json; charset=utf-8', ...headers }
  })
}

export function preflight(req: Request): Response | null {
  return req.method === 'OPTIONS' ? new Response(null, { headers: corsHeaders }) : null
}

export function timingSafeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a)
  const y = new TextEncoder().encode(b)
  if (x.length !== y.length) return false
  let diff = 0
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i]
  return diff === 0
}

export function env(name: string, fallback = ''): string {
  return Deno.env.get(name) ?? fallback
}

function keyFromDictionary(name: string): string {
  const raw = env(name)
  if (!raw) return ''
  const keys: unknown = JSON.parse(raw)
  if (!keys || typeof keys !== 'object' || Array.isArray(keys)) throw new Error('supabase_keys_invalid')
  const key = (keys as Record<string, unknown>).default
  return typeof key === 'string' ? key : ''
}

export function supabaseKeys(): { publishable: string; secret: string } {
  return {
    publishable: keyFromDictionary('SUPABASE_PUBLISHABLE_KEYS') || env('SUPABASE_ANON_KEY'),
    secret: keyFromDictionary('SUPABASE_SECRET_KEYS') || env('SUPABASE_SERVICE_ROLE_KEY')
  }
}

export interface CreditRates {
  inputPerMillion: number
  outputPerMillion: number
  creditUsd: number
}

export function creditRates(): CreditRates | null {
  const input = Deno.env.get('INPUT_COST_PER_MTOK')
  const output = Deno.env.get('OUTPUT_COST_PER_MTOK')
  const credit = Deno.env.get('CREDIT_COST_USD')
  if (input === undefined || output === undefined || credit === undefined || !input.trim() || !output.trim() || !credit.trim()) return null
  const inputPerMillion = Number(input)
  const outputPerMillion = Number(output)
  const creditUsd = Number(credit)
  if (![inputPerMillion, outputPerMillion, creditUsd].every(Number.isFinite) || inputPerMillion < 0 || outputPerMillion < 0 || creditUsd <= 0) return null
  return { inputPerMillion, outputPerMillion, creditUsd }
}

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3)
}

export function creditsFor(inputTokens: number, outputTokens: number, rates: CreditRates): number {
  if (!Number.isSafeInteger(inputTokens) || inputTokens < 0 || !Number.isSafeInteger(outputTokens) || outputTokens < 0) {
    throw new Error('invalid_token_count')
  }
  const cost = (inputTokens / 1_000_000) * rates.inputPerMillion + (outputTokens / 1_000_000) * rates.outputPerMillion
  return Math.max(1, Math.ceil(cost / rates.creditUsd))
}
