import type { IntegrationApproval, IntegrationId, Localized } from './types'

export interface PlatformInfo {
  id: IntegrationId
  name: Localized
  tagline: Localized
  description: Localized
  capabilities: Localized[]
  auth: Localized
  accent: string
}

export const PLATFORM_IDS: IntegrationId[] = ['github', 'supabase', 'gumroad']

export const PLATFORMS: Record<IntegrationId, PlatformInfo> = {
  github: {
    id: 'github',
    name: { ar: 'GitHub', en: 'GitHub' },
    tagline: { ar: 'المستودعات، الملفات، الفروع وطلبات السحب', en: 'Repositories, files, branches and pull requests' },
    description: {
      ar: 'يقرأ المستودعات وملفاتها وفروعها، وينشئ طلبات السحب ويراجعها ويدمجها على حسابك في GitHub.',
      en: 'Reads repositories, their files and branches, and creates, reviews and merges pull requests on your GitHub account.'
    },
    capabilities: [
      { ar: 'المستودعات', en: 'Repositories' },
      { ar: 'الملفات', en: 'Files' },
      { ar: 'الفروع', en: 'Branches' },
      { ar: 'طلبات السحب', en: 'Pull requests' }
    ],
    auth: { ar: 'تسجيل دخول رسمي عبر متصفحك بصلاحية المستودعات', en: 'Official sign-in through your browser with repository access' },
    accent: '#e6edf3'
  },
  supabase: {
    id: 'supabase',
    name: { ar: 'Supabase', en: 'Supabase' },
    tagline: { ar: 'المشاريع، قواعد البيانات، الجداول واستعلامات SQL', en: 'Projects, databases, tables and SQL queries' },
    description: {
      ar: 'يستعرض مشاريعك وجداولها، وينفّذ استعلامات SQL ويطبّق الترحيلات على قواعد بياناتك في Supabase.',
      en: 'Lists your projects and their tables, and runs SQL queries and migrations against your Supabase databases.'
    },
    capabilities: [
      { ar: 'المشاريع', en: 'Projects' },
      { ar: 'قواعد البيانات', en: 'Databases' },
      { ar: 'الجداول', en: 'Tables' },
      { ar: 'استعلامات SQL', en: 'SQL queries' }
    ],
    auth: { ar: 'تفويض رسمي عبر متصفحك بصلاحيات محدّدة', en: 'Official authorization through your browser with scoped permissions' },
    accent: '#3ecf8e'
  },
  gumroad: {
    id: 'gumroad',
    name: { ar: 'Gumroad', en: 'Gumroad' },
    tagline: { ar: 'المنتجات، المبيعات، الطلبات والعملاء', en: 'Products, sales, orders and customers' },
    description: {
      ar: 'يستعرض منتجاتك ومبيعاتك وطلباتك وعملاءك، ويحدّث بيانات المنتجات على حسابك في Gumroad.',
      en: 'Lists your products, sales, orders and customers, and updates product details on your Gumroad account.'
    },
    capabilities: [
      { ar: 'المنتجات', en: 'Products' },
      { ar: 'المبيعات', en: 'Sales' },
      { ar: 'الطلبات', en: 'Orders' },
      { ar: 'العملاء', en: 'Customers' }
    ],
    auth: { ar: 'توكن تطبيق رسمي من إعدادات حسابك في Gumroad', en: 'Official application token from your Gumroad account settings' },
    accent: '#ff90e8'
  }
}

export const isIntegrationId = (v: unknown): v is IntegrationId => typeof v === 'string' && (PLATFORM_IDS as string[]).includes(v)

export const namespacedToolName = (platform: IntegrationId, tool: string): string =>
  `${platform}_${tool}`.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64)

export function parseIntegrationTool(name: string): { platform: IntegrationId; tool: string } | null {
  for (const platform of PLATFORM_IDS) {
    const prefix = `${platform}_`
    if (name.startsWith(prefix) && name.length > prefix.length) return { platform, tool: name.slice(prefix.length) }
  }
  return null
}

export interface ToolFacts {
  name: string
  title?: string
  description?: string
  readOnly?: boolean
  destructive?: boolean
}

const READ_VERBS = /^(list|get|read|search|find|fetch|view|show|query|describe|inspect|check|count|download|preview|status|whoami|me)/
const READ_SUFFIX = /_(read|list|get|search|status|details|tree)$/
const DESTRUCTIVE = /(delete|remove|destroy|drop|truncate|revoke|refund|force|reset|overwrite|disable|merge|close)/

export function classifyTool(facts: ToolFacts): { readOnly: boolean; destructive: boolean } {
  const readOnly = typeof facts.readOnly === 'boolean' ? facts.readOnly : READ_VERBS.test(facts.name) || READ_SUFFIX.test(facts.name)
  const destructive = typeof facts.destructive === 'boolean' ? facts.destructive : !readOnly && DESTRUCTIVE.test(facts.name)
  return { readOnly, destructive }
}

const VERBS: Record<string, Localized> = {
  create: { ar: 'إنشاء', en: 'Create' },
  add: { ar: 'إضافة', en: 'Add' },
  update: { ar: 'تحديث', en: 'Update' },
  edit: { ar: 'تعديل', en: 'Edit' },
  set: { ar: 'تعيين', en: 'Set' },
  write: { ar: 'كتابة', en: 'Write' },
  delete: { ar: 'حذف', en: 'Delete' },
  remove: { ar: 'إزالة', en: 'Remove' },
  list: { ar: 'عرض قائمة', en: 'List' },
  get: { ar: 'عرض', en: 'Get' },
  read: { ar: 'قراءة', en: 'Read' },
  search: { ar: 'البحث في', en: 'Search' },
  find: { ar: 'البحث عن', en: 'Find' },
  fetch: { ar: 'جلب', en: 'Fetch' },
  push: { ar: 'رفع', en: 'Push' },
  merge: { ar: 'دمج', en: 'Merge' },
  execute: { ar: 'تنفيذ', en: 'Run' },
  apply: { ar: 'تطبيق', en: 'Apply' },
  run: { ar: 'تشغيل', en: 'Run' },
  deploy: { ar: 'نشر', en: 'Deploy' },
  enable: { ar: 'تفعيل', en: 'Enable' },
  disable: { ar: 'تعطيل', en: 'Disable' },
  trigger: { ar: 'تشغيل', en: 'Trigger' },
  assign: { ar: 'إسناد', en: 'Assign' },
  request: { ar: 'طلب', en: 'Request' },
  submit: { ar: 'إرسال', en: 'Submit' },
  close: { ar: 'إغلاق', en: 'Close' },
  reopen: { ar: 'إعادة فتح', en: 'Reopen' },
  fork: { ar: 'نسخ', en: 'Fork' },
  rename: { ar: 'إعادة تسمية', en: 'Rename' },
  move: { ar: 'نقل', en: 'Move' },
  copy: { ar: 'نسخ', en: 'Copy' },
  restore: { ar: 'استعادة', en: 'Restore' },
  pause: { ar: 'إيقاف مؤقت', en: 'Pause' },
  resume: { ar: 'استئناف', en: 'Resume' },
  cancel: { ar: 'إلغاء', en: 'Cancel' },
  refund: { ar: 'استرداد', en: 'Refund' },
  revoke: { ar: 'سحب صلاحية', en: 'Revoke' },
  upload: { ar: 'رفع', en: 'Upload' },
  download: { ar: 'تنزيل', en: 'Download' },
  import: { ar: 'استيراد', en: 'Import' },
  export: { ar: 'تصدير', en: 'Export' },
  insert: { ar: 'إدراج', en: 'Insert' },
  alter: { ar: 'تعديل', en: 'Alter' },
  drop: { ar: 'حذف', en: 'Drop' },
  truncate: { ar: 'تفريغ', en: 'Truncate' },
  manage: { ar: 'إدارة', en: 'Manage' },
  mark: { ar: 'تعليم', en: 'Mark' },
  dismiss: { ar: 'تجاهل', en: 'Dismiss' },
  resolve: { ar: 'حل', en: 'Resolve' },
  query: { ar: 'استعلام', en: 'Query' },
  inspect: { ar: 'فحص', en: 'Inspect' },
  check: { ar: 'التحقق من', en: 'Check' }
}

const OBJECTS: Record<string, Localized> = {
  repository: { ar: 'المستودعات', en: 'repositories' },
  repositories: { ar: 'المستودعات', en: 'repositories' },
  repo: { ar: 'المستودع', en: 'the repository' },
  repos: { ar: 'المستودعات', en: 'repositories' },
  file: { ar: 'الملفات', en: 'files' },
  files: { ar: 'الملفات', en: 'files' },
  content: { ar: 'محتوى الملف', en: 'file content' },
  contents: { ar: 'محتويات الملف', en: 'file contents' },
  tree: { ar: 'شجرة الملفات', en: 'the file tree' },
  branch: { ar: 'الفروع', en: 'branches' },
  branches: { ar: 'الفروع', en: 'branches' },
  pull_request: { ar: 'طلبات السحب', en: 'pull requests' },
  pull_requests: { ar: 'طلبات السحب', en: 'pull requests' },
  issue: { ar: 'المشكلات', en: 'issues' },
  issues: { ar: 'المشكلات', en: 'issues' },
  comment: { ar: 'التعليقات', en: 'comments' },
  comments: { ar: 'التعليقات', en: 'comments' },
  commit: { ar: 'الإيداعات', en: 'commits' },
  commits: { ar: 'الإيداعات', en: 'commits' },
  release: { ar: 'الإصدارات', en: 'releases' },
  releases: { ar: 'الإصدارات', en: 'releases' },
  tag: { ar: 'الوسوم', en: 'tags' },
  tags: { ar: 'الوسوم', en: 'tags' },
  label: { ar: 'التسميات', en: 'labels' },
  labels: { ar: 'التسميات', en: 'labels' },
  review: { ar: 'المراجعات', en: 'reviews' },
  reviews: { ar: 'المراجعات', en: 'reviews' },
  workflow: { ar: 'سير العمل', en: 'workflows' },
  workflows: { ar: 'سير العمل', en: 'workflows' },
  project: { ar: 'المشاريع', en: 'projects' },
  projects: { ar: 'المشاريع', en: 'projects' },
  organization: { ar: 'المنظمات', en: 'organizations' },
  organizations: { ar: 'المنظمات', en: 'organizations' },
  org: { ar: 'المنظمة', en: 'the organization' },
  orgs: { ar: 'المنظمات', en: 'organizations' },
  table: { ar: 'الجداول', en: 'tables' },
  tables: { ar: 'الجداول', en: 'tables' },
  database: { ar: 'قواعد البيانات', en: 'databases' },
  databases: { ar: 'قواعد البيانات', en: 'databases' },
  sql: { ar: 'استعلام SQL', en: 'an SQL query' },
  query: { ar: 'الاستعلام', en: 'the query' },
  queries: { ar: 'الاستعلامات', en: 'queries' },
  migration: { ar: 'الترحيلات', en: 'migrations' },
  migrations: { ar: 'الترحيلات', en: 'migrations' },
  function: { ar: 'الدوال', en: 'functions' },
  functions: { ar: 'الدوال', en: 'functions' },
  extension: { ar: 'الإضافات', en: 'extensions' },
  extensions: { ar: 'الإضافات', en: 'extensions' },
  advisor: { ar: 'التوصيات الأمنية', en: 'advisors' },
  advisors: { ar: 'التوصيات الأمنية', en: 'advisors' },
  log: { ar: 'السجلات', en: 'logs' },
  logs: { ar: 'السجلات', en: 'logs' },
  secret: { ar: 'الأسرار', en: 'secrets' },
  secrets: { ar: 'الأسرار', en: 'secrets' },
  key: { ar: 'المفاتيح', en: 'keys' },
  keys: { ar: 'المفاتيح', en: 'keys' },
  product: { ar: 'المنتجات', en: 'products' },
  products: { ar: 'المنتجات', en: 'products' },
  sale: { ar: 'المبيعات', en: 'sales' },
  sales: { ar: 'المبيعات', en: 'sales' },
  order: { ar: 'الطلبات', en: 'orders' },
  orders: { ar: 'الطلبات', en: 'orders' },
  customer: { ar: 'العملاء', en: 'customers' },
  customers: { ar: 'العملاء', en: 'customers' },
  account: { ar: 'الحساب', en: 'the account' },
  user: { ar: 'المستخدمين', en: 'users' },
  users: { ar: 'المستخدمين', en: 'users' },
  me: { ar: 'حسابي', en: 'my account' },
  team: { ar: 'الفرق', en: 'teams' },
  teams: { ar: 'الفرق', en: 'teams' },
  member: { ar: 'الأعضاء', en: 'members' },
  members: { ar: 'الأعضاء', en: 'members' },
  notification: { ar: 'الإشعارات', en: 'notifications' },
  notifications: { ar: 'الإشعارات', en: 'notifications' },
  discussion: { ar: 'النقاشات', en: 'discussions' },
  discussions: { ar: 'النقاشات', en: 'discussions' },
  gist: { ar: 'المقتطفات', en: 'gists' },
  gists: { ar: 'المقتطفات', en: 'gists' },
  alert: { ar: 'التنبيهات', en: 'alerts' },
  alerts: { ar: 'التنبيهات', en: 'alerts' },
  artifact: { ar: 'المخرجات', en: 'artifacts' },
  artifacts: { ar: 'المخرجات', en: 'artifacts' },
  docs: { ar: 'التوثيق', en: 'documentation' },
  documentation: { ar: 'التوثيق', en: 'documentation' }
}

const ARG_LABELS: Record<string, Localized> = {
  owner: { ar: 'المالك', en: 'Owner' },
  repo: { ar: 'المستودع', en: 'Repository' },
  repository: { ar: 'المستودع', en: 'Repository' },
  path: { ar: 'المسار', en: 'Path' },
  file_path: { ar: 'المسار', en: 'Path' },
  branch: { ar: 'الفرع', en: 'Branch' },
  base: { ar: 'الفرع الأساس', en: 'Base branch' },
  head: { ar: 'فرع المصدر', en: 'Head branch' },
  ref: { ar: 'المرجع', en: 'Ref' },
  project_id: { ar: 'المشروع', en: 'Project' },
  project_ref: { ar: 'المشروع', en: 'Project' },
  query: { ar: 'الاستعلام', en: 'Query' },
  sql: { ar: 'استعلام SQL', en: 'SQL query' },
  table: { ar: 'الجدول', en: 'Table' },
  schema: { ar: 'المخطط', en: 'Schema' },
  name: { ar: 'الاسم', en: 'Name' },
  title: { ar: 'العنوان', en: 'Title' },
  body: { ar: 'المحتوى', en: 'Body' },
  message: { ar: 'الرسالة', en: 'Message' },
  content: { ar: 'المحتوى', en: 'Content' },
  email: { ar: 'البريد الإلكتروني', en: 'Email' },
  product_id: { ar: 'المنتج', en: 'Product' },
  sale_id: { ar: 'عملية البيع', en: 'Sale' },
  order_id: { ar: 'الطلب', en: 'Order' },
  after: { ar: 'من تاريخ', en: 'From date' },
  before: { ar: 'إلى تاريخ', en: 'To date' },
  state: { ar: 'الحالة', en: 'State' },
  limit: { ar: 'الحد', en: 'Limit' },
  page_key: { ar: 'مفتاح الصفحة', en: 'Page key' },
  price: { ar: 'السعر', en: 'Price' },
  published: { ar: 'منشور', en: 'Published' },
  description: { ar: 'الوصف', en: 'Description' },
  issue_number: { ar: 'رقم المشكلة', en: 'Issue number' },
  pull_number: { ar: 'رقم طلب السحب', en: 'Pull request number' },
  number: { ar: 'الرقم', en: 'Number' },
  labels: { ar: 'التسميات', en: 'Labels' },
  assignees: { ar: 'المكلّفون', en: 'Assignees' },
  files: { ar: 'الملفات', en: 'Files' },
  url: { ar: 'الرابط', en: 'URL' },
  visibility: { ar: 'الظهور', en: 'Visibility' },
  private: { ar: 'خاص', en: 'Private' }
}

const MAX_DETAILS = 6
const MAX_VALUE = 160

function clipValue(v: unknown): string {
  if (v === null || v === undefined) return ''
  if (typeof v === 'string') return v.length > MAX_VALUE ? `${v.slice(0, MAX_VALUE)}…` : v
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  const text = Array.isArray(v) ? v.map((x) => (typeof x === 'object' ? '…' : String(x))).join('، ') : JSON.stringify(v)
  return text.length > MAX_VALUE ? `${text.slice(0, MAX_VALUE)}…` : text
}

function humanizeKey(key: string): string {
  return key.replace(/[_-]+/g, ' ').trim()
}

function composePhrase(name: string): Localized | null {
  const tokens = name.split('_').filter(Boolean)
  if (!tokens.length) return null
  let verb: string | null = null
  let rest: string[]
  if (VERBS[tokens[0]]) {
    verb = tokens[0]
    rest = tokens.slice(1)
  } else if (tokens.length > 1 && VERBS[tokens[tokens.length - 1]]) {
    verb = tokens[tokens.length - 1]
    rest = tokens.slice(0, -1)
  } else return null
  if (!rest.length) return null
  const object = OBJECTS[rest.join('_')] ?? OBJECTS[rest[rest.length - 1]] ?? OBJECTS[rest[0]]
  if (!object) return null
  const v = VERBS[verb]
  return { ar: `${v.ar} ${object.ar}`, en: `${v.en} ${object.en}` }
}

export function operationTitle(facts: ToolFacts): Localized {
  const phrase = composePhrase(facts.name)
  const fallback = facts.title?.trim() || facts.name.replace(/_/g, ' ')
  return { ar: phrase?.ar ?? `تنفيذ العملية «${fallback}»`, en: phrase?.en ?? fallback }
}

export function describeOperation(platform: IntegrationId, facts: ToolFacts, args: unknown): Omit<IntegrationApproval, 'platform' | 'tool'> {
  const title = operationTitle(facts)
  const brand = PLATFORMS[platform].name
  const details: { label: Localized; value: string }[] = []
  if (args && typeof args === 'object' && !Array.isArray(args)) {
    for (const [key, raw] of Object.entries(args as Record<string, unknown>)) {
      if (details.length >= MAX_DETAILS) break
      const value = clipValue(raw)
      if (!value) continue
      const label = ARG_LABELS[key] ?? { ar: humanizeKey(key), en: humanizeKey(key) }
      details.push({ label, value })
    }
  }
  return {
    title,
    summary: {
      ar: `سيقوم الذكاء الاصطناعي بـ${title.ar} على حسابك في ${brand.ar}.`,
      en: `The AI agent will ${title.en.charAt(0).toLowerCase()}${title.en.slice(1)} on your ${brand.en} account.`
    },
    details,
    destructive: classifyTool(facts).destructive
  }
}
