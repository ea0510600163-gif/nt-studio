import { useEffect, useRef, useState } from 'react'
import { AlertCircle, ChevronDown, ExternalLink, LoaderCircle, LogOut, Settings, Wallet } from 'lucide-react'
import type { AccountState, AccountWallet, AccountWalletEvent } from '@shared/ipc'
import { L, useLang } from '@/lib/i18n'
import { useStore } from '@/lib/store'

export default function AccountChip({ rail = false }: { rail?: boolean }) {
  const { lang } = useLang()
  const [account, setAccount] = useState<AccountState | null>(null)
  const [wallet, setWallet] = useState<AccountWallet | null>(null)
  const [loading, setLoading] = useState(true)
  const [walletError, setWalletError] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLSpanElement>(null)
  const openSettingsTab = useStore((s) => s.openSettingsTab)
  const notify = useStore((s) => s.notify)
  useEffect(() => {
    const f = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    window.addEventListener('mousedown', f)
    return () => window.removeEventListener('mousedown', f)
  }, [])
  const planLabel = (id: string): string =>
    id === 'free' ? L(lang, 'مجاني', 'Free') : ({ starter: 'Starter', plus: 'Plus', pro: 'Pro' } as Record<string, string>)[id] ?? id
  const signOut = async () => {
    setSigningOut(true)
    try { await window.nt.account.signOut() } catch { setSigningOut(false) }
  }
  useEffect(() => {
    const offWelcome = window.nt.on<{ credits: number }>('account:welcome-granted', (event) => {
      notify(lang === 'ar' ? `حصلت على ${event.credits.toLocaleString('ar')} كريديت مجاناً لبدء التجربة` : `You received ${event.credits.toLocaleString()} free credits to get started`, 'info')
    })
    return offWelcome
  }, [lang, notify])
  useEffect(() => {
    let active = true
    const load = async () => {
      setLoading(true)
      try {
        const current = await window.nt.account.state()
        if (!active) return
        setAccount(current)
        if (!current.authenticated) {
          setWallet(null)
          setWalletError(false)
          return
        }
        try {
          setWallet(await window.nt.account.wallet())
          setWalletError(false)
        } catch {
          setWallet(null)
          setWalletError(true)
        }
      } catch {
        if (active) {
          setAccount(null)
          setWallet(null)
          setWalletError(true)
        }
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    const offAccount = window.nt.on<AccountState>('account:changed', () => { void load() })
    const offWallet = window.nt.on<AccountWalletEvent>('account:wallet-changed', (event) => {
      if (!active) return
      setWallet(event.wallet)
      setWalletError(!!event.error)
      setLoading(false)
    })
    window.addEventListener('focus', load)
    return () => { active = false; offAccount(); offWallet(); window.removeEventListener('focus', load) }
  }, [])
  if (!account?.authenticated) return null
  const initial = (account.email ?? '?').charAt(0).toUpperCase()
  const railTitle = walletError
    ? L(lang, 'تعذّر تحديث الرصيد؛ قد لا تكون البيانات محدثة.', 'Could not refresh credits; the balance may be out of date.')
    : `${account.email ?? ''}${wallet && !walletError ? ` · ${wallet.lifetime_access ? '∞' : wallet.available.toLocaleString()} ${L(lang, 'كريديت', 'credits')}` : ''}`
  return (
    <span ref={ref} className={rail ? 'no-drag relative flex justify-center' : 'no-drag relative flex items-center gap-1'}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open} aria-label={L(lang, 'الحساب والاشتراك', 'Account & subscription')} className={rail ? 'rail-action' : 'flex items-center gap-2 px-3 t-sm text-mute transition-colors hover:text-ink'} title={rail ? railTitle : walletError ? L(lang, 'تعذّر تحديث الرصيد؛ قد لا تكون البيانات محدثة.', 'Could not refresh credits; the balance may be out of date.') : account.email ?? ''}>
        <span className="relative flex shrink-0 items-center justify-center" aria-hidden="true">
          <span className={`flex h-6 w-6 items-center justify-center rounded-full bg-surface font-bold text-ink ${rail ? 't-sm' : 't-xs'}`}>{initial}</span>
          {rail && walletError && <span className="absolute -end-0.5 -top-0.5 h-2 w-2 rounded-full bg-coral" />}
        </span>
        {rail ? <span>{L(lang, 'الحساب', 'Account')}</span> : <>
          {loading ? <LoaderCircle size={13} className="spin" /> : walletError ? <AlertCircle size={13} className="text-coral" /> : <Wallet size={13} />}
          {!loading && wallet && !walletError && <span dir="ltr">{wallet.lifetime_access ? '∞' : wallet.available.toLocaleString()}</span>}
          {walletError && <span>{L(lang, 'الرصيد غير متاح', 'Balance unavailable')}</span>}
          <span className="max-w-[180px] truncate" dir="ltr">{account.email}</span>
          <ChevronDown size={13} className={`shrink-0 text-faint transition ${open ? 'rotate-180' : ''}`} />
        </>}
        <span className="sr-only">{L(lang, 'الحساب والرصيد المتاح', 'Account and available credits')}</span>
      </button>
      {open && (
        <div className={`pop rise absolute z-50 w-72 r-4 p-2 ${rail ? 'bottom-0 right-full mr-[var(--sp-2)]' : 'end-0 top-full mt-[var(--sp-2)]'}`} role="menu" aria-label={L(lang, 'الحساب', 'Account')} onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false) }}>
          <div className="flex items-center gap-2.5 px-2.5 py-2">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface t-sm font-bold text-ink" aria-hidden="true">{initial}</span>
            <span className="min-w-0">
              <span className="block max-w-[190px] truncate t-sm font-semibold text-ink" dir="ltr">{account.email}</span>
              <span className="block t-xs text-mute">
                {wallet && !walletError
                  ? `${planLabel(wallet.plan_id)} · ${wallet.lifetime_access ? '∞' : wallet.available.toLocaleString()} ${L(lang, 'كريديت متاح', 'credits available')}`
                  : L(lang, 'تعذّر تحديث الرصيد', 'Balance unavailable')}
              </span>
            </span>
          </div>
          <div className="border-t border-hair pt-1.5">
            <button type="button" role="menuitem" className="menu-item flex w-full items-center gap-2.5 r-2 px-2.5 py-2 text-start t-sm" onClick={() => { setOpen(false); void window.nt.account.openCheckout(null).catch(() => notify(lang === 'ar' ? 'تعذّر فتح صفحة الباقات' : 'Could not open the plans page', 'error')) }}>
              <ExternalLink size={15} className="shrink-0 text-mute" />
              {L(lang, 'عرض الباقات والرصيد', 'View plans & balance')}
            </button>
            <button type="button" role="menuitem" className="menu-item flex w-full items-center gap-2.5 r-2 px-2.5 py-2 text-start t-sm" onClick={() => { setOpen(false); openSettingsTab('subscription') }}>
              <Settings size={15} className="shrink-0 text-mute" />
              {L(lang, 'الإعدادات', 'Settings')}
            </button>
            <button type="button" role="menuitem" className="menu-item flex w-full items-center gap-2.5 r-2 px-2.5 py-2 text-start t-sm" disabled={signingOut} onClick={() => { setOpen(false); void signOut() }}>
              {signingOut ? <LoaderCircle size={15} className="spin shrink-0 text-mute" /> : <LogOut size={15} className="shrink-0 text-mute" />}
              {L(lang, 'تسجيل الخروج', 'Sign out')}
            </button>
          </div>
        </div>
      )}
    </span>
  )
}
