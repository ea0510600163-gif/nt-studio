const SENSITIVE_PATH =
  /(^|[\s"'=[\\/])\.env(\.|$)|(^|[\s"'=[\\/]|\.)id_(rsa|dsa|ecdsa|ed25519)$|\.(pem|key|pfx|p12|jks|keystore|snk|kdbx)$|wallet\.dat|(^|[\s"'=[\\/])(passwords?|passwd|secrets?|credentials?|\.netrc|\.npmrc|\.pgpass|\.git-credentials|\.htpasswd)(\.|$)/i

export const isSensitivePath = (path: string): boolean => SENSITIVE_PATH.test(String(path ?? ''))
