import { useEffect, useState } from 'react'
import type { AccountState } from '@shared/ipc'
import { LoaderCircle, Minus, X } from 'lucide-react'
import { L, useLang } from '@/lib/i18n'

export default function AccountGate({ children }: { children: React.ReactNode }) {
  const { lang, setLang } = useLang()
  const [account, setAccount] = useState<AccountState | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let changed = false
    const off = window.nt.on<AccountState>('account:changed', (value) => { changed = true; setAccount(value) })
    void window.nt.account.state().then((value) => { if (!changed) setAccount(value) }).catch(() => {
      if (changed) return
      setTimeout(() => {
        if (changed) return
        void window.nt.account.state().then((value) => { if (!changed) setAccount(value) }).catch(() => { if (!changed) setFailed(true) })
      }, 900)
    })
    return off
  }, [])

  if (account?.authenticated) return children
  const signIn = async () => {
    setBusy(true)
    setFailed(false)
    try { await window.nt.account.signIn() } catch { setFailed(true) } finally { setBusy(false) }
  }
  return (
    <div className="gate-screen flex h-full flex-col">
      <header className="drag flex h-[46px] shrink-0 items-center justify-between px-2">
        <button className="btn btn-ghost no-drag h-8 px-3 t-sm text-mute" onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}>
          {lang === 'ar' ? 'English' : 'العربية'}
        </button>
        <div className="no-drag flex h-full items-stretch">
          <button className="win-btn" aria-label={L(lang, 'تصغير', 'Minimize')} onClick={() => void window.nt.window.minimize()}><Minus size={15} /></button>
          <button className="win-btn" data-act="close" aria-label={L(lang, 'إغلاق', 'Close')} onClick={() => void window.nt.window.close()}><X size={15} /></button>
        </div>
      </header>

      <main className="flex flex-1 flex-col items-center justify-center px-6">
        <img src="./favicon.png" width={96} height={96} alt="" draggable={false} className="gate-mark select-none" />
        <h1 className="mt-6 font-display t-5xl font-bold tracking-tight">Pilot</h1>
        <p className="mt-2 max-w-[44ch] text-center t-sm text-mute">
          {L(lang, 'سجّل الدخول عبر المتصفح لربط حسابك واشتراكك بهذا الجهاز.', 'Sign in through your browser to connect your account and subscription to this device.')}
        </p>
        <p className="mt-3 max-w-[46ch] text-center t-sm text-mute">
          {L(lang, 'اشتركت من المتصفح قبل تثبيت Pilot؟ سجّل بنفس البريد وسيظهر رصيدك ومحادثاتك فوراً.', 'Subscribed in the browser before installing Pilot? Sign in with the same email and your credits and chats appear right away.')}
        </p>
        {!account && !failed && <p role="status" className="mt-5 flex items-center gap-2 t-sm text-mute"><LoaderCircle size={15} className="spin" />{L(lang, 'جارٍ التحقق من حالة الحساب…', 'Checking account status…')}</p>}
      </main>

      <div className="mx-auto w-full max-w-[440px] shrink-0 px-6 pb-10">
        {(failed || account?.error) && (
          <p role="alert" className="mb-3 text-center t-sm text-coral">
            {L(lang, 'تعذّر الاتصال بالحساب. تحقق من اتصال الإنترنت وأعد المحاولة.', 'Could not connect to your account. Check your connection and try again.')}
          </p>
        )}
        {account?.pending && (
          <p role="status" className="mb-3 text-center t-sm text-mute">
            {L(lang, 'أكمل تسجيل الدخول في المتصفح وسيفتح Pilot تلقائيًا.', 'Complete sign-in in your browser and Pilot will open automatically.')}
          </p>
        )}
        {account?.lastEmail && (
          <p role="status" className="mb-3 flex items-center justify-center gap-2 text-center t-sm text-mute">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface t-xs font-bold text-ink" aria-hidden="true">{account.lastEmail.charAt(0).toUpperCase()}</span>
            <span dir="ltr" className="max-w-[240px] truncate">{account.lastEmail}</span>
            <span>· {L(lang, 'آخر حساب على هذا الجهاز', 'Last account on this device')}</span>
          </p>
        )}
        <button className="btn btn-brass h-10 w-full justify-center" disabled={busy || (!account && !failed)} onClick={() => void signIn()}>
          {busy && <LoaderCircle size={15} className="spin" />}
          {busy
            ? L(lang, 'جارٍ فتح المتصفح…', 'Opening browser…')
            : account?.pending
              ? L(lang, 'إعادة فتح تسجيل الدخول', 'Reopen sign-in')
              : account?.lastEmail
                ? L(lang, `المتابعة بـ ${account.lastEmail}`, `Continue as ${account.lastEmail}`)
                : L(lang, 'تسجيل الدخول', 'Sign in')}
        </button>
      </div>
    </div>
  )
}
