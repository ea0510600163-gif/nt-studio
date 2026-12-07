// Shared helpers for the NT Studio edge functions (Deno runtime).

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

/** Returns a response for CORS preflight requests, or null for normal requests. */
export function preflight(req: Request): Response | null {
  return req.method === 'OPTIONS' ? new Response(null, { headers: corsHeaders }) : null
}

/** Constant-time string comparison (webhook secrets, tokens). */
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

export function num(name: string, fallback: number): number {
  const raw = Deno.env.get(name)
  const n = raw === undefined || raw === '' ? NaN : Number(raw)
  return Number.isFinite(n) ? n : fallback
}

/** Conservative token estimate: Arabic is heavier per character than English. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3)
}

/**
 * Credit pricing.
 *
 * One credit is allowed to cost us CREDIT_COST_USD upstream (default $0.001).
 * Rates default to mimo-v2.6-flash: $0.14 / 1M input, $0.28 / 1M output.
 *
 * Revenue per credit (from the plans table):
 *   Starter  $2.99 / 1000 = $0.00299  -> ~67% margin at full consumption
 *   Plus     $5.99 / 2500 = $0.00240  -> ~58%
 *   Pro      $9.99 / 5500 = $0.00182  -> ~45%
 * The 100 free credits cost us ~$0.10 at most, which is the signup acquisition cost.
 */
export function creditsFor(inputTokens: number, outputTokens: number): number {
  const inRate = num('INPUT_COST_PER_MTOK', 0.14)
  const outRate = num('OUTPUT_COST_PER_MTOK', 0.28)
  const creditCost = num('CREDIT_COST_USD', 0.001)
  const cost = (inputTokens / 1_000_000) * inRate + (outputTokens / 1_000_000) * outRate
  return Math.max(1, Math.ceil(cost / creditCost))
}
