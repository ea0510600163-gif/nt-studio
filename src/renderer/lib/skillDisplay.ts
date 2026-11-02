import type { Lang, SkillInfo } from '@shared/types'

export const skillLabel = (s: SkillInfo, lang: Lang): string =>
  lang === 'ar' ? s.labelAr?.trim() || s.label : s.label

export const skillDesc = (s: SkillInfo, lang: Lang): string =>
  lang === 'ar' ? s.descriptionAr?.trim() || s.description : s.description
