import { AlertTriangle, Check, ChevronLeft, FilePlus2, FileText, FolderOpen, FolderPlus, ImagePlus, LoaderCircle, Plug, Plus, RotateCcw, Search, SendHorizontal, Settings2, Sparkles, Square, TerminalSquare, Upload, WandSparkles, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { IntegrationId, Lang, Phase, PickedFile, PickedFolder, SkillInfo } from '@shared/types'
import { PLATFORMS, isConnectorEnabled } from '@shared/integrations'
import { ALLOWED_IMAGE_TYPES, MAX_IMAGE_BYTES, validateImages } from '@shared/images'
import PlanCard from '@/components/PlanCard'
import ProjectPicker from '@/components/ProjectPicker'
import { useStore } from '@/lib/store'
import { formatSkillBlock } from '@/lib/skillBlock'
import { skillLabel, skillDesc } from '@/lib/skillDisplay'
import { skillInitial, skillTone } from '@/lib/skillTone'
import { PlatformIcon, platformAccent } from '@/lib/platforms'
import { L, useLang } from '@/lib/i18n'

const phaseOf = (lang: Lang, phase: Phase): string => {
  switch (phase) {
    case 'thinking': return L(lang, 'يفكّر', 'Thinking')
    case 'acting': return L(lang, 'ينفّذ', 'Executing')
    case 'testing': return L(lang, 'يفحص النتيجة', 'Verifying result')
    case 'compacting': return L(lang, 'يلخّص السياق', 'Summarizing context')
    case 'waiting': return L(lang, 'بانتظارك', 'Waiting for you')
    case 'retrying': return L(lang, 'يعيد المحاولة', 'Retrying')
    case 'stopping': return L(lang, 'جارٍ الإيقاف…', 'Stopping…')
    default: return L(lang, 'جاهز', 'Ready')
  }
}

const compactNum = (n: number): string =>
  n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}K` : String(n)

const compactUsd = (v: number): string =>
  v < 0.01 ? `$${v.toFixed(4)}` : v < 1 ? `$${v.toFixed(3)}` : `$${v.toFixed(2)}`

const draftKey = (sessionId: string | null): string => `nt.draft.${sessionId}`

const loadDraft = (sessionId: string | null): string =>
  sessionId ? localStorage.getItem(draftKey(sessionId)) ?? '' : ''

const saveDraft = (sessionId: string | null, text: string): void => {
  if (!sessionId) return
  if (text) localStorage.setItem(draftKey(sessionId), text)
  else localStorage.removeItem(draftKey(sessionId))
}

const isAllowedImage = (mediaType: string): boolean =>
  (ALLOWED_IMAGE_TYPES as readonly string[]).includes(mediaType)

const MAX_IMAGE_MB = MAX_IMAGE_BYTES / (1024 * 1024)

interface PendingImage {
  mediaType: string
  data: string
  url: string
}

interface SlashCommand {
  id: string
  label: string
  hint: string
  run: () => void
}

export default function Composer({ sessionId }: { sessionId: string | null }) {
  const { lang } = useLang()
  const running = useStore((s) => s.running)
  const anyRunning = useStore((s) => s.running || s.sessions.some((x) => x.running))
  const phase = useStore((s) => s.phase)
  const phaseLabel = useStore((s) => s.phaseLabel)
  const needsResume = useStore((s) => s.needsResume)
  const send = useStore((s) => s.send)
  const stop = useStore((s) => s.stop)
  const resume = useStore((s) => s.resume)
  const notify = useStore((s) => s.notify)
  const noModel = useStore((s) => !s.providers.length || !s.settings?.defaultModel)
  const mode = useStore((s) => s.mode)
  const hasMessages = useStore((s) => s.items.length > 0)
  const providers = useStore((s) => s.providers)
  const defaultModel = useStore((s) => s.settings?.defaultModel ?? null)
  const skills = useStore((s) => s.skills)
  const usage = useStore((s) => s.usage)
  const activeSkill = useStore((s) => s.activeSkill)
  const setActiveSkill = useStore((s) => s.setActiveSkill)
  const importSkills = useStore((s) => s.importSkills)
  const openSettingsTab = useStore((s) => s.openSettingsTab)
  const integrations = useStore((s) => s.integrations)
  const sessionConnectors = useStore((s) => s.sessionConnectors)
  const setSessionConnectors = useStore((s) => s.setSessionConnectors)
  const connected = integrations.filter((x) => x.status === 'connected')
  const enabledCount = connected.filter((c) => isConnectorEnabled(sessionConnectors, c.id)).length
  const usagePct = usage && usage.window > 0 ? Math.min(100, (usage.tokens / usage.window) * 100) : 0

  const [text, setText] = useState('')
  const [images, setImages] = useState<PendingImage[]>([])
  const [pickedFiles, setPickedFiles] = useState<PickedFile[]>([])
  const [pickedFolder, setPickedFolder] = useState<PickedFolder | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [menuView, setMenuView] = useState<'main' | 'skills' | 'connectors'>('main')
  const [skillQuery, setSkillQuery] = useState('')
  const [importing, setImporting] = useState(false)
  const [reading, setReading] = useState(0)
  const [slash, setSlash] = useState<string | null>(null)
  const [slashActive, setSlashActive] = useState(0)
  const [usageOpen, setUsageOpen] = useState(false)

  const readingRef = useRef(0)
  const submitting = useRef(false)
  const sessionRef = useRef(sessionId)
  sessionRef.current = sessionId
  const fileRef = useRef<HTMLInputElement>(null)
  const ta = useRef<HTMLTextAreaElement>(null)
  const menuWrap = useRef<HTMLDivElement>(null)
  const usageWrap = useRef<HTMLDivElement>(null)

  const vision = useMemo(() => {
    if (!defaultModel) return true
    const m = providers.find((p) => p.id === defaultModel.providerId)?.models.find((x) => x.id === defaultModel.modelId)
    return m ? m.vision : true
  }, [providers, defaultModel])

  const slashCommands = useMemo<SlashCommand[]>(() => {
    const all: SlashCommand[] = [
      { id: 'skills', label: L(lang, 'إدارة المهارات', 'Manage skills'), hint: L(lang, 'مكتبة المهارات وإنشاء مهارة جديدة', 'Skill library and creating a new skill'), run: () => openSettingsTab('skills') },
      { id: 'prompt', label: L(lang, 'تخصيص برومنت الوكلاء', 'Customize agent prompts'), hint: L(lang, 'برومنت الوكيل الباني والمتحكّم بالكمبيوتر', 'Builder and computer-control agent prompts'), run: () => openSettingsTab('prompts') },
      { id: 'settings', label: L(lang, 'الإعدادات', 'Settings'), hint: L(lang, 'المزوّدون والنماذج والحدود', 'Providers, models, and limits'), run: () => openSettingsTab('providers') },
      { id: 'projects', label: L(lang, 'المشاريع', 'Projects'), hint: L(lang, 'فتح درج المشاريع', 'Open the projects drawer'), run: () => useStore.getState().setOverlay('projects') },
      { id: 'new', label: L(lang, 'محادثة جديدة', 'New chat'), hint: L(lang, 'بدء شات فارغ', 'Start an empty chat'), run: () => void useStore.getState().newSession() },
      { id: 'preview', label: L(lang, 'المعاينة', 'Preview'), hint: L(lang, 'فتح لوحة المعاينة الحيّة', 'Open the live preview panel'), run: () => useStore.getState().focusTab('preview') },
      { id: 'code', label: L(lang, 'الكود', 'Code'), hint: L(lang, 'فتح شجرة الملفات', 'Open the file tree'), run: () => useStore.getState().focusTab('code') },
      { id: 'terminal', label: L(lang, 'الطرفية', 'Terminal'), hint: L(lang, 'فتح طرفية العمليات', 'Open the process terminal'), run: () => useStore.getState().focusTab('terminal') },
      { id: 'log', label: L(lang, 'سجل الوكيل', 'Agent log'), hint: L(lang, 'فتح سجل الأدوات والتنبيهات', 'Open the tools and alerts log'), run: () => useStore.getState().focusTab('log') }
    ]
    const q = (slash ?? '').trim().toLowerCase()
    if (!q) return all
    return all.filter((c) => c.id.startsWith(q) || c.label.toLowerCase().includes(q))
  }, [slash, openSettingsTab, lang])

  const slashSkills = useMemo(() => {
    const q = (slash ?? '').trim().toLowerCase()
    if (!q) return skills
    return skills.filter((s) => s.id.toLowerCase().includes(q) || s.label.toLowerCase().includes(q))
  }, [slash, skills])

  const slashOpen = slash !== null
  const slashIndex = Math.max(0, Math.min(slashActive, slashCommands.length + slashSkills.length - 1))

  const skillFiltered = useMemo(() => {
    const q = skillQuery.trim().toLowerCase()
    if (!q) return skills
    return skills.filter((s) => s.label.toLowerCase().includes(q) || s.id.toLowerCase().includes(q) || s.description.toLowerCase().includes(q) || (s.labelAr ?? '').toLowerCase().includes(q) || (s.descriptionAr ?? '').toLowerCase().includes(q))
  }, [skillQuery, skills])

  const closeMenu = () => {
    setMenuOpen(false)
    setMenuView('main')
    setSkillQuery('')
  }

  const toggleConnector = (id: IntegrationId) => {
    const base = (sessionConnectors ?? connected.map((c) => c.id)).filter((x) => connected.some((c) => c.id === x))
    const next = base.includes(id) ? base.filter((x) => x !== id) : [...base, id]
    void setSessionConnectors(next).catch((e) =>
      notify(L(lang, `تعذّر حفظ اختيار الموصلات: ${(e as Error).message}`, `Could not save the connector selection: ${(e as Error).message}`), 'error')
    )
  }

  const updateText = (value: string) => {
    setText(value)
    saveDraft(sessionRef.current, value)
  }

  const applySlashCommand = (c: SlashCommand) => {
    updateText('')
    setSlash(null)
    c.run()
    ta.current?.focus()
  }

  const applySlashSkill = (s: SkillInfo) => {
    setActiveSkill(s)
    updateText('')
    setSlash(null)
    notify(L(lang, `فُعّلت مهارة «${skillLabel(s, lang)}»`, `Skill “${skillLabel(s, lang)}” activated`), 'info')
    ta.current?.focus()
  }

  useEffect(() => {
    setText(loadDraft(sessionId))
    setImages([])
    setPickedFiles([])
    setPickedFolder(null)
    setMenuOpen(false)
    setSlash(null)
  }, [sessionId])

  useEffect(() => {
    if (!menuOpen) return
    const onDown = (e: MouseEvent) => {
      if (!menuWrap.current?.contains(e.target as Node)) closeMenu()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeMenu()
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  useEffect(() => {
    if (!usageOpen) return
    const onDown = (e: MouseEvent) => {
      if (!usageWrap.current?.contains(e.target as Node)) setUsageOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setUsageOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [usageOpen])

  useLayoutEffect(() => {
    const el = ta.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, 200) + 'px'
  }, [text])

  const pickImageFiles = async (files: File[]) => {
    const pickedSession = sessionRef.current
    readingRef.current += 1
    setReading(readingRef.current)
    const next: PendingImage[] = []
    try {
      for (const f of files) {
        if (!isAllowedImage(f.type)) {
          notify(L(lang, `«${f.name}» ليس نوع صورة مدعوماً (PNG وJPEG وWebP وGIF)`, `“${f.name}” is not a supported image type (PNG, JPEG, WebP, GIF)`), 'warn')
          continue
        }
        if (f.size > MAX_IMAGE_BYTES) {
          notify(L(lang, `«${f.name}» أكبر من ${MAX_IMAGE_MB}MB — لم تُرفق`, `“${f.name}” exceeds ${MAX_IMAGE_MB}MB — not attached`), 'warn')
          continue
        }
        const data = await new Promise<string>((res) => {
          const r = new FileReader()
          r.onload = () => res(String(r.result).split(',')[1] ?? '')
          r.onerror = () => res('')
          r.readAsDataURL(f)
        })
        if (data) next.push({ mediaType: f.type, data, url: `data:${f.type};base64,${data}` })
      }
      if (next.length && pickedSession === sessionRef.current) setImages((cur) => [...cur, ...next].slice(0, 6))
    } finally {
      readingRef.current -= 1
      setReading(readingRef.current)
    }
  }

  const handlePickNativeFiles = async () => {
    closeMenu()
    try {
      const list = await window.nt.fs.pickFiles()
      if (!list.length) return
      const newImgs: PendingImage[] = []
      const newFiles: PickedFile[] = []
      for (const item of list) {
        if (item.image) {
          newImgs.push({
            mediaType: item.image.mediaType,
            data: item.image.data,
            url: `data:${item.image.mediaType};base64,${item.image.data}`
          })
        } else {
          newFiles.push(item)
        }
      }
      const checked = validateImages(newImgs)
      if (checked.error) notify(checked.error, 'warn')
      else if (newImgs.length) setImages((cur) => [...cur, ...newImgs].slice(0, 6))
      if (newFiles.length) {
        setPickedFiles((cur) => {
          const map = new Map(cur.map((f) => [f.path, f]))
          for (const f of newFiles) map.set(f.path, f)
          return [...map.values()].slice(0, 10)
        })
      }
      ta.current?.focus()
    } catch (e) {
      notify(L(lang, `تعذّر إرفاق الملف: ${(e as Error).message}`, `Could not attach file: ${(e as Error).message}`), 'error')
    }
  }

  const handlePickNativeFolder = async () => {
    closeMenu()
    try {
      const folder = await window.nt.fs.pickFolder()
      if (folder) {
        setPickedFolder(folder)
        ta.current?.focus()
      }
    } catch (e) {
      notify(L(lang, `تعذّر إرفاق المجلد: ${(e as Error).message}`, `Could not attach folder: ${(e as Error).message}`), 'error')
    }
  }

  const handleSelectSkill = (skill: SkillInfo) => {
    setActiveSkill(skill)
    closeMenu()
    ta.current?.focus()
  }

  const handleImportSkills = async () => {
    setImporting(true)
    try {
      const { imported, failed } = await importSkills()
      if (imported.length) {
        notify(L(lang, `أُضيفت ${imported.length} مهارة إلى مكتبتك`, `Added ${imported.length} skill${imported.length > 1 ? 's' : ''} to your library`), 'info')
        closeMenu()
      }
      if (failed.length) notify(L(lang, `تعذّر استيراد: ${failed.join('، ')}`, `Could not import: ${failed.join(', ')}`), 'error')
    } catch (e) {
      notify(L(lang, `تعذّر استيراد المهارة: ${(e as Error).message}`, `Could not import skill: ${(e as Error).message}`), 'error')
    } finally {
      setImporting(false)
    }
  }

  const hasAttachments = images.length > 0 || pickedFiles.length > 0 || !!pickedFolder || !!activeSkill
  const canSubmit = !noModel && !!sessionId && reading === 0 && (!!text.trim() || hasAttachments)

  const submit = async () => {
    if (submitting.current || !canSubmit) return
    submitting.current = true
    const parts: string[] = []
    if (activeSkill) {
      parts.push(formatSkillBlock(activeSkill.label, activeSkill.id, activeSkill.content, lang))
    }
    if (pickedFolder) {
      parts.push(
        lang === 'ar'
          ? `[المجلد المرفق: ${pickedFolder.path}]\nمحتويات المجلد: ${pickedFolder.entries.join(', ') || '(فارغ)'}`
          : `[Attached folder: ${pickedFolder.path}]\nFolder contents: ${pickedFolder.entries.join(', ') || '(empty)'}`
      )
    }
    for (const f of pickedFiles) {
      parts.push(
        f.preview
          ? lang === 'ar'
            ? `[الملف المرفق: ${f.path} (${f.size}B)]\n\`\`\`\n${f.preview}\n\`\`\``
            : `[Attached file: ${f.path} (${f.size}B)]\n\`\`\`\n${f.preview}\n\`\`\``
          : lang === 'ar'
            ? `[الملف المرفق: ${f.path} (${f.size}B)]`
            : `[Attached file: ${f.path} (${f.size}B)]`
      )
    }
    if (text.trim()) {
      parts.push(text.trim())
    } else if (activeSkill) {
      parts.push(
        activeSkill.id === 'skill-creator'
          ? 'Help me design and create a new professional skill (English only) and save it with skill_save.'
          : lang === 'ar'
            ? `نفّذ المطلوب وفق مهارة «${activeSkill.label}».`
            : `Carry out the task following the skill “${activeSkill.label}”.`
      )
    } else if (pickedFolder || pickedFiles.length) {
      parts.push(lang === 'ar' ? 'افحص المرفقات وابدأ العمل عليها.' : 'Inspect the attachments and start working on them.')
    }

    const finalMessage = parts.join('\n\n')
    const payload = images.map((im) => ({ mediaType: im.mediaType, data: im.data }))
    const target = sessionId
    try {
      const sent = await send(finalMessage, payload)
      if (!sent) return
      saveDraft(target, '')
      if (sessionRef.current !== target) return
      setImages([])
      setPickedFiles([])
      setPickedFolder(null)
      setActiveSkill(null)
      setText('')
    } finally {
      submitting.current = false
      ta.current?.focus()
    }
  }

  return (
    <div className="composer-shell">
      <PlanCard />
      <div
        className="composer-box"
        data-running={running}
      >
        {needsResume && !running && (
          <button onClick={() => void resume()} className="btn btn-brass mb-2 w-full justify-center">
            <RotateCcw size={15} /> {L(lang, 'استئناف العمل من آخر حالة محفوظة', 'Resume work from the last saved state')}
          </button>
        )}

        {images.length > 0 && !vision && (
          <div role="status" className="mb-2 flex items-start gap-1.5 r-2 border border-brass/45 bg-brass/10 px-[var(--sp-2)] py-[var(--sp-1)] t-xs text-brass-hi">
            <AlertTriangle size={13} className="mt-px shrink-0" />
            <span>{L(lang, 'النموذج الحالي لا يرى الصور؛ سيُختار نموذج رؤية تلقائياً إن وُجد، وإلا فقد تُتجاهل الصور.', 'The current model cannot see images; a vision model is selected automatically when available, otherwise images may be ignored.')}</span>
          </div>
        )}

        {(activeSkill || pickedFolder || pickedFiles.length > 0 || images.length > 0) && (
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            {activeSkill && (
              <span className="composer-chip" data-kind="skill">
                <Sparkles size={12} className="shrink-0" />
                <span className="truncate">{L(lang, 'مهارة: ', 'Skill: ')}{skillLabel(activeSkill, lang)}</span>
                <button
                  type="button"
                  aria-label={L(lang, 'إزالة المهارة', 'Remove skill')}
                  onClick={() => setActiveSkill(null)}
                  className="ms-0.5 grid size-4 place-items-center rounded-full hover:bg-black/20"
                >
                  <X size={10} strokeWidth={3} />
                </button>
              </span>
            )}
            {pickedFolder && (
              <span className="composer-chip">
                <FolderOpen size={12} className="shrink-0" />
                <span className="mono truncate" dir="ltr">{pickedFolder.name}</span>
                <button
                  type="button"
                  aria-label={L(lang, 'إزالة المجلد', 'Remove folder')}
                  onClick={() => setPickedFolder(null)}
                  className="ms-0.5 grid size-4 place-items-center rounded-full hover:bg-black/20"
                >
                  <X size={10} strokeWidth={3} />
                </button>
              </span>
            )}
            {pickedFiles.map((f) => (
              <span key={f.path} className="composer-chip" title={f.path}>
                <FileText size={12} className="shrink-0" />
                <span className="mono truncate" dir="ltr">{f.name}</span>
                <button
                  type="button"
                  aria-label={L(lang, 'إزالة الملف', 'Remove file')}
                  onClick={() => setPickedFiles((cur) => cur.filter((x) => x.path !== f.path))}
                  className="ms-0.5 grid size-4 place-items-center rounded-full hover:bg-black/20"
                >
                  <X size={10} strokeWidth={3} />
                </button>
              </span>
            ))}
            {images.map((im, i) => (
              <span key={i} className="relative">
                <img src={im.url} alt={L(lang, 'مرفق', 'Attachment')} className="h-14 r-2 border border-hair object-cover" />
                <button
                  type="button"
                  aria-label={L(lang, 'إزالة الصورة', 'Remove image')}
                  onClick={() => setImages((cur) => cur.filter((_, k) => k !== i))}
                  className="absolute -end-1.5 -top-1.5 grid size-5 place-items-center r-full border border-hair bg-raised text-mute transition hover:text-coral active:scale-90"
                >
                  <X size={11} strokeWidth={3} />
                </button>
              </span>
            ))}
          </div>
        )}

        {slashOpen && (
          <div className="slash-menu rise" role="listbox" aria-label={L(lang, 'أوامر ومهارات سريعة', 'Quick commands and skills')}>
            {slashCommands.length > 0 && (
              <>
                <p className="px-2 pb-1 pt-0.5 t-2xs text-faint">{L(lang, 'أوامر', 'Commands')}</p>
                {slashCommands.map((c, i) => (
                  <button
                    key={c.id}
                    type="button"
                    role="option"
                    aria-selected={i === slashIndex}
                    data-active={i === slashIndex}
                    className="slash-item"
                    onMouseEnter={() => setSlashActive(i)}
                    onClick={() => applySlashCommand(c)}
                  >
                    <span className="slash-icon"><TerminalSquare size={13} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-ink">{c.label}</span>
                      <span className="block truncate t-2xs text-mute">{c.hint}</span>
                    </span>
                    <span className="mono shrink-0 t-2xs text-faint">/{c.id}</span>
                  </button>
                ))}
              </>
            )}
            {slashSkills.length > 0 && (
              <>
                <p className="px-2 pb-1 pt-1.5 t-2xs text-faint">{L(lang, 'مهارات', 'Skills')}</p>
                {slashSkills.map((s, i) => {
                  const idx = slashCommands.length + i
                  const isCreator = s.id === 'skill-creator'
                  return (
                    <button
                      key={s.id}
                      type="button"
                      role="option"
                      aria-selected={idx === slashIndex}
                      data-active={idx === slashIndex}
                      className="slash-item"
                      onMouseEnter={() => setSlashActive(idx)}
                      onClick={() => applySlashSkill(s)}
                    >
                      <span className="slash-icon" style={isCreator ? { color: 'var(--color-brass-hi)' } : undefined}>
                        {isCreator ? <WandSparkles size={13} /> : <Sparkles size={12} />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold text-ink">{skillLabel(s, lang)}</span>
                        <span className="block truncate t-2xs text-mute">{skillDesc(s, lang)}</span>
                      </span>
                      {isCreator && <span className="badge !h-4 !px-1.5 !text-[9px]" data-tone="jade">{L(lang, 'افتراضية', 'Default')}</span>}
                    </button>
                  )
                })}
              </>
            )}
            {slashCommands.length === 0 && slashSkills.length === 0 && (
              <p className="px-2 py-3 text-center t-xs text-mute">{L(lang, 'لا نتيجة مطابقة', 'No matching results')}</p>
            )}
          </div>
        )}

        <textarea
          ref={ta}
          rows={1}
          dir="auto"
          value={text}
          aria-label={L(lang, 'اكتب طلبك للوكيل', 'Type your request to the agent')}
          disabled={noModel}
          onChange={(e) => {
            const v = e.target.value
            updateText(v)
            if (v.startsWith('/') && !v.slice(1).includes(' ')) {
              setSlash(v.slice(1))
              setSlashActive(0)
            } else setSlash(null)
          }}
          onPaste={(e) => {
            const file = Array.from(e.clipboardData?.items ?? []).find((i) => i.type.startsWith('image/'))?.getAsFile()
            if (file) {
              e.preventDefault()
              void pickImageFiles([file])
            }
          }}
          onKeyDown={(e) => {
            if (slashOpen) {
              const total = slashCommands.length + slashSkills.length
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                setSlashActive((a) => (total ? (a + 1) % total : 0))
                return
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault()
                setSlashActive((a) => (total ? (a - 1 + total) % total : 0))
                return
              }
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                const command = slashCommands[slashIndex]
                const skill = slashSkills[slashIndex - slashCommands.length]
                if (command) { e.preventDefault(); applySlashCommand(command); return }
                if (skill) { e.preventDefault(); applySlashSkill(skill); return }
              }
              if (e.key === 'Escape') { e.preventDefault(); setSlash(null); return }
            }
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              void submit()
            }
          }}
          placeholder={
            noModel
              ? L(lang, 'اختر نموذجاً من الأعلى أولاً', 'Pick a model above first')
              : activeSkill?.id === 'skill-creator'
                ? L(lang, 'صف المهارة الاحترافية التي تريد من الوكيل صناعتها وحفظها في التطبيق…', 'Describe the professional skill you want the agent to craft and save in the app…')
                : activeSkill
                  ? L(lang, `اكتب طلبك لتنفيذه بمهارة «${skillLabel(activeSkill, lang)}»…`, `Write your request to run with skill “${skillLabel(activeSkill, lang)}”…`)
                  : running
                    ? L(lang, 'اكتب توجيهاً يصل للوكيل في خطوته القادمة…', 'Write a steer message for the agent’s next step…')
                    : mode === 'agent'
                      ? L(lang, 'اطلب من الإيجنت فتح أي برنامج أو تنفيذ مهمة على جهازك…', 'Ask the agent to open any app or perform a task on your device…')
                      : L(lang, 'اكتب رسالتك هنا…', 'Type your message here…')
          }
          className={`block max-h-[200px] w-full resize-none bg-transparent pb-1 pt-0.5 outline-none placeholder:text-faint disabled:cursor-not-allowed disabled:bg-bg/40 disabled:opacity-45 ${text ? '' : lang === 'ar' ? 'text-right' : 'text-left'}`}
        />

        <div className="flex items-center gap-2 pt-1.5">
          <input
            ref={fileRef}
            type="file"
            accept={ALLOWED_IMAGE_TYPES.join(',')}
            multiple
            hidden
            onChange={(e) => {
              void pickImageFiles(Array.from(e.target.files ?? []))
              e.target.value = ''
            }}
          />

          <div ref={menuWrap}>
            <button
              type="button"
              className="composer-plus-btn disabled:cursor-not-allowed disabled:opacity-45"
              data-open={menuOpen}
              title={L(lang, 'إضافة صورة، ملف، مجلد، مهارة، أو موصلات', 'Add an image, file, folder, skill, or connectors')}
              aria-label={L(lang, 'قائمة الإضافات والمهارات والموصلات', 'Attachments, skills, and connectors menu')}
              aria-expanded={menuOpen}
              disabled={noModel}
              onClick={() => {
                if (menuOpen) {
                  closeMenu()
                  return
                }
                setMenuOpen(true)
                setMenuView('main')
                setSkillQuery('')
                void useStore.getState().refreshSkills().catch(() => {})
              }}
            >
              <Plus size={16} strokeWidth={2.4} />
            </button>

            {menuOpen && (
              <div className="composer-menu rise" data-view={menuView} role="menu" aria-label={L(lang, 'إضافات المحادثة', 'Conversation attachments')}>
                {menuView === 'main' ? (
                  <div className="space-y-0.5">
                    <button
                      type="button"
                      role="menuitem"
                      className="composer-menu-item"
                      title={L(lang, 'إرفاق صورة أو لقطة شاشة (Ctrl+V)', 'Attach an image or screenshot (Ctrl+V)')}
                      onClick={() => {
                        closeMenu()
                        fileRef.current?.click()
                      }}
                    >
                      <span className="composer-menu-icon"><ImagePlus size={12} /></span>
                      <span className="min-w-0 flex-1 truncate">{L(lang, 'إضافة صورة', 'Add image')}</span>
                      <kbd className="composer-menu-kbd" dir="ltr">Ctrl+V</kbd>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      className="composer-menu-item"
                      onClick={() => void handlePickNativeFiles()}
                    >
                      <span className="composer-menu-icon"><FilePlus2 size={12} /></span>
                      <span className="min-w-0 flex-1 truncate">{L(lang, 'إضافة ملف', 'Add file')}</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      className="composer-menu-item"
                      onClick={() => void handlePickNativeFolder()}
                    >
                      <span className="composer-menu-icon"><FolderPlus size={12} /></span>
                      <span className="min-w-0 flex-1 truncate">{L(lang, 'إضافة مجلد', 'Add folder')}</span>
                    </button>

                    <div className="composer-menu-sep" />

                    <button
                      type="button"
                      role="menuitem"
                      className="composer-menu-item"
                      onClick={() => setMenuView('skills')}
                    >
                      <span className="composer-menu-icon"><Sparkles size={12} /></span>
                      <span className="min-w-0 flex-1 truncate">{L(lang, 'المهارات', 'Skills')}</span>
                      <span className="badge !h-4 !px-1.5 !text-[9.5px]" data-tone="sky">{skills.length}</span>
                      <ChevronLeft size={13} className="shrink-0 text-faint" />
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      className="composer-menu-item"
                      disabled={!sessionId}
                      onClick={() => setMenuView('connectors')}
                    >
                      <span className="composer-menu-icon"><Plug size={12} /></span>
                      <span className="min-w-0 flex-1 truncate">{L(lang, 'الموصلات', 'Connectors')}</span>
                      <span className="badge !h-4 !px-1.5 !text-[9.5px]" data-tone="sky">{enabledCount}/{connected.length}</span>
                      <ChevronLeft size={13} className="shrink-0 text-faint" />
                    </button>
                  </div>
                ) : menuView === 'skills' ? (
                  <div className="space-y-1">
                    <div className="composer-menu-search">
                      <button
                        type="button"
                        onClick={() => { setMenuView('main'); setSkillQuery('') }}
                        className="composer-menu-back"
                        aria-label={L(lang, 'رجوع', 'Back')}
                        title={L(lang, 'رجوع', 'Back')}
                      >
                        <ChevronLeft size={13} className="rotate-180" />
                      </button>
                      <Search size={12} className="shrink-0" />
                      <input
                        value={skillQuery}
                        onChange={(e) => setSkillQuery(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') { e.preventDefault(); setMenuView('main'); setSkillQuery(''); return }
                          if (e.key === 'Enter' && skillFiltered[0]) { e.preventDefault(); handleSelectSkill(skillFiltered[0]) }
                        }}
                        placeholder={L(lang, 'ابحث عن مهارة', 'Search skills')}
                        aria-label={L(lang, 'ابحث عن مهارة', 'Search skills')}
                        autoFocus
                        spellCheck={false}
                      />
                    </div>

                    <div className="composer-menu-scroll">
                      {skillFiltered.map((s) => {
                        const selected = activeSkill?.id === s.id
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => handleSelectSkill(s)}
                            className="composer-menu-item"
                            title={skillDesc(s, lang) || skillLabel(s, lang)}
                          >
                            <span className="skill-avatar" data-tone={skillTone(s.id)}>{skillInitial(skillLabel(s, lang), s.id)}</span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-semibold text-ink">{skillLabel(s, lang)}</span>
                              <span className="block truncate t-2xs text-mute">{skillDesc(s, lang)}</span>
                            </span>
                            {selected && <Check size={13} strokeWidth={3} className="shrink-0 text-brass-hi" />}
                          </button>
                        )
                      })}
                      {skillFiltered.length === 0 && (
                        <p className="px-2 py-3 text-center t-xs text-mute">{L(lang, 'لا مهارة مطابقة', 'No matching skill')}</p>
                      )}
                    </div>

                    <div className="composer-menu-sep" />

                    <button type="button" className="composer-menu-item" onClick={() => void handleImportSkills()} disabled={importing}>
                      <span className="composer-menu-icon">
                        {importing ? <LoaderCircle size={12} className="spin" /> : <Upload size={12} />}
                      </span>
                      <span className="min-w-0 flex-1">{L(lang, 'إضافة مهارة من جهازك', 'Add skill from local')}</span>
                    </button>
                    <button
                      type="button"
                      className="composer-menu-item"
                      onClick={() => {
                        closeMenu()
                        openSettingsTab('skills')
                      }}
                    >
                      <span className="composer-menu-icon"><Settings2 size={12} /></span>
                      <span className="min-w-0 flex-1">{L(lang, 'إدارة المهارات', 'Manage skills')}</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <div className="composer-menu-search">
                      <button
                        type="button"
                        onClick={() => setMenuView('main')}
                        className="composer-menu-back"
                        aria-label={L(lang, 'رجوع', 'Back')}
                        title={L(lang, 'رجوع', 'Back')}
                      >
                        <ChevronLeft size={13} className="rotate-180" />
                      </button>
                      <Plug size={12} className="shrink-0" />
                      <span className="min-w-0 flex-1 truncate font-semibold text-ink">{L(lang, 'الموصلات', 'Connectors')}</span>
                      <span className="t-2xs num">{enabledCount}/{connected.length}</span>
                    </div>

                    <div className="composer-menu-scroll">
                      {connected.map((c) => {
                        const on = isConnectorEnabled(sessionConnectors, c.id)
                        return (
                          <button
                            key={c.id}
                            type="button"
                            role="switch"
                            aria-checked={on}
                            className="composer-menu-item int-pick-row"
                            onClick={() => toggleConnector(c.id)}
                          >
                            <span className="int-icon" style={{ color: platformAccent(c.id) }}>
                              <PlatformIcon id={c.id} size={13} />
                            </span>
                            <span className="min-w-0 flex-1 truncate font-semibold text-ink">{PLATFORMS[c.id].name[lang]}</span>
                            <span className="int-switch" data-on={on} aria-hidden><span /></span>
                          </button>
                        )
                      })}
                      {connected.length === 0 && (
                        <p className="int-pick-empty">{L(lang, 'لا يوجد موصل متصل بعد.', 'No connector is connected yet.')}</p>
                      )}
                    </div>

                    <div className="composer-menu-sep" />

                    <button
                      type="button"
                      className="composer-menu-item"
                      onClick={() => {
                        closeMenu()
                        useStore.getState().setOverlay('integrations')
                      }}
                    >
                      <span className="composer-menu-icon"><Settings2 size={12} /></span>
                      <span className="min-w-0 flex-1">{L(lang, 'إدارة الموصلات', 'Manage connectors')}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          <span className="flex min-w-0 items-center gap-2 t-xs text-mute">
            {phase === 'retrying'
              ? <span className="retry-dot" aria-hidden />
              : running ? <LoaderCircle size={13} className="spin shrink-0 text-brass" /> : <span className="size-1.5 shrink-0 r-full bg-jade" />}
            <span className={`truncate ${phase === 'retrying' ? 'retry-live' : ''}`}>{phaseLabel || phaseOf(lang, phase)}{
              phase === 'retrying' ? <span className="retry-ellipsis" aria-hidden><i>.</i><i>.</i><i>.</i></span> : null
            }</span>
          </span>
          <span className="flex-1" />
          {usage && usage.window > 0 && (
            <div ref={usageWrap} className="relative">
              <button
                type="button"
                className="composer-usage-btn"
                data-open={usageOpen}
                title={L(lang, 'استهلاك السياق والتكلفة', 'Context usage and cost')}
                aria-label={L(lang, 'استهلاك السياق والتكلفة', 'Context usage and cost')}
                aria-expanded={usageOpen}
                onClick={() => setUsageOpen((v) => !v)}
              >
                <svg viewBox="0 0 20 20" className="composer-usage-ring" aria-hidden>
                  <circle cx="10" cy="10" r="7.5" className="track" />
                  <circle cx="10" cy="10" r="7.5" className="fill" pathLength={100} strokeDasharray={`${usagePct} 100`} />
                </svg>
              </button>
              {usageOpen && (
                <div className="composer-usage-pop rise" role="dialog" aria-label={L(lang, 'تفاصيل الاستهلاك', 'Usage details')}>
                  <div className="composer-usage-row">
                    <span>{L(lang, 'السياق', 'Context')}</span>
                    <span className="num" dir="ltr">{compactNum(usage.tokens)} / {compactNum(usage.window)}</span>
                  </div>
                  <div className="composer-usage-row">
                    <span>{L(lang, 'المستخدم', 'Used')}</span>
                    <span className="num">{usagePct < 1 && usagePct > 0 ? usagePct.toFixed(1) : Math.round(usagePct)}%</span>
                  </div>
                  {usage.cost != null && usage.cost > 0 && (
                    <div className="composer-usage-row">
                      <span>{L(lang, 'التكلفة', 'Cost')}</span>
                      <span className="num" dir="ltr">{compactUsd(usage.cost)}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
          {anyRunning && (
            <button className="btn btn-danger h-[var(--sp-8)]! px-[var(--sp-3)]!" onClick={() => void stop()} title={L(lang, 'إيقاف فوري', 'Stop immediately')}>
              <Square size={12} fill="currentColor" /> {L(lang, 'إيقاف', 'Stop')}
            </button>
          )}
          <button className="btn btn-brass composer-send" disabled={!canSubmit} onClick={() => void submit()}>
            {running ? L(lang, 'توجيه', 'Steer') : L(lang, 'إرسال', 'Send')} <SendHorizontal size={14} className="-scale-x-100" />
          </button>
        </div>
      </div>
      {mode === 'studio' && !hasMessages && <div className="composer-dock"><ProjectPicker /></div>}
    </div>
  )
}
