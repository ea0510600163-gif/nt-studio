import { useEffect, useState } from 'react'
import { AlertCircle, LoaderCircle, LogOut, Wallet } from 'lucide-react'
import type { AccountState, AccountWallet, AccountWalletEvent } from '@shared/ipc'
import { L, useLang } from '@/lib/i18n'
import { useStore } from '@/lib/store'

export default function AccountChip() {
  const { lang } = useLang()
  const [account, setAccount] = useState<AccountState | null>(null)
  const [wallet, setWallet] = useState<AccountWallet | null>(null)
  const [loading, setLoading] = useState(true)
  const [walletError, setWalletError] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const openSettingsTab = useStore((s) => s.openSettingsTab)
  const notify = useStore((s) => s.notify)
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
  return (
    <span className="flex items-center gap-1">
      <button type="button" onClick={() => openSettingsTab('subscription')} aria-label={L(lang, 'الحساب والاشتراك', 'Account & subscription')} className="no-drag flex items-center gap-2 px-3 t-sm text-mute transition-colors hover:text-ink" title={walletError ? L(lang, 'تعذّر تحديث الرصيد؛ قد لا تكون البيانات محدثة.', 'Could not refresh credits; the balance may be out of date.') : account.email ?? ''}>
        {loading ? <LoaderCircle size={13} className="spin" /> : walletError ? <AlertCircle size={13} className="text-coral" /> : <Wallet size={13} />}
        {!loading && wallet && !walletError && <span dir="ltr">{wallet.lifetime_access ? '∞' : wallet.available.toLocaleString()}</span>}
        {walletError && <span>{L(lang, 'الرصيد غير متاح', 'Balance unavailable')}</span>}
        <span className="max-w-[180px] truncate" dir="ltr">{account.email}</span>
        <span className="sr-only">{L(lang, 'الحساب والرصيد المتاح', 'Account and available credits')}</span>
      </button>
      <button type="button" className="no-drag flex h-7 w-7 items-center justify-center text-mute transition-colors hover:text-ink" disabled={signingOut} onClick={() => void signOut()} aria-label={L(lang, 'تسجيل الخروج', 'Sign out')} title={L(lang, 'تسجيل الخروج', 'Sign out')}>
        {signingOut ? <LoaderCircle size={13} className="spin" /> : <LogOut size={13} />}
      </button>
    </span>
  )
}
