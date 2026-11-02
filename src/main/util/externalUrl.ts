const MS_PROTOCOL = /^ms-[a-z0-9-]+:$/

export type ExternalUrlVerdict = { ok: true; url: string } | { ok: false; reason: string }

export function externalUrlVerdict(raw: string): ExternalUrlVerdict {
  let parsed: URL
  try {
    parsed = new URL(raw)
  } catch {
    return { ok: false, reason: 'رابط غير صالح' }
  }
  const { protocol } = parsed
  if (protocol === 'https:' || protocol === 'http:' || MS_PROTOCOL.test(protocol)) return { ok: true, url: parsed.href }
  return { ok: false, reason: `بروتوكول غير مسموح (${protocol})` }
}
