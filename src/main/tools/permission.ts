import { existsSync } from 'fs'
import type { ApprovalRequest, IntegrationApproval, PermissionMode } from '@shared/types'
import { describeOperation } from '@shared/integrations'
import { getWindow, send } from '../bus'
import { integrationToolEntry } from '../integrations/toolIndex'
import { clip, resolvePath, uid } from '../util/index'
import { isSensitivePath } from '../util/sensitive'
import { isLocalUrl } from '../../shared/trusted'
import { normalizeWebTarget } from '../util/webUrl'

export const DENIED = 'رفض المستخدم تنفيذ هذا الإجراء'

interface RiskVerdict {
  risky: boolean
  reason: string
  destructive: boolean
  critical: boolean
  integration?: IntegrationApproval
}

const SAFE: RiskVerdict = { risky: false, reason: '', destructive: false, critical: false }

const PATH_KEYS: Record<string, string[]> = {
  read_file: ['path', 'paths'],
  write_file: ['path'],
  edit_file: ['path'],
  delete_path: ['path'],
  worktree_remove: ['path'],
  move_path: ['from', 'to'],
  verify_file: ['path'],
  grep: ['path'],
  list_dir: ['path'],
  make_dir: ['path'],
  glob: ['path', 'pattern'],
  browser_upload: ['paths'],
  preview_open: ['path', 'url']
}

const SYSTEM_PROCESS =
  /\b(system|csrss|wininit|winlogon|lsass|services|smss|svchost|dwm|explorer|msdtc|fontdrvhost|wudfhost|registry|searchhost|sihost|taskhostw|ctfmon|spoolsv|wmiprvse|audiodg)\b/i

interface CommandRule {
  re: RegExp
  reason: string
  critical?: boolean
}

const COMMAND_RULES: CommandRule[] = [
  { re: /\breg(?:istry)?\s+(?:delete|remove)\b|\bremove-itemproperty\b|\bclear-itemproperty\b/i, reason: 'حذف قيم أو مفاتيح من تسجيل النظام' },
  { re: /\breg(?:istry)?\s+(?:add|import|restore|save)\b|\bset-itemproperty\b.*\bhklm\b|\bnew-itemproperty\b.*\bhklm\b/i, reason: 'تعديل تسجيل النظام على مستوى الجهاز' },
  { re: /\bformat-volume\b|\bformat(?:\.com)?\s+[a-z]:/i, reason: 'تهيئة قرص أو وحدة تخزين' },
  { re: /\bdiskpart\b/i, reason: 'تعديل تقسيم الأقراص' },
  { re: /\bbcdedit\b/i, reason: 'تعديل إعدادات الإقلاع' },
  { re: /\bshutdown\b|\brestart-computer\b|\bstop-computer\b/i, reason: 'إيقاف الجهاز أو إعادة تشغيله' },
  { re: /\b(?:stop|set)-service\b|\b(?:enable|disable)-windowsoptionalfeature\b|\bset-executionpolicy\b|\b(?:sc(?:\.exe)?\s+config)\b/i, reason: 'تعديل خدمة أو سياسة أو ميزة من مزايا ويندوز' },
  { re: /\b(?:net\s+(?:user|localgroup)\b.*\/(?:add|delete)|new-localuser\b|remove-localuser\b|add-localgroupmember\b|remove-localgroupmember\b)/i, reason: 'تعديل حسابات المستخدمين أو مجموعاتهم' },
  { re: /\b(?:start-process\b[^\r\n]*\b-verb\s+runas\b|runas(?:\.exe)?\b)/i, reason: 'طلب تشغيل بصلاحيات مرتفعة' },
  { re: /\binvoke-expression\b|\biex\b|(?:^|[\s;|&(])(?:-|--)(?:enc|encodedcommand)\b|\bfrombase64string\b/i, reason: 'تنفيذ كود مُولَّد أو مشفّر أثناء التشغيل (Invoke-Expression / EncodedCommand / Base64) — يتجاوز الفحص النصي' },
  { re: /\badd-type\b[^\r\n]*-\s*typedefinition\b|\badd-type\b[^\r\n]*-\s*memberdefinition\b/i, reason: 'ترجمة وتحميل كود C# مضمّن داخل الأمر نفسه' },
  { re: /assembly\]?::load(?:from|file)?\b/i, reason: 'تحميل تجميع كود (Assembly) في الذاكرة وتنفيذه مباشرة' },
  { re: /\bset-mppreference\b[^\r\n]*disable/i, reason: 'تعطيل مكونات حماية ويندوز (Defender)' },
  { re: /\bschtasks\b[^\r\n]*\/create\b|\bregister-scheduledtask\b|\bnew-scheduledtask\b/i, reason: 'إنشاء مهمة مجدولة تُنفَّذ لاحقًا بصلاحيات النظام' },
  { re: /\bremove-item\b|\brm\b|\bdel\b|\berase\b|\brmdir\b|\brd\b|\bri\b|\bclear-content\b|\bclear-item\b|::delete\s*\(/i, reason: 'حذف ملفات أو مجلدات أو إفراغ محتواها' },
  { re: /\bgit\s+(?:reset\s+--hard|checkout\s+--\s|clean\b.*\s-\w*f|push\b.*\s--force)/i, reason: 'إلغاء تغييرات Git أو حذف ملفات غير متتبعة أو كتابة فوق الفرع البعيد' },
  { re: /\b(?:vssadmin|wbadmin)\b[^\r\n]*\bdelete\b|\bclear-recyclebin\b|\bunregister-scheduledtask\b|\bschtasks\b[^\r\n]*\/delete\b|\bremove-(?:mppreference|windowsimage)\b/i, reason: 'حذف نسخ احتياطي أو ظلّي أو مهمة مجدولة من النظام' },
  { re: /\bgit\s+push\b|\bnpm\s+publish\b|\bcurl(?:\.exe)?\b[^\r\n]*(?:\s-(?:T|F|d|D)\b|\s--(?:upload-file|form|data(?:-binary)?))|\binvoke-(?:webrequest|restmethod)\b[^\r\n]*(?:-method\s+(?:post|put|patch)|-infile\b|-body\b)|\b(?:scp|sftp|azcopy|start-bitstransfer|bitsadmin)\b/i, reason: 'رفع بيانات أو نشرها إلى خدمة خارجية' },
  { re: /\$env:\w*(?:key|secret|token|password|passwd|credential)\w*/i, reason: 'قراءة متغير بيئة قد يحوي مفتاحاً أو سراً' },
  { re: /\bnet\s+stop\b|\bset-netfirewallprofile\b[^\r\n]*-enabled\s+(?:\$false|false|0)\b|\bnetsh\b[^\r\n]*\bfirewall\b[^\r\n]*(?:\boff\b|state\s+off)/i, reason: 'إيقاف خدمة نظام أو تعطيل جدار حماية ويندوز' },
  { re: /\bset-content\b|\bout-file\b|\btee-object\b[^\r\n]*-filepath\b/i, reason: 'كتابة فوق ملف عبر أمر (قد تستبدل محتواه)', critical: false },
  { re: /\b(?:copy-item|move-item)\b[^\r\n]*\s-force\b/i, reason: 'نسخ أو نقل فوق ملف موجود بالقوة', critical: false },
  { re: /\bgit\s+restore\b/i, reason: 'استعادة ملفات Git فوق النسخة الحالية', critical: false }
]

const KILL_RE = /\bstop-process\b|\btaskkill\b|\bkill\b/i

function commandRisk(command: string): RiskVerdict {
  if (!command.trim()) return SAFE
  if (KILL_RE.test(command) && SYSTEM_PROCESS.test(command))
    return { risky: true, reason: 'إنهاء عملية نظام حرجة', destructive: true, critical: true }
  if (/set-itemproperty/i.test(command) && /\bhklm\b/i.test(command))
    return { risky: true, reason: 'تعديل تسجيل النظام على مستوى الجهاز (HKLM)', destructive: true, critical: true }
  for (const rule of COMMAND_RULES)
    if (rule.re.test(command)) return { risky: true, reason: rule.reason, destructive: true, critical: rule.critical ?? true }
  if (isSensitivePath(command))
    return { risky: true, reason: 'أمر يلمس ملفاً حساساً (مفاتيح أو أسرار أو كلمات سر)', destructive: false, critical: true }
  return SAFE
}

function pathStrings(args: Record<string, unknown>, keys: string[]): string[] {
  const out: string[] = []
  for (const k of keys) {
    const v = args[k]
    if (typeof v === 'string' && v.trim()) out.push(v)
    else if (Array.isArray(v)) for (const x of v) if (typeof x === 'string' && x.trim()) out.push(x)
  }
  return out
}

function sensitiveHit(args: Record<string, unknown>, tool: string): string | null {
  for (const p of pathStrings(args, PATH_KEYS[tool] ?? [])) if (isSensitivePath(p)) return p
  return null
}

function resolved(args: Record<string, unknown>, key: string, cwd?: string): string {
  const raw = String(args[key] ?? '').trim()
  if (!raw) return ''
  return cwd ? resolvePath(cwd, raw) : raw
}

function assess(toolName: string, args: unknown, cwd?: string): RiskVerdict {
  const a = (args ?? {}) as Record<string, unknown>
  const integration = integrationToolEntry(toolName)
  if (integration) {
    if (integration.readOnly) return SAFE
    return {
      risky: true,
      reason: '',
      destructive: integration.destructive,
      critical: integration.destructive,
      integration: {
        platform: integration.platform,
        tool: integration.tool,
        ...describeOperation(integration.platform, { name: integration.tool, title: integration.title, readOnly: integration.readOnly, destructive: integration.destructive }, args)
      }
    }
  }
  if (toolName === 'run_command') return commandRisk(String(a.command ?? ''))
  if (toolName === 'delete_path')
    return { risky: true, reason: `حذف نهائي لا يمكن التراجع عنه: ${resolved(a, 'path', cwd)}`, destructive: true, critical: true }
  if (toolName === 'worktree_remove')
    return { risky: true, reason: `إزالة قسرية لمجلد worktree مع تجاهل تغييراته غير المحفوظة: ${resolved(a, 'path', cwd)}`, destructive: true, critical: true }
  if (toolName === 'skill_delete')
    return { risky: true, reason: `حذف مهارة نهائياً من مكتبة التطبيق: ${String(a.id ?? '')}`, destructive: true, critical: true }
  if (toolName === 'memory' && String(a.action ?? '') === 'forget')
    return { risky: true, reason: `حذف ملاحظات من الذاكرة الدائمة: ${String(a.query ?? '')}`, destructive: true, critical: true }
  if (toolName === 'system_info' && String(a.section ?? '') === 'env')
    return { risky: true, reason: 'قراءة متغيرات البيئة قد تكشف أسراراً أو مفاتيح', destructive: false, critical: true }
  const secret = sensitiveHit(a, toolName)
  if (secret) return { risky: true, reason: `ملف حساس (مفاتيح أو أسرار أو كلمات سر): ${secret}`, destructive: false, critical: true }
  if (toolName === 'write_file' && !a.append) {
    const p = resolved(a, 'path', cwd)
    if (p && existsSync(p)) return { risky: true, reason: `استبدال محتوى ملف موجود بالكامل: ${p}`, destructive: false, critical: false }
  }
  if (toolName === 'move_path') {
    const dest = resolved(a, 'to', cwd)
    if (dest && existsSync(dest)) return { risky: true, reason: `استبدال ملف موجود بالنقل فوقه: ${dest}`, destructive: false, critical: false }
  }
  if (toolName === 'publish_site')
    return { risky: true, reason: `نشر عام على الإنترنت عبر مستودع GitHub باسم «${String(a.repo ?? '')}»`, destructive: false, critical: true }
  if (toolName === 'browser_upload')
    return { risky: true, reason: 'رفع ملف من هذا الجهاز إلى صفحة ويب خارجية', destructive: false, critical: true }
  if (toolName === 'browser_eval')
    return { risky: true, reason: 'تنفيذ JavaScript تعسفي داخل الصفحة المفتوحة (قد تقرأ الجلسة المخزّنة فيها)', destructive: false, critical: false }
  if (toolName === 'computer' && String(a.action ?? '') === 'clipboard_read')
    return { risky: true, reason: 'قراءة محتوى الحافظة — قد تحوي كلمة سر أو نصاً حساساً منسوخاً', destructive: false, critical: true }
  if (toolName === 'computer') {
    const directName = (o: Record<string, unknown>) => {
      const act = String(o.action ?? '')
      if (act !== 'invoke_element' && act !== 'set_value') return null
      const label = String(o.target ?? o.element_ref ?? '').trim()
      return act === 'invoke_element'
        ? `تفعيل مباشر لعنصر${label ? ` «${label}»` : ''} عبر InvokePattern دون مؤشر النظام`
        : `تعيين قيمة مباشر لحقل${label ? ` «${label}»` : ''} عبر ValuePattern دون كتابة فيزيائية`
    }
    const direct = directName(a)
    if (direct) return { risky: true, reason: direct, destructive: false, critical: false }
    const steps = Array.isArray(a.steps) ? (a.steps as Record<string, unknown>[]) : []
    for (const step of steps) {
      const d = directName(step ?? {})
      if (d) return { risky: true, reason: `${d} (ضمن دفعة)`, destructive: false, critical: false }
    }
  }
  if (toolName === 'web_open') {
    try {
      const target = normalizeWebTarget(String(a.target ?? ''))
      if (isLocalUrl(target)) return { risky: true, reason: `فتح عنوان محلي أو خاص بالشبكة: ${target}`, destructive: false, critical: true }
    } catch {}
  }
  return SAFE
}

export function isRisky(toolName: string, args: unknown, cwd?: string): { risky: boolean; reason: string } {
  const v = assess(toolName, args, cwd)
  return { risky: v.risky, reason: v.reason }
}

export function isDestructive(toolName: string, args: unknown, cwd?: string): boolean {
  return assess(toolName, args, cwd).destructive
}

export function describeTarget(toolName: string, args: unknown, cwd?: string): string {
  const a = (args ?? {}) as Record<string, unknown>
  if (toolName === 'run_command') return clip(String(a.command ?? ''), 600, 0.7)
  if (toolName === 'browser_eval') return clip(String(a.js ?? ''), 300, 0.7)
  if (toolName === 'computer') return `action: ${String(a.action ?? '')}`
  if (toolName === 'publish_site') return `المجلد «${String(a.dir ?? '')}» ← المستودع «${String(a.repo ?? '')}»`
  if (toolName === 'system_info') return String(a.section ?? '')
  if (toolName === 'skill_delete') return String(a.id ?? '')
  if (toolName === 'memory' && String(a.action ?? '') === 'forget') return String(a.query ?? '')
  const paths = pathStrings(a, PATH_KEYS[toolName] ?? [])
  if (paths.length) return clip(paths.map((p) => (cwd ? resolvePath(cwd, p) : p)).join(' ، '), 500, 0.7)
  return ''
}

const pending = new Map<string, (v: boolean) => void>()

export function answerApproval(requestId: string, ok: boolean): void {
  pending.get(requestId)?.(ok === true)
}

function windowAlive(): boolean {
  const w = getWindow()
  return !!w && !w.isDestroyed() && !w.webContents.isDestroyed()
}

function requestApproval(
  sessionId: string,
  toolName: string,
  args: unknown,
  reason: string,
  cwd?: string,
  signal?: AbortSignal,
  danger = false,
  integration?: IntegrationApproval
): Promise<boolean> {
  if (!windowAlive()) return Promise.resolve(false)
  return new Promise<boolean>((resolve) => {
    const requestId = uid('apv_')
    const done = (v: boolean) => {
      pending.delete(requestId)
      signal?.removeEventListener('abort', onAbort)
      resolve(v)
    }
    const onAbort = () => done(false)
    if (signal?.aborted) return done(false)
    pending.set(requestId, done)
    if (signal) signal.addEventListener('abort', onAbort, { once: true })
    const req: ApprovalRequest = {
      requestId,
      sessionId,
      tool: toolName,
      target: describeTarget(toolName, args, cwd),
      reason,
      danger,
      integration
    }
    send('permission:request', req)
  })
}

interface GateOptions {
  permissionMode: PermissionMode
  sessionId: string
  toolName: string
  args: unknown
  cwd?: string
  signal?: AbortSignal
  setPhase?: (phase: 'waiting' | 'acting') => void
}

export async function gateTool(o: GateOptions): Promise<string | null> {
  const verdict = assess(o.toolName, o.args, o.cwd)
  if (!verdict.risky) return null
  if (o.permissionMode === 'full' && !verdict.critical) return null
  o.setPhase?.('waiting')
  const approved = await requestApproval(o.sessionId, o.toolName, o.args, verdict.reason, o.cwd, o.signal, verdict.destructive || verdict.critical, verdict.integration)
  o.setPhase?.('acting')
  return approved ? null : DENIED
}
