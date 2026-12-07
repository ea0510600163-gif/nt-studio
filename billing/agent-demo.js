const log = document.getElementById('agent-log')
const bar = document.getElementById('agent-progress-bar')
const status = document.getElementById('agent-status')
const counter = document.getElementById('agent-counter')
const stage = document.getElementById('agent-stage')
const win = document.getElementById('agent-window')

const reduced = matchMedia('(prefers-reduced-motion: reduce)')

const STEPS = {
  ar: [
    { kind: 'think', glyph: '◇', text: 'أقرأ الطلب وأفحص بنية المشروع', meta: 'thinking' },
    { kind: 'file', glyph: '▤', text: 'src/renderer/app.tsx', meta: 'read' },
    { kind: 'cmd', glyph: '$', text: 'npm test', meta: 'run', typed: true },
    { kind: 'ok', glyph: '✓', text: '118 اختبارًا نجحت', meta: 'done' },
    { kind: 'cmd', glyph: '$', text: 'npm run build', meta: 'run', typed: true },
    { kind: 'ok', glyph: '✓', text: 'البناء اكتمل في 12.4s', meta: 'done' },
    { kind: 'file', glyph: '✎', text: 'billing/styles.css', meta: 'edit' },
    { kind: 'ok', glyph: '✓', text: 'حُفظ الملف وفُتحت المعاينة', meta: 'preview' }
  ],
  en: [
    { kind: 'think', glyph: '◇', text: 'Reading the request and scanning the project', meta: 'thinking' },
    { kind: 'file', glyph: '▤', text: 'src/renderer/app.tsx', meta: 'read' },
    { kind: 'cmd', glyph: '$', text: 'npm test', meta: 'run', typed: true },
    { kind: 'ok', glyph: '✓', text: '118 tests passed', meta: 'done' },
    { kind: 'cmd', glyph: '$', text: 'npm run build', meta: 'run', typed: true },
    { kind: 'ok', glyph: '✓', text: 'Build finished in 12.4s', meta: 'done' },
    { kind: 'file', glyph: '✎', text: 'billing/styles.css', meta: 'edit' },
    { kind: 'ok', glyph: '✓', text: 'File saved, preview opened', meta: 'preview' }
  ]
}

const LABELS = {
  ar: { ready: 'جاهز', working: 'يعمل الآن…', done: 'اكتملت المهمة', live: 'live' },
  en: { ready: 'Ready', working: 'Working…', done: 'Task complete', live: 'live' }
}

let run = 0
let timer = null

function lang() {
  return document.documentElement.lang === 'en' ? 'en' : 'ar'
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function row(step) {
  const li = document.createElement('li')
  li.dataset.kind = step.kind
  const glyph = document.createElement('span')
  glyph.className = 'glyph'
  glyph.textContent = step.glyph
  const text = document.createElement('span')
  text.className = 'text'
  text.textContent = step.text
  const meta = document.createElement('span')
  meta.className = 'meta'
  meta.textContent = step.meta
  li.append(glyph, text, meta)
  log.append(li)
  return { li, text }
}

async function typeText(el, value, token) {
  el.textContent = ''
  const caret = document.createElement('span')
  caret.className = 'caret'
  el.append(caret)
  for (const ch of value) {
    if (token !== run) return
    caret.before(document.createTextNode(ch))
    await sleep(reduced.matches ? 0 : 26)
  }
  caret.remove()
}

async function play() {
  const token = ++run
  const l = lang()
  const steps = STEPS[l]
  log.replaceChildren()
  bar.style.inlineSize = '0%'
  status.textContent = LABELS[l].working
  counter.textContent = `0/${steps.length}`
  await sleep(reduced.matches ? 0 : 500)

  for (let i = 0; i < steps.length; i++) {
    if (token !== run) return
    const step = steps[i]
    const { li, text } = row(step)
    li.classList.add('active')
    if (step.typed) await typeText(text, step.text, token)
    else await sleep(reduced.matches ? 0 : 520)
    if (token !== run) return
    li.classList.remove('active')
    bar.style.inlineSize = `${Math.round(((i + 1) / steps.length) * 100)}%`
    counter.textContent = `${i + 1}/${steps.length}`
    await sleep(reduced.matches ? 0 : 260)
  }

  if (token !== run) return
  status.textContent = LABELS[l].done
  await sleep(reduced.matches ? 1200 : 3400)
  if (token === run) void play()
}

if (log) {
  void play()
  new MutationObserver(() => {
    const l = lang()
    status.textContent = LABELS[l].ready
    void play()
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] })
}

if (stage && win && matchMedia('(pointer: fine)').matches && !reduced.matches) {
  stage.addEventListener('pointermove', (e) => {
    const r = stage.getBoundingClientRect()
    const px = (e.clientX - r.left) / r.width - 0.5
    const py = (e.clientY - r.top) / r.height - 0.5
    win.style.setProperty('--rx', `${(-py * 7).toFixed(2)}deg`)
    win.style.setProperty('--ry', `${(px * 9).toFixed(2)}deg`)
  })
  stage.addEventListener('pointerleave', () => {
    win.style.setProperty('--rx', '0deg')
    win.style.setProperty('--ry', '0deg')
  })
}
