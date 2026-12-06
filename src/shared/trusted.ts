const LOOPBACK = /^(localhost|127(?:\.\d{1,3}){3}|0\.0\.0\.0|::1)$/i
const PRIVATE = /^(10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}|169\.254(?:\.\d{1,3}){2})$/i
const LOCAL_SUFFIX = /\.(localhost|local)$/i

export function isLocalHost(raw: string): boolean {
  const host = String(raw ?? '').replace(/^\[|\]$/g, '')
  return LOOPBACK.test(host) || PRIVATE.test(host) || LOCAL_SUFFIX.test(host)
}

export function isLocalBaseUrl(raw: string): boolean {
  try {
    const u = new URL(String(raw ?? '').trim())
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false
    return isLocalHost(u.hostname)
  } catch {
    return false
  }
}

export function isLocalUrl(raw: string): boolean {
  let u: URL
  try {
    u = new URL(raw)
  } catch {
    return false
  }
  if (u.protocol === 'file:') return true
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return false
  return isLocalHost(u.hostname)
}
