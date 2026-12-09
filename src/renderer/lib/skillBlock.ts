export interface SkillBlock {
  label: string
  id: string
  content: string
  rest: string
}

const BLOCK_PATTERN = /^\[(?:المهارة المفعّلة|Active skill): (.+?) \((.+?)\)\]\n([\s\S]*?)\n\[\/(?:المهارة|Active skill)\](?:\n\n|$)/

export function formatSkillBlock(label: string, id: string, content: string, lang: 'ar' | 'en' = 'ar'): string {
  return lang === 'en' ? `[Active skill: ${label} (${id})]\n${content}\n[/Active skill]` : `[المهارة المفعّلة: ${label} (${id})]\n${content}\n[/المهارة]`
}

export function splitSkillBlock(text: string): SkillBlock | null {
  const m = BLOCK_PATTERN.exec(text)
  if (!m) return null
  return { label: m[1], id: m[2], content: m[3], rest: text.slice(m[0].length) }
}
