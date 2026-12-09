import { Bot, Code2, LayoutPanelLeft, MessageSquare, Minus, PanelLeft, Sparkles, Square, X } from 'lucide-react'
import type { WorkspaceLayout } from './WorkspaceRail'
import type { SessionMode } from '@shared/types'
import { useEffect, useState } from 'react'
import { useLang } from '@/lib/i18n'
import AccountChip from './AccountChip'


function WindowControls() {
  const { lang } = useLang()
  const [max, setMax] = useState(false)
  useEffect(() => {
    void window.nt.window.isMaximized().then(setMax).catch(() => {})
    return window.nt.on<{ maximized: boolean }>('window:state', (s) => setMax(s.maximized))
  }, [])
  const minimizeLabel = lang === 'ar' ? 'تصغير' : 'Minimize'
  const maximizeLabel = max ? (lang === 'ar' ? 'استعادة' : 'Restore') : lang === 'ar' ? 'تكبير' : 'Maximize'
  const closeLabel = lang === 'ar' ? 'إغلاق إلى روبوت سطح المكتب' : 'Close to desktop robot'
  return (
    <div className="no-drag flex h-full items-stretch">
      <button className="win-btn" title={minimizeLabel} aria-label={minimizeLabel} onClick={() => void window.nt.window.minimize()}><Minus size={15} /></button>
      <button className="win-btn" title={maximizeLabel} aria-label={maximizeLabel} onClick={() => { void window.nt.window.toggleMaximize().then(() => window.nt.window.isMaximized()).then(setMax).catch(() => {}) }}>
        <Square size={11} strokeWidth={2.4} />
      </button>
      <button className="win-btn" data-act="close" title={closeLabel} aria-label={closeLabel} onClick={() => void window.nt.window.close()}><X size={15} /></button>
    </div>
  )
}

export default function TopBar({ layout, onLayout, mode, onMode }: { layout: WorkspaceLayout; onLayout: (value: WorkspaceLayout) => void; mode: SessionMode; onMode: (m: SessionMode) => void }) {
  const { lang } = useLang()
  return (
    <header
      className="studio-topbar drag"
      onDoubleClick={(e) => {
        if ((e.target as HTMLElement).closest('button, [role=button], input, select')) return
        void window.nt.window.toggleMaximize()
      }}
    >
      <div className="studio-brand no-drag">
        <span className="brand-symbol"><Sparkles size={17} /></span>
        <span className="brand-wordmark" dir="ltr">NT<span>STUDIO</span></span>
        <span className="brand-edition">PRO</span>
      </div>

      <div className="layout-switch no-drag" role="group" aria-label={lang === 'ar' ? 'وضع العمل' : 'Work mode'}>
        {([['studio', Code2, lang === 'ar' ? 'وضع Studio — برمجة ومشاريع' : 'Studio mode — coding & projects'], ['agent', Bot, lang === 'ar' ? 'إيجنت — تحكم كامل بالكمبيوتر' : 'Agent — full computer control']] as const).map(([m, Icon, label]) => (
          <button key={m} className="icon-btn" data-active={mode === m} aria-pressed={mode === m} aria-label={label} title={label} onClick={() => onMode(m)}>
            <Icon size={15} />
          </button>
        ))}
      </div>

      <div className="layout-switch no-drag" role="group" aria-label={lang === 'ar' ? 'تخطيط مساحة العمل' : 'Workspace layout'}>
        {([['split', LayoutPanelLeft, lang === 'ar' ? 'مساحة متكاملة' : 'Split view'], ['chat', MessageSquare, lang === 'ar' ? 'تركيز المحادثة' : 'Chat focus'], ['stage', PanelLeft, lang === 'ar' ? 'تركيز مساحة العمل' : 'Workspace focus']] as const).map(([m, Icon, label]) => (
          <button key={m} className="icon-btn" data-active={layout === m} aria-pressed={layout === m} aria-label={label} title={label} onClick={() => onLayout(m)}>
            <Icon size={15} />
          </button>
        ))}
      </div>
      <span className="flex-1" />
      <AccountChip />
      <WindowControls />
    </header>
  )
}
