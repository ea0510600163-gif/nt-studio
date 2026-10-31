import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

export const errText = (e: unknown): string => {
  const raw = e instanceof Error ? e.message : String(e)
  return raw.replace(/^Error invoking remote method '[^']+': /, '')
}

export function SectionCard({ icon: Icon, title, desc, action, className, children }: { icon: LucideIcon; title: string; desc?: string; action?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <div className={className ? `set-card ${className}` : 'set-card'}>
      <div className="set-card-head">
        <span className="set-card-icon"><Icon size={17} /></span>
        <div className="set-card-copy">
          <h3 className="set-card-title">{title}</h3>
          {desc && <p className="set-card-desc">{desc}</p>}
        </div>
        {action && <div className="set-card-action">{action}</div>}
      </div>
      <div className="set-card-body">{children}</div>
    </div>
  )
}
