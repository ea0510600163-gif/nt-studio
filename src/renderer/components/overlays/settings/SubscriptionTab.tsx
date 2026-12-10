import { useEffect, useState } from 'react'
import { ChevronDown, ExternalLink, KeyRound, LoaderCircle, RefreshCw, Wallet } from 'lucide-react'
import type { AccountState, AccountWallet, AccountWalletEvent } from '@shared/ipc'
import { useLang, L } from '@/lib/i18n'
import { SectionCard } from '@/components/settingsShared'
import { confirmAction } from '@/components/ConfirmDialog'

export default function SubscriptionTab() {
  const { lang } = useLang()
  const [account, setAccount] = useState<AccountState | null>(null)
  const [wallet, setWallet] = useState<AccountWallet | null>(null)
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)
  const [licenseKey, setLicenseKey] = useState('')
  const [licenseBusy, setLicenseBusy] = useState(false)
  const [licenseNotice, setLicenseNotice] = useState('')
  const [licenseFailure, setLicenseFailure] = useState(false)
  const planLabel = (id: string): string =>
    id === 'free' ? L(lang, 'مجاني', 'Free') : ({ starter: 'Starter', plus: 'Plus', pro: 'Pro' } as Record<string, string>)[id] ?? id
  const statusLabels: Record<string, string> = {
    none: L(lang, 'لا يوجد اشتراك مدفوع', 'No paid subscription'),
    active: L(lang, 'نشط', 'Active'),
    cancelled: L(lang, 'ملغي — يبقى حتى نهاية الفترة', 'Cancelled — active until period end'),
    past_due: L(lang, 'الدفع متأخر', 'Payment due'),
    ended: L(lang, 'منتهٍ', 'Ended'),
    refunded: L(lang, 'مسترد', 'Refunded'),
    disputed: L(lang, 'قيد النزاع', 'Disputed')
  }
  const refresh = async () => {
    setBusy(true)
    setError(false)
    try {
      const current = await window.nt.account.state()
      setAccount(current)
      setWallet(current.authenticated ? await window.nt.account.wallet() : null)
      if (current.error) setError(true)
    } catch {
      setWallet(null)
      setError(true)
    } finally { setBusy(false) }
  }
  useEffect(() => {
    void refresh()
    const offAccount = window.nt.on<AccountState>('account:changed', () => { void refresh() })
    const offWallet = window.nt.on<AccountWalletEvent>('account:wallet-changed', (event) => {
      setWallet(event.wallet)
      setError(!!event.error)
      setBusy(false)
    })
    window.addEventListener('focus', refresh)
    return () => { offAccount(); offWallet(); window.removeEventListener('focus', refresh) }
  }, [])
  const signOut = async () => {
    setBusy(true)
    try { await window.nt.account.signOut() } catch { setError(true) } finally { setBusy(false) }
  }
  const eraseAccount = async () => {
    const ok = await confirmAction({
      title: L(lang, 'حذف الحساب نهائياً؟', 'Delete account permanently?'),
      message: L(lang, 'سيتم حذف حسابك وكل بياناته نهائياً ولا يمكن استعادته.', 'Your account and all its data will be permanently deleted. This cannot be undone.'),
      confirmLabel: L(lang, 'حذف نهائي', 'Delete permanently'),
      tone: 'coral'
    })
    if (!ok) return
    setBusy(true)
    try { await window.nt.account.deleteAccount() } catch { setError(true) } finally { setBusy(false) }
  }
  const activateLicense = async () => {
    const key = licenseKey.trim()
    if (!/^[A-Za-z0-9-]{8,64}$/.test(key)) return
    setLicenseBusy(true)
    setLicenseNotice('')
    setLicenseFailure(false)
    try {
      const result = await window.nt.account.activateLicense(key)
      setLicenseKey('')
      setLicenseNotice(result.status === 'stale'
        ? L(lang, 'تم التحقق؛ الدفعة كانت مسجلة مسبقًا.', 'Verified; this payment was already recorded.')
        : L(lang, `تم تفعيل الدفعة وإضافة ${result.delta ?? 0} كريدت.`, `Payment activated; ${result.delta ?? 0} credits added.`))
      await refresh()
    } catch (e) {
      const code = e instanceof Error ? e.message : ''
      const message = code.includes('license_not_matched')
        ? L(lang, 'المفتاح غير صحيح أو لا يطابق بريد الحساب الحالي.', 'The key is invalid or does not match this account email.')
        : code.includes('license_not_eligible')
          ? L(lang, 'هذه الدفعة غير مؤهلة للتفعيل.', 'This payment is not eligible for activation.')
          : code.includes('billing_unavailable')
            ? L(lang, 'خدمة الدفع غير مهيأة حاليًا.', 'Billing is not configured yet.')
            : L(lang, 'تعذّر التفعيل؛ تحقق من المفتاح والاتصال.', 'Activation failed; check the key and connection.')
      setLicenseFailure(true)
      setLicenseNotice(message)
    } finally { setLicenseBusy(false) }
  }
  return (
    <div className="set-stack">
      <SectionCard icon={Wallet} title={L(lang, 'الحساب والاشتراك', 'Account and subscription')} desc={account?.email ?? L(lang, 'تعذّر قراءة الحساب', 'Account unavailable')}>
        {wallet && <div className="sub-current"><div>
          <span className="sub-kicker">{L(lang, 'الباقة', 'Plan')}</span>
          <strong className="sub-current-plan">{planLabel(wallet.plan_id)}</strong>
          {wallet.lifetime_access && <span className="badge" data-tone="jade">{L(lang, 'دائم — مالك البرنامج', 'Lifetime — program owner')}</span>}
          <p className="set-hint">{L(lang, 'حالة الاشتراك:', 'Subscription status:')} {statusLabels[wallet.subscription_status] ?? wallet.subscription_status}</p>
          <p className="set-hint">{L(lang, 'الرصيد المتاح:', 'Available credits:')} <strong dir="ltr">{wallet.lifetime_access ? '∞' : wallet.available.toLocaleString()}</strong></p>
          {wallet.reserved > 0 && <p className="set-hint">{L(lang, 'منه محجوز حاليًا:', 'Currently reserved:')} <strong dir="ltr">{wallet.reserved.toLocaleString()}</strong></p>}
          {wallet.current_period_end && <p className="set-hint">{L(lang, 'الاشتراك الحالي حتى:', 'Current period ends:')} <strong dir="ltr">{new Intl.DateTimeFormat(lang === 'ar' ? 'ar' : 'en', { dateStyle: 'medium' }).format(new Date(wallet.current_period_end))}</strong></p>}
        </div></div>}
        {error && <p role="alert" className="set-hint">{L(lang, 'تعذّر تحديث بيانات الاشتراك؛ أخفينا الرصيد حتى لا نعرض قيمة قديمة على أنها مؤكدة.', 'Subscription details could not be refreshed; the balance is hidden so an old value is not shown as current.')}</p>}
        {account?.authenticated && <p className="set-hint">{L(lang, `محادثاتك ورصيدك محفوظان على حسابك (${account.email ?? ''}) وينتقلان معك إلى أي جهاز تسجل الدخول فيه.`, `Your chats and credits are saved to your account (${account.email ?? ''}) and follow you to any device you sign in on.`)}</p>}
        {(!wallet || wallet.plan_id === 'free') && <div className="sub-starter">
          <div>
            <strong>{L(lang, 'Starter · 1,000 كريدت', 'Starter · 1,000 credits')}</strong>
            <p className="set-hint">{L(lang, '2.99 دولار شهريًا، مع إضافة الرصيد بعد تأكيد كل دفعة.', '$2.99 per month, with credits added after each confirmed payment.')}</p>
          </div>
          <button className="btn btn-brass" disabled={busy} onClick={() => { setBusy(true); void window.nt.account.openCheckout('starter').catch(() => setError(true)).finally(() => setBusy(false)) }}>
            <ExternalLink size={14} /> {L(lang, 'اختيار Starter', 'Choose Starter')}
          </button>
        </div>}
        {account?.authenticated && <details className="provider-details mt-4">
          <summary>{L(lang, 'لديّ مفتاح ترخيص من Gumroad', 'I have a Gumroad license key')}<ChevronDown size={16} /></summary>
          <div className="provider-details-body">
            <div>
              <label className="set-label" htmlFor="license-key">{L(lang, 'تفعيل شراء Gumroad', 'Activate a Gumroad purchase')}</label>
              <p className="set-hint">{L(lang, 'استخدمه فقط إذا اشتريت ولم يصل الرصيد بعد: أدخل مفتاح الترخيص من إيصال الشراء، ويجب أن يطابق بريد الشراء بريد حسابك. عادة يصل الرصيد تلقائيًا بعد تأكيد الدفعة.', 'Use this only if you bought a plan and the credits have not arrived: enter the license key from your receipt; the purchase email must match your account email. Credits normally arrive automatically once the payment is confirmed.')}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <input id="license-key" dir="ltr" autoComplete="off" className="field mono min-w-0 flex-1" value={licenseKey} maxLength={64} onChange={(e) => setLicenseKey(e.target.value)} placeholder={L(lang, 'مفتاح الترخيص', 'License key')} />
              <button className="btn btn-brass" disabled={licenseBusy || !/^[A-Za-z0-9-]{8,64}$/.test(licenseKey.trim())} onClick={() => void activateLicense()}>
                {licenseBusy ? <LoaderCircle size={14} className="spin" /> : <KeyRound size={14} />}
                {L(lang, 'تفعيل', 'Activate')}
              </button>
            </div>
            {licenseNotice && <p role={licenseFailure ? 'alert' : 'status'} className={`set-hint ${licenseFailure ? 'text-coral' : 'text-jade'}`}>{licenseNotice}</p>}
          </div>
        </details>}
        <div className="flex flex-wrap gap-2 mt-4">
          <button className="btn btn-brass" disabled={busy} onClick={() => void refresh()}><RefreshCw size={14} className={busy ? 'spin' : undefined} /> {L(lang, 'تحديث', 'Refresh')}</button>
          <button className="btn" disabled={busy} onClick={() => { setBusy(true); void window.nt.account.openCheckout(null).catch(() => setError(true)).finally(() => setBusy(false)) }}><ExternalLink size={14} /> {L(lang, 'عرض الباقات', 'View plans')}</button>
          <button className="btn" disabled={busy} onClick={() => void signOut()}>{L(lang, 'تسجيل الخروج', 'Sign out')}</button>
        </div>
        {account?.authenticated && <div className="mt-6 border-t border-hair pt-4">
          <p className="set-hint">{L(lang, 'حذف الحساب يمحو نهائياً: المحادثات السحابية والرصيد والاشتراك وبيانات الاستخدام. لا يمكن التراجع.', 'Deleting your account permanently erases cloud chats, credits, subscription and usage data. This cannot be undone.')}</p>
          <button className="btn btn-danger mt-2" disabled={busy} onClick={() => void eraseAccount()}>{L(lang, 'حذف الحساب نهائياً', 'Delete account permanently')}</button>
        </div>}
      </SectionCard>
    </div>
  )
}
