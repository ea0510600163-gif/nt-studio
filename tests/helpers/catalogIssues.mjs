const SUPPORTED_STYLES = ['openai', 'anthropic', 'responses']
const MIN_OUTPUT = 4_000

export function catalogIssues(catalog) {
  const out = []
  if (!catalog.name.trim()) out.push('اسم الكتالوج فارغ')
  if (!/^https?:\/\//.test(catalog.baseUrl)) out.push(`baseUrl غير صالح: ${catalog.baseUrl}`)
  if (!SUPPORTED_STYLES.includes(catalog.apiStyle)) out.push(`apiStyle المزوّد غير مدعوم: ${String(catalog.apiStyle)}`)
  const counts = new Map()
  for (const model of catalog.models) {
    counts.set(model.id, (counts.get(model.id) ?? 0) + 1)
    const style = model.apiStyle ?? catalog.apiStyle
    if (model.tools && !SUPPORTED_STYLES.includes(style)) out.push(`${model.id}: أدوات مدعومة لكن نمط نداء غير مدعوم (${String(model.apiStyle)})`)
    if (!model.id) out.push('معرّف نموذج فارغ')
    if (typeof model.tools !== 'boolean') out.push(`${model.id}: tools ليست منطقية (${String(model.tools)})`)
    if (typeof model.vision !== 'boolean') out.push(`${model.id}: vision ليست منطقية (${String(model.vision)})`)
    if (!(model.contextWindow > 0)) out.push(`${model.id}: نافذة سياق غير صالحة (${String(model.contextWindow)})`)
    if (!((model.maxOutput ?? 0) >= MIN_OUTPUT)) out.push(`${model.id}: سقف إخراج غير واقعي (${String(model.maxOutput)})`)
    if (model.cost) {
      for (const [k, v] of [['input', model.cost.input], ['output', model.cost.output]])
        if (!(typeof v === 'number' && Number.isFinite(v) && v >= 0)) out.push(`${model.id}: سعر ${k} غير صالح (${String(v)})`)
      if (model.cost.cacheRead !== undefined && !(model.cost.cacheRead >= 0)) out.push(`${model.id}: سعر قراءة الكاش غير صالح (${String(model.cost.cacheRead)})`)
      if (model.cost.cacheWrite !== undefined && !(model.cost.cacheWrite >= 0)) out.push(`${model.id}: سعر كتابة الكاش غير صالح (${String(model.cost.cacheWrite)})`)
    }
  }
  for (const [id, n] of counts) if (n > 1) out.push(`معرّف مكرّر عبر قوائم الأنماط: ${id} (${n} مرات)`)
  return out
}
