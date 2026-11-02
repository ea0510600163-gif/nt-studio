import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Lang } from '@shared/types'
import { useStore } from './store'
import { LANG_KEY, storedLang } from './lang'

const Ctx = createContext<{ lang: Lang; setLang: (l: Lang) => void }>({ lang: 'ar', setLang: () => {} })

function readInitial(): Lang {
  return storedLang()
}

export function LangProvider({ children }: { children: ReactNode }) {
  const settingsLang = useStore((s) => s.settings?.language)
  const [local, setLocal] = useState<Lang>(readInitial)
  const lang = settingsLang ?? local

  useEffect(() => {
    document.documentElement.lang = lang
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
    try {
      localStorage.setItem(LANG_KEY, lang)
    } catch {}
  }, [lang])

  const setLang = useCallback((l: Lang) => {
    setLocal(l)
    void useStore.getState().setSettings({ language: l }).catch(() => {})
  }, [])

  const value = useMemo(() => ({ lang, setLang }), [lang, setLang])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useLang(): { lang: Lang; setLang: (l: Lang) => void; ar: boolean } {
  const v = useContext(Ctx)
  return { lang: v.lang, setLang: v.setLang, ar: v.lang === 'ar' }
}

export function L(lang: Lang, ar: string, en: string): string {
  return lang === 'ar' ? ar : en
}
