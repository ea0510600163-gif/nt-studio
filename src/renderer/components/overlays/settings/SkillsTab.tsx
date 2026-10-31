import { Check, Eye, FilePen, Plus, Sparkles, Trash2, WandSparkles, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { SkillInfo } from '@shared/types'
import { useStore } from '@/lib/store'
import { Md } from '@/lib/md'
import { skillDesc, skillLabel } from '@/lib/skillDisplay'
import { skillInitial, skillTone } from '@/lib/skillTone'
import { useLang } from '@/lib/i18n'
import { confirmAction } from '@/components/ConfirmDialog'
import { errText, SectionCard } from '@/components/settingsShared'

type SkillDraft = { id: string; label: string; labelAr: string; description: string; descriptionAr: string; content: string }

export default function SkillsTab() {
  const skills = useStore((s) => s.skills)
  const refreshSkills = useStore((s) => s.refreshSkills)
  const saveSkill = useStore((s) => s.saveSkill)
  const removeSkill = useStore((s) => s.removeSkill)
  const setActiveSkill = useStore((s) => s.setActiveSkill)
  const setOverlay = useStore((s) => s.setOverlay)
  const notify = useStore((s) => s.notify)
  const { lang } = useLang()

  const [editingSkill, setEditingSkill] = useState<SkillDraft | null>(null)
  const [expanded, setExpanded] = useState<string | null>(null)

  useEffect(() => { void refreshSkills().catch(() => {}) }, [refreshSkills])

  const handleSaveSkillForm = async () => {
    if (!editingSkill) return
    if (!editingSkill.label.trim() || !editingSkill.content.trim()) {
      notify(lang === 'ar' ? 'أدخل اسم المهارة ومحتواها أولاً' : 'Enter the skill name and content first', 'warn')
      return
    }
    try {
      const saved = await saveSkill({
        id: editingSkill.id || editingSkill.label,
        label: editingSkill.label,
        labelAr: editingSkill.labelAr,
        description: editingSkill.description,
        descriptionAr: editingSkill.descriptionAr,
        content: editingSkill.content
      })
      setEditingSkill(null)
      notify(lang === 'ar' ? `حُفظت المهارة: ${skillLabel(saved, lang)}` : `Skill saved: ${skillLabel(saved, lang)}`, 'info')
    } catch (e) {
      notify(lang === 'ar' ? `تعذّر حفظ المهارة: ${errText(e)}` : `Could not save skill: ${errText(e)}`, 'error')
    }
  }

  const handleDeleteSkill = (s: SkillInfo) => {
    void (async () => {
      const ok = await confirmAction({
        title: lang === 'ar' ? 'حذف المهارة' : 'Delete skill',
        message: lang === 'ar' ? `سيتم حذف المهارة «${skillLabel(s, lang)}» (${s.id}). هل أنت متأكد؟` : `Skill "${skillLabel(s, lang)}" (${s.id}) will be deleted. Are you sure?`,
        confirmLabel: lang === 'ar' ? 'حذف' : 'Delete',
        tone: 'coral'
      })
      if (!ok) return
      try {
        await removeSkill(s.id)
        notify(lang === 'ar' ? 'حُذفت المهارة' : 'Skill deleted', 'info')
      } catch (e) {
        notify(lang === 'ar' ? `تعذّر حذف المهارة: ${errText(e)}` : `Could not delete skill: ${errText(e)}`, 'error')
      }
    })()
  }

  const creatorSkill = skills.find((s) => s.id === 'skill-creator')

  return (
    <div className="set-stack">
      {editingSkill && (
        <SectionCard
          className="set-editor"
          icon={WandSparkles}
          title={editingSkill.id ? (lang === 'ar' ? `تعديل المهارة: ${editingSkill.id}` : `Edit skill: ${editingSkill.id}`) : (lang === 'ar' ? 'إنشاء مهارة جديدة' : 'Create new skill')}
          desc={lang === 'ar' ? 'المحتوى بالإنجليزية، والعنوان والوصف بالعربية للعرض فقط في الواجهة العربية.' : 'Content stays English; the Arabic title and summary are display metadata for the Arabic UI.'}
          action={<button type="button" className="icon-btn" aria-label={lang === 'ar' ? 'إغلاق المحرر' : 'Close editor'} onClick={() => setEditingSkill(null)}><X size={15} /></button>}
        >
          <div className="set-grid set-grid-2">
            <div>
              <label className="set-label" htmlFor="skill-label">{lang === 'ar' ? 'العنوان بالإنجليزية' : 'English title'}</label>
              <input
                id="skill-label"
                className="field"
                value={editingSkill.label}
                onChange={(e) => setEditingSkill({ ...editingSkill, label: e.target.value })}
                placeholder={lang === 'ar' ? 'مثال: futuristic UI architect' : 'Example: futuristic UI architect'}
              />
            </div>
            <div>
              <label className="set-label" htmlFor="skill-id">{lang === 'ar' ? 'المعرّف (اختياري)' : 'Identifier (optional)'}</label>
              <input
                id="skill-id"
                dir="ltr"
                className="field mono"
                value={editingSkill.id}
                onChange={(e) => setEditingSkill({ ...editingSkill, id: e.target.value })}
                placeholder="futuristic-ui-architect"
              />
            </div>
            <div>
              <label className="set-label" htmlFor="skill-label-ar">{lang === 'ar' ? 'العنوان بالعربية (اختياري)' : 'Arabic title (optional)'}</label>
              <input
                id="skill-label-ar"
                dir="rtl"
                className="field"
                value={editingSkill.labelAr}
                onChange={(e) => setEditingSkill({ ...editingSkill, labelAr: e.target.value })}
                placeholder={lang === 'ar' ? 'يظهر في الواجهة العربية' : 'Shown in the Arabic UI'}
              />
            </div>
            <div>
              <label className="set-label" htmlFor="skill-desc-ar">{lang === 'ar' ? 'الوصف بالعربية (اختياري)' : 'Arabic summary (optional)'}</label>
              <input
                id="skill-desc-ar"
                dir="rtl"
                className="field"
                value={editingSkill.descriptionAr}
                onChange={(e) => setEditingSkill({ ...editingSkill, descriptionAr: e.target.value })}
                placeholder={lang === 'ar' ? 'سطر واحد يظهر في الواجهة العربية' : 'One line shown in the Arabic UI'}
              />
            </div>
          </div>
          <div>
            <label className="set-label" htmlFor="skill-desc">{lang === 'ar' ? 'الوصف بالإنجليزية' : 'English summary'}</label>
            <input
              id="skill-desc"
              className="field"
              value={editingSkill.description}
              onChange={(e) => setEditingSkill({ ...editingSkill, description: e.target.value })}
              placeholder={lang === 'ar' ? 'سطر واحد: ماذا تفعل ومتى تُستخدم…' : 'One line: what it does and when to use it…'}
            />
          </div>
          <div>
            <label className="set-label" htmlFor="skill-content">{lang === 'ar' ? 'محتوى المهارة (Markdown بالإنجليزية — نقاط مختصرة)' : 'Skill content (English Markdown — concise bullets)'}</label>
            <textarea
              id="skill-content"
              dir="auto"
              className="field mono t-xs set-textarea"
              value={editingSkill.content}
              onChange={(e) => setEditingSkill({ ...editingSkill, content: e.target.value })}
              placeholder={lang === 'ar' ? 'English only, concise bullets: Purpose, Scope, Stack, Steps, Quality gates…' : 'English only, concise bullets: Purpose, Scope, Stack, Steps, Quality gates…'}
            />
          </div>
          <div className="set-actions set-actions-end">
            <button type="button" className="btn btn-ghost" onClick={() => setEditingSkill(null)}>{lang === 'ar' ? 'إلغاء' : 'Cancel'}</button>
            <button type="button" className="btn btn-brass" onClick={() => void handleSaveSkillForm()}>
              <Check size={14} /> {lang === 'ar' ? 'حفظ المهارة' : 'Save skill'}
            </button>
          </div>
        </SectionCard>
      )}

      <SectionCard
        icon={Sparkles}
        title={lang === 'ar' ? 'مكتبة المهارات الذكية' : 'Smart skills library'}
        desc={lang === 'ar' ? 'المهارات تمنح النموذج خبرة متخصصة فورية. يمكنك اختيار أي مهارة مباشرة من زر (+) في صندوق الكتابة، أو إنشاء مهارات جديدة هنا.' : 'Skills give the model instant specialized expertise. Pick any skill directly from the (+) button in the composer, or create new skills here.'}
        action={
          <>
            {creatorSkill && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setActiveSkill(creatorSkill)
                  setOverlay(null)
                  notify(lang === 'ar' ? 'فُعّلت مهارة «Skill Creator» في صندوق الكتابة — صف المهارة التي تريدها (بالإنجليزية)!' : 'The "Skill Creator" skill is now active in the composer — describe the skill you want (in English)!', 'info')
                }}
              >
                <WandSparkles size={14} className="text-brass-hi" /> {lang === 'ar' ? 'صنع مهارة بالوكيل' : 'Create skill with agent'}
              </button>
            )}
            <button
              type="button"
              className="btn btn-brass"
              onClick={() => setEditingSkill({ id: '', label: '', labelAr: '', description: '', descriptionAr: '', content: '' })}
            >
              <Plus size={15} /> {lang === 'ar' ? 'إضافة مهارة يدوياً' : 'Add skill manually'}
            </button>
          </>
        }
      >
        <div className="set-list">
          {skills.map((s) => {
            const isCreator = s.id === 'skill-creator'
            const open = expanded === s.id
            return (
              <div key={s.id} className="set-row set-skill" data-active={isCreator || undefined}>
                <div className="set-skill-head">
                  <span className="skill-avatar" data-tone={skillTone(s.id)}>{skillInitial(s.label, s.id)}</span>
                  <div className="set-row-main">
                    <div className="set-row-title">
                      <strong>{skillLabel(s, lang)}</strong>
                      <span className="mono set-row-id">{s.id}</span>
                      {isCreator && <span className="badge" data-tone="jade">{lang === 'ar' ? 'افتراضية' : 'Default'}</span>}
                    </div>
                    <p className="set-row-desc">{skillDesc(s, lang)}</p>
                  </div>
                  <div className="set-row-actions">
                    <button
                      type="button"
                      className="icon-btn"
                      data-active={open || undefined}
                      aria-expanded={open}
                      aria-controls={`skill-content-${s.id}`}
                      title={lang === 'ar' ? (open ? 'إخفاء المحتوى' : 'عرض المحتوى كاملاً') : (open ? 'Hide full content' : 'View full content')}
                      onClick={() => setExpanded(open ? null : s.id)}
                    >
                      <Eye size={15} />
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        setActiveSkill(s)
                        setOverlay(null)
                        notify(lang === 'ar' ? `فُعّلت مهارة «${skillLabel(s, lang)}» في صندوق الكتابة` : `Skill "${skillLabel(s, lang)}" activated in the composer`, 'info')
                      }}
                    >
                      {lang === 'ar' ? 'تفعيل في الشات' : 'Activate in chat'}
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      title={lang === 'ar' ? 'تعديل المهارة' : 'Edit skill'}
                      onClick={() => setEditingSkill({ id: s.id, label: s.label, labelAr: s.labelAr ?? '', description: s.description, descriptionAr: s.descriptionAr ?? '', content: s.content })}
                    >
                      <FilePen size={15} />
                    </button>
                    {!isCreator && (
                      <button
                        type="button"
                        className="icon-btn"
                        title={lang === 'ar' ? 'حذف المهارة' : 'Delete skill'}
                        onClick={() => handleDeleteSkill(s)}
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </div>
                {open && (
                  <div id={`skill-content-${s.id}`} className="skill-content">
                    <Md text={s.content} rtl={lang === 'ar'} />
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </SectionCard>
    </div>
  )
}
