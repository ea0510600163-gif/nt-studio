const KEY_PREFIX = /\b(?:sb_(?:publishable|secret)|sk|gh[pousr]|xox[abprs]|AIza|glpat)[-_][A-Za-z0-9_-]{10,}/g

const KEY_VALUE =
  /((?:api[_-]?key|access[_-]?token|auth[_-]?token|token|secret|password|passwd|pwd)\s*[:=]\s*['"]?)([^\s'"`,;)]{8,})/gi

export const maskSecret = (value: string): string =>
  value.length <= 10 ? '••••••' : `${value.slice(0, Math.min(8, value.length - 4))}…${value.slice(-4)}`

export const maskSecrets = (text: string): string =>
  text.replace(KEY_PREFIX, maskSecret).replace(KEY_VALUE, (_match, head: string, value: string) => head + maskSecret(value))
