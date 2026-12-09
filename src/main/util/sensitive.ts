const SENSITIVE_PATH =
  /(^|[\s"'=[\\/])[\w.-]*\.env(?![A-Za-z0-9])|(^|[\s"'=[\\/]|\.)id_(rsa|dsa|ecdsa|ed25519)(?![A-Za-z0-9])|\.(pem|key|pfx|p12|jks|keystore|snk|kdbx)(?![A-Za-z0-9])|wallet\.dat|(^|[\s"'=[\\/])[\w.-]*(passwords?|passwd|secrets?|credentials?|\.netrc|\.npmrc|\.pgpass|\.git-credentials|\.htpasswd)(?![A-Za-z0-9])/i

export const isSensitivePath = (path: string): boolean => SENSITIVE_PATH.test(String(path ?? ''))
