import type { Lang } from '@shared/types'

export const LANG_KEY = 'nt.lang'

export function storedLang(): Lang {
  try {
    return localStorage.getItem(LANG_KEY) === 'en' ? 'en' : 'ar'
  } catch {
    return 'ar'
  }
}

export function isEnglish(): boolean {
  return storedLang() === 'en'
}

export function L(lang: Lang, ar: string, en: string): string {
  return lang === 'ar' ? ar : en
}
