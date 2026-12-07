import { CreditCard, ExternalLink, Gift, Wallet } from 'lucide-react'
import { useLang } from '@/lib/i18n'
import { SUBSCRIPTION_URL } from '@/lib/links'
import { SectionCard } from '@/components/settingsShared'

const PLANS = [
  { id: 'starter', name: 'Starter', price: '2.99', credits: '1,000', featured: false },
  { id: 'plus', name: 'Plus', price: '5.99', credits: '2,500', featured: true },
  { id: 'pro', name: 'Pro', price: '9.99', credits: '5,500', featured: false }
] as const

export default function SubscriptionTab() {
  const { lang } = useLang()
  const ar = lang === 'ar'
  const openSite = (hash = '') => window.open(`${SUBSCRIPTION_URL}${hash}`, '_blank', 'noopener')

  return (
    <div className="set-stack">
      <SectionCard
        icon={Wallet}
        title={ar ? 'الاشتراك والرصيد' : 'Subscription & credits'}
        desc={ar ? 'باقتك الحالية ورصيد الكريدت الخاص بحسابك.' : 'Your current plan and your account credit balance.'}
      >
        <div className="sub-current">
          <div>
            <span className="sub-kicker">{ar ? 'الباقة الحالية' : 'Current plan'}</span>
            <strong className="sub-current-plan">{ar ? 'المجانية' : 'Free'}</strong>
            <p className="set-hint">{ar ? 'كل حساب جديد يحصل على 100 كريدت مجانية مرة واحدة.' : 'Every new account gets 100 free credits once.'}</p>
          </div>
          <button className="btn btn-brass" onClick={() => openSite()}>
            {ar ? 'إدارة الاشتراك' : 'Manage subscription'} <ExternalLink size={14} />
          </button>
        </div>
      </SectionCard>

      <SectionCard
        icon={CreditCard}
        title={ar ? 'الباقات' : 'Plans'}
        desc={ar ? 'اختر الباقة المناسبة وتنتقل مباشرة لصفحة الدفع.' : 'Pick the plan that fits and go straight to checkout.'}
        action={<span className="badge">{ar ? 'شهري' : 'Monthly'}</span>}
      >
        <div className="sub-plans">
          {PLANS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={p.featured ? 'sub-plan is-featured' : 'sub-plan'}
              onClick={() => openSite('#plans')}
            >
              <span className="sub-plan-name">{p.name}</span>
              <span className="sub-plan-price">{p.price}<small>$</small></span>
              <span className="sub-plan-credits">{p.credits} {ar ? 'كريدت / شهر' : 'credits / mo'}</span>
              <span className="sub-plan-cta">{ar ? 'اشترك' : 'Subscribe'}</span>
            </button>
          ))}
        </div>
        <p className="set-hint">
          {ar
            ? 'الدفع آمن عبر Gumroad. يُضاف الرصيد إلى حسابك تلقائياً بعد إتمام الدفع.'
            : 'Secure checkout via Gumroad. Credits are added to your account automatically after payment.'}
        </p>
      </SectionCard>

      <SectionCard
        icon={Gift}
        title={ar ? 'كيف يعمل الرصيد؟' : 'How credits work'}
        desc={ar ? 'تدفع مقابل استخدامك الفعلي فقط.' : 'You only pay for what you actually use.'}
      >
        <ul className="sub-steps">
          <li>
            <span className="sub-step-num">01</span>
            <div>
              <strong>{ar ? 'اشترك' : 'Subscribe'}</strong>
              <p>{ar ? 'يُضاف رصيد الباقة إلى حسابك بعد الدفع.' : 'Your plan credits are added after payment.'}</p>
            </div>
          </li>
          <li>
            <span className="sub-step-num">02</span>
            <div>
              <strong>{ar ? 'استخدم النموذج' : 'Use the model'}</strong>
              <p>{ar ? 'يُخصم من رصيدك حسب التوكنات الفعلية لكل طلب.' : 'Credits are deducted from the actual tokens per request.'}</p>
            </div>
          </li>
          <li>
            <span className="sub-step-num">03</span>
            <div>
              <strong>{ar ? 'احتفظ بالمتبقي' : 'Keep the rest'}</strong>
              <p>{ar ? 'الرصيد غير المستخدم يبقى لك حتى بعد إلغاء الاشتراك.' : 'Unused credits stay yours even after cancelling.'}</p>
            </div>
          </li>
        </ul>
      </SectionCard>
    </div>
  )
}
