import type { ConnectorAuth, IntegrationId, Localized } from './types'

export interface ConnectorInfo {
  id: IntegrationId
  name: Localized
  category: Localized
  url: string
  description: Localized
  capabilities: Localized[]
  auth: Localized
  authDetail: Localized
  authKind: ConnectorAuth
  scopes?: string
  docsUrl?: string
  keyUrl?: string
  exampleTools: string[]
  accent: string
  optionalToken?: boolean
}

const a = (ar: string, en: string): Localized => ({ ar, en })

export const CATEGORIES: Localized[] = [
  a('المتجر والمدفوعات', 'Commerce & payments'),
  a('التسويق والتحليلات', 'Marketing & analytics'),
  a('الإيميل والتقويم والملفات', 'Email, calendar & files'),
  a('التصميم والمحتوى', 'Design & content'),
  a('المعرفة والإنتاجية', 'Knowledge & productivity'),
  a('العملاء والمبيعات', 'CRM & sales'),
  a('البحث والمطورون', 'Search & developer tools')
]

export const CONNECTORS: ConnectorInfo[] = [
  {
    id: 'github', name: a('GitHub', 'GitHub'), category: CATEGORIES[6], url: 'https://api.githubcopilot.com/mcp/',
    description: a('المستودعات، الملفات، الفروع وطلبات السحب على حسابك في GitHub.', 'Repositories, files, branches and pull requests on your GitHub account.'),
    capabilities: [a('المستودعات', 'Repositories'), a('الملفات', 'Files'), a('الفروع', 'Branches'), a('طلبات السحب', 'Pull requests')],
    auth: a('تسجيل دخول رسمي عبر رمز الجهاز', 'Official device-flow sign-in'), authDetail: a('تفويض OAuth device flow عبر المتصفح بنطاق repo وread:user.', 'OAuth device flow in the browser with repo and read:user scopes.'),
    authKind: 'oauth-dcr', scopes: 'repo read:user', docsUrl: 'https://docs.github.com/en/copilot/how-tos/provide-context/use-mcp/set-up-the-github-mcp-server', exampleTools: ['get_file_contents', 'create_pull_request', 'list_branches'], accent: '#e6edf3'
  },
  {
    id: 'supabase', name: a('Supabase', 'Supabase'), category: CATEGORIES[6], url: 'https://mcp.supabase.com/mcp?features=account,database,docs',
    description: a('المشاريع وقواعد البيانات والجداول واستعلامات SQL.', 'Projects, databases, tables and SQL queries.'),
    capabilities: [a('المشاريع', 'Projects'), a('قواعد البيانات', 'Databases'), a('الجداول', 'Tables'), a('استعلامات SQL', 'SQL queries')],
    auth: a('تفويض OAuth عبر متصفحك', 'OAuth in your browser'), authDetail: a('تسجيل ديناميكي للعميل + PKCE بصلاحيات organizations:read وprojects:read/write وdatabase:read/write.', 'Dynamic client registration + PKCE with organizations:read, projects:read/write and database:read/write.'),
    authKind: 'oauth-dcr', scopes: 'organizations:read projects:read projects:write database:read database:write', docsUrl: 'https://supabase.com/docs/guides/getting-started/mcp', exampleTools: ['list_projects', 'list_tables', 'execute_sql'], accent: '#3ecf8e'
  },
  {
    id: 'gumroad', name: a('Gumroad', 'Gumroad'), category: CATEGORIES[0], url: 'https://api.gumroad.com/v2',
    description: a('المنتجات والمبيعات والطلبات والعملاء عبر خادم محلي.', 'Products, sales, orders and customers through a local server.'),
    capabilities: [a('المنتجات', 'Products'), a('المبيعات', 'Sales'), a('الطلبات', 'Orders'), a('العملاء', 'Customers')],
    auth: a('توكن تطبيق رسمي من إعدادات Gumroad', 'Official application token from Gumroad settings'), authDetail: a('يُحفظ التوكن مشفرًا ويُمرَّر للخادم المحلي فقط.', 'The token is stored encrypted and passed only to the local server.'),
    authKind: 'api-key', docsUrl: 'https://gumroad.com/api', keyUrl: 'https://gumroad.com/settings/advanced#application-form', exampleTools: ['list_products', 'list_sales', 'list_customers'], accent: '#ff90e8'
  },
  {
    id: 'gumroad_mcp',
    name: a('Gumroad MCP', 'Gumroad MCP'),
    category: CATEGORIES[0],
    url: 'https://gumroad.com/claude/v1/mcp',
    description: a('خادم Gumroad الرسمي: المنتجات، المبيعات، الإيميلات وأكواد الخصم.', 'Official Gumroad server: products, sales, emails and discount codes.'),
    capabilities: [a('المنتجات', 'Products'), a('المبيعات', 'Sales'), a('أكواد الخصم', 'Discounts'), a('إيميلات التسويق', 'Marketing email')],
    auth: a('تفويض OAuth عبر متصفحك', 'OAuth in your browser'),
    authDetail: a('تسجيل ديناميكي للعميل + PKCE، بالنطاقات: view_public view_profile view_sales edit_products edit_emails view_payouts view_library.', 'Dynamic client registration + PKCE with scopes: view_public view_profile view_sales edit_products edit_emails view_payouts view_library.'),
    authKind: 'oauth-dcr',
    scopes: 'view_public view_profile view_sales edit_products edit_emails view_payouts view_library',
    docsUrl: 'https://gumroad.com/api',
    exampleTools: ['list_products', 'get_sales_totals', 'create_discount_code', 'create_draft_email'],
    accent: '#ff90e8'
  },
  {
    id: 'shopify', name: a('Shopify', 'Shopify'), category: CATEGORIES[0], url: 'https://setup.shopify.com/mcp',
    description: a('إعداد متجر Shopify واختيار كتالوج تجريبي ثم استيراده وبناء المتجر.', 'Set up a Shopify store, pick a sample catalog and import it.'),
    capabilities: [a('إعداد المتجر', 'Store setup'), a('كتالوجات تجريبية', 'Sample catalogs'), a('المنتجات', 'Products')],
    auth: a('مفتوح للإعداد الأولي', 'Open for initial setup'), authDetail: a('خادم الإعداد لا يتطلب تفويضًا للأدوات التمهيدية؛ إدارة متجر حقيقي قد تطلب ربط المتجر.', 'The setup server needs no auth for preparatory tools; managing a real store may require store authorization.'),
    authKind: 'none', docsUrl: 'https://shopify.dev/docs/apps/build/agentic', exampleTools: ['find-mock-shop-catalogs', 'import-mock-shop-catalog'], accent: '#95bf47'
  },
  {
    id: 'stripe', name: a('Stripe', 'Stripe'), category: CATEGORIES[0], url: 'https://mcp.stripe.com',
    description: a('المدفوعات والرصيد واستعلامات API والتوثيق داخل Stripe.', 'Payments, balances, Stripe API calls and documentation.'),
    capabilities: [a('الرصيد', 'Balances'), a('المدفوعات', 'Payments'), a('التوثيق', 'Documentation'), a('API', 'API')],
    auth: a('تفويض OAuth عبر متصفحك', 'OAuth in your browser'), authDetail: a('اكتشاف الموارد من WWW-Authenticate ثم تسجيل عميل ديناميكي ونطاق mcp.', 'Resource metadata discovery, dynamic client registration and the mcp scope.'),
    authKind: 'oauth-dcr', scopes: 'mcp', docsUrl: 'https://docs.stripe.com/mcp', exampleTools: ['get_balance_summary', 'stripe_api_read', 'stripe_api_write', 'search_stripe_documentation'], accent: '#635bff'
  },
  {
    id: 'supermetrics', name: a('Supermetrics', 'Supermetrics'), category: CATEGORIES[1], url: 'https://mcp.supermetrics.com/mcp',
    description: a('تحليل الإعلانات والسوشيال من Google وMeta وTikTok وLinkedIn وGA وSearch Console.', 'Analytics for Google, Meta, TikTok, LinkedIn ads, GA and Search Console.'),
    capabilities: [a('الحملات', 'Campaigns'), a('السوشيال', 'Social'), a('التقارير', 'Reports'), a('لوحات البيانات', 'Dashboards')],
    auth: a('تفويض OAuth عبر متصفحك', 'OAuth in your browser'), authDetail: a('تسجيل ديناميكي للعميل مع نطاقات team_read وuser_read وds_queries_run وغيرها.', 'Dynamic client registration with scopes such as team_read, user_read and ds_queries_run.'),
    authKind: 'oauth-dcr', scopes: 'team_read user_read ds_logins_read ds_accounts_read ds_queries_run openid offline_access business_context_read', docsUrl: 'https://supermetrics.com/docs', exampleTools: ['data_query', 'manage_campaign', 'manage_social_media', 'manage_dashboards'], accent: '#ff5c39'
  },
  {
    id: 'adspirer_ads', name: a('Adspirer Ads', 'Adspirer Ads'), category: CATEGORIES[1], url: 'https://mcp.adspirer.com/mcp',
    description: a('إدارة وتحسين الحملات الإعلانية ومراجعة تتبع التحويلات.', 'Manage and optimize ad campaigns and audit conversion tracking.'),
    capabilities: [a('الحملات', 'Campaigns'), a('الأداء', 'Performance'), a('التحويلات', 'Conversions')],
    auth: a('تفويض OAuth عبر متصفحك', 'OAuth in your browser'), authDetail: a('تسجيل ديناميكي للعميل مع نطاقات campaigns:read وcampaigns:write وperformance:read.', 'Dynamic client registration with campaigns:read, campaigns:write and performance:read.'),
    authKind: 'oauth-dcr', scopes: 'openid profile email mcp.full campaigns:read campaigns:write performance:read accounts:read', docsUrl: 'https://mcp.adspirer.com', exampleTools: ['get_campaign_performance', 'get_meta_campaign_performance', 'audit_conversion_tracking'], accent: '#6c5ce7'
  },
  {
    id: 'adspirer_analytics', name: a('Adspirer Analytics', 'Adspirer Analytics'), category: CATEGORIES[1], url: 'https://mcp.adspirer.com/analytics',
    description: a('تقارير ROAS والإسناد وتشخيص القمع وأبحاث إعلانات المنافسين — قراءة فقط.', 'ROAS and attribution reports, funnel diagnosis and competitor ad research — read only.'),
    capabilities: [a('ROAS', 'ROAS'), a('الإسناد', 'Attribution'), a('المنافسون', 'Competitors')],
    auth: a('تفويض OAuth عبر متصفحك', 'OAuth in your browser'), authDetail: a('تسجيل ديناميكي للعميل بنطاقات performance:read وaccounts:read فقط.', 'Dynamic client registration with read-only performance and account scopes.'),
    authKind: 'oauth-dcr', scopes: 'openid profile email mcp.full performance:read accounts:read', docsUrl: 'https://mcp.adspirer.com', exampleTools: ['get_campaign_performance', 'diagnose_funnel', 'competitor_ads_research'], accent: '#00b894'
  },
  {
    id: 'metricool', name: a('Metricool', 'Metricool'), category: CATEGORIES[1], url: 'https://ai.metricool.com/mcp',
    description: a('جدولة منشورات السوشيال وتحليلها وأفضل أوقات النشر.', 'Schedule social posts, read analytics and find best posting times.'),
    capabilities: [a('الجدولة', 'Scheduling'), a('التحليلات', 'Analytics'), a('أوقات النشر', 'Best times')],
    auth: a('تفويض OAuth عبر متصفحك', 'OAuth in your browser'), authDetail: a('تسجيل ديناميكي للعميل مع نطاقي mcp:read وmcp:write.', 'Dynamic client registration with mcp:read and mcp:write.'),
    authKind: 'oauth-dcr', scopes: 'mcp:read mcp:write', docsUrl: 'https://help.metricool.com', exampleTools: ['createScheduledPost', 'getScheduledPosts', 'getBestTimeToPostByNetwork', 'getAnalyticsDataByMetrics'], accent: '#ff5e5b'
  },
  {
    id: 'windsor_social', name: a('Windsor.ai Social', 'Windsor.ai Social'), category: CATEGORIES[1], url: 'https://mcp.windsor.ai/social_media',
    description: a('نشر وتحليل منشورات Instagram وFacebook وTikTok وYouTube وLinkedIn وThreads والرد على التعليقات.', 'Publish and analyze posts across major social networks and reply to comments.'),
    capabilities: [a('النشر', 'Publishing'), a('التحليلات', 'Analytics'), a('التعليقات', 'Comments')],
    auth: a('تفويض OAuth عبر متصفحك', 'OAuth in your browser'), authDetail: a('تسجيل ديناميكي للعميل مع نطاقات create وdelete وoffline_access.', 'Dynamic client registration with create, delete and offline_access.'),
    authKind: 'oauth-dcr', scopes: 'create delete offline_access', docsUrl: 'https://www.windsor.ai/docs', exampleTools: ['get_connectors', 'execute_action', 'get_connector_authorization_url'], accent: '#3b82f6'
  },
  {
    id: 'polar_analytics', name: a('Polar Analytics', 'Polar Analytics'), category: CATEGORIES[1], url: 'https://api.polaranalytics.com/mcp',
    description: a('تجميع بيانات المتجر والمبيعات في مكان واحد وعرض لوحات البيانات.', 'Unify store and sales data in one place and read dashboards.'),
    capabilities: [a('المقاييس', 'Metrics'), a('لوحات البيانات', 'Dashboards'), a('المتجر', 'Store')],
    auth: a('تفويض OAuth عبر متصفحك', 'OAuth in your browser'), authDetail: a('تسجيل ديناميكي للعميل؛ النطاقات يعلنها الخادم وقت التفويض.', 'Dynamic client registration; scopes are declared by the server at authorization time.'),
    authKind: 'oauth-dcr', docsUrl: 'https://docs.polaranalytics.com', exampleTools: ['get_metrics', 'list_dashboards', 'get_dashboard_details'], accent: '#7c3aed'
  },
  {
    id: 'gmail', name: a('Gmail', 'Gmail'), category: CATEGORIES[2], url: 'https://gmailmcp.googleapis.com/mcp/v1',
    description: a('قراءة الإيميلات والبحث فيها وإنشاء المسودات والرد والإرسال وإدارة التسميات.', 'Read and search mail, create drafts, reply, send and manage labels.'),
    capabilities: [a('الإيميلات', 'Mail'), a('المسودات', 'Drafts'), a('التسميات', 'Labels'), a('المرشحات', 'Filters')],
    auth: a('تفويض Google يدوي', 'Manual Google authorization'), authDetail: a('الخادم يقبل initialize علنًا لكن أدواته تطلب access token من Google OAuth. أدخل Client ID وClient Secret من مشروع Google Cloud.', 'initialize is public, but tools require a Google OAuth access token. Enter a Client ID and Secret from Google Cloud.'),
    authKind: 'oauth-manual', scopes: 'https://www.googleapis.com/auth/gmail.modify', docsUrl: 'https://developers.google.com/identity/protocols/oauth2', exampleTools: ['list_labels', 'search_threads', 'create_draft', 'send_message'], accent: '#ea4335'
  },
  {
    id: 'google_calendar', name: a('Google Calendar', 'Google Calendar'), category: CATEGORIES[2], url: 'https://calendarmcp.googleapis.com/mcp/v1',
    description: a('عرض المواعيد وإنشاؤها والبحث عن أوقات مناسبة.', 'List, create and search events and suggest meeting times.'),
    capabilities: [a('المواعيد', 'Events'), a('البحث', 'Search'), a('اقتراح الوقت', 'Suggest time')],
    auth: a('تفويض Google يدوي', 'Manual Google authorization'), authDetail: a('أدوات التقويم تطلب Google OAuth access token؛ أدخل Client ID وClient Secret.', 'Calendar tools require a Google OAuth access token; enter a Client ID and Secret.'),
    authKind: 'oauth-manual', scopes: 'https://www.googleapis.com/auth/calendar', docsUrl: 'https://developers.google.com/calendar/api', exampleTools: ['create_event', 'list_events', 'search_events', 'suggest_time'], accent: '#4285f4'
  },
  {
    id: 'google_drive', name: a('Google Drive', 'Google Drive'), category: CATEGORIES[2], url: 'https://drivemcp.googleapis.com/mcp/v1',
    description: a('الملفات والمستندات والتعليقات على Google Drive.', 'Files, documents and comments on Google Drive.'),
    capabilities: [a('الملفات', 'Files'), a('التعليقات', 'Comments'), a('المستندات', 'Documents')],
    auth: a('تفويض Google يدوي', 'Manual Google authorization'), authDetail: a('أدوات Drive تطلب Google OAuth access token؛ أدخل Client ID وClient Secret.', 'Drive tools require a Google OAuth access token; enter a Client ID and Secret.'),
    authKind: 'oauth-manual', scopes: 'https://www.googleapis.com/auth/drive', docsUrl: 'https://developers.google.com/drive/api', exampleTools: ['search_files', 'read_file', 'add_comment_reply'], accent: '#34a853'
  },
  {
    id: 'google_cloud', name: a('Google Cloud Console', 'Google Cloud Console'), category: CATEGORIES[6], url: 'https://cloudcli.googleapis.com/mcp',
    description: a('مشاريع Google Cloud وتشغيل أوامر gcloud وbq على حسابك.', 'Google Cloud projects and running gcloud and bq commands on your account.'),
    capabilities: [a('المشاريع', 'Projects'), a('gcloud', 'gcloud'), a('BigQuery', 'BigQuery'), a('IAM', 'IAM')],
    auth: a('تفويض Google يدوي', 'Manual Google authorization'),
    authDetail: a('فعّل Cloud CLI Execution API وامنح دور mcp.toolUser، ثم أدخل Client ID وClient Secret من OAuth Client (Desktop app) في Google Cloud Console.', 'Enable the Cloud CLI Execution API and grant the mcp.toolUser role, then enter a Client ID and Secret from an OAuth client (Desktop app) in Google Cloud Console.'),
    authKind: 'oauth-manual', scopes: 'https://www.googleapis.com/auth/cloud-platform',
    docsUrl: 'https://cloud.google.com/sdk/reference/mcp', keyUrl: 'https://console.cloud.google.com/apis/credentials',
    exampleTools: ['run_gcloud_command', 'run_bq_command'], accent: '#4285f4'
  },
  {
    id: 'moda', name: a('Moda', 'Moda'), category: CATEGORIES[3], url: 'https://agents.moda.app/mcp',
    description: a('عروض PowerPoint وإعلانات Meta وتصاميم السوشيال من قوالب جاهزة.', 'PowerPoint decks, Meta ads and social designs from templates.'),
    capabilities: [a('عروض', 'Decks'), a('إعلانات', 'Ads'), a('تصاميم', 'Designs')],
    auth: a('تفويض OAuth عبر متصفحك', 'OAuth in your browser'), authDetail: a('تسجيل ديناميكي للعميل مع openid وprofile وemail وoffline_access.', 'Dynamic client registration with openid, profile, email and offline_access.'),
    authKind: 'oauth-dcr', scopes: 'openid profile email offline_access', docsUrl: 'https://agents.moda.app', exampleTools: ['brand_create', 'canvas_create', 'canvas_apply_markup'], accent: '#e84393'
  },
  {
    id: 'figma', name: a('Figma', 'Figma'), category: CATEGORIES[3], url: 'https://mcp.figma.com/mcp',
    description: a('سياق التصميم ولقطات الشاشة وتوليد المخططات من ملفات Figma.', 'Design context, screenshots and diagram generation from Figma files.'),
    capabilities: [a('سياق التصميم', 'Design context'), a('لقطات', 'Screenshots'), a('مخططات', 'Diagrams')],
    auth: a('تفويض OAuth عبر متصفحك', 'OAuth in your browser'), authDetail: a('تسجيل ديناميكي للعميل عبر api.figma.com بنطاق mcp:connect.', 'Dynamic client registration via api.figma.com with the mcp:connect scope.'),
    authKind: 'oauth-dcr', scopes: 'mcp:connect', docsUrl: 'https://www.figma.com/developers/mcp', exampleTools: ['generate_diagram', 'get_design_context', 'get_screenshot'], accent: '#f24e1e'
  },
  {
    id: 'wonder', name: a('Wonder', 'Wonder'), category: CATEGORIES[3], url: 'https://mcp.wonder.so/mcp',
    description: a('تصاميم كانفاس مبنية ككود قابل للتحرير والتنفيذ.', 'Code-native canvas designs that can be edited and executed.'),
    capabilities: [a('كانفاس', 'Canvas'), a('عناصر', 'Elements'), a('أكشنز', 'Actions')],
    auth: a('تفويض OAuth عبر متصفحك', 'OAuth in your browser'), authDetail: a('تسجيل ديناميكي للعميل عبر oauth.wonder.so مع openid وemail وprofile.', 'Dynamic client registration via oauth.wonder.so with openid, email and profile.'),
    authKind: 'oauth-dcr', scopes: 'openid email profile offline_access', docsUrl: 'https://mcp.wonder.so', exampleTools: ['create_artboard', 'find_elements', 'execute_action'], accent: '#00cec9'
  },
  {
    id: 'we_inc', name: a('Copy Any Design', 'Copy Any Design'), category: CATEGORIES[3], url: 'https://my.we.inc/api/design/mcp',
    description: a('تحويل موقع يعجبك أو لقطة شاشة إلى موقع جاهز ونشره وربط نطاق.', 'Turn a site you like or a screenshot into a ready site, publish it and connect a domain.'),
    capabilities: [a('نسخ تصميم', 'Copy design'), a('من صورة', 'From screenshot'), a('نشر', 'Publish')],
    auth: a('تفويض OAuth عبر متصفحك', 'OAuth in your browser'), authDetail: a('تسجيل ديناميكي للعميل عبر my.we.inc بنطاق mcp.', 'Dynamic client registration via my.we.inc with the mcp scope.'),
    authKind: 'oauth-dcr', scopes: 'mcp', docsUrl: 'https://my.we.inc', exampleTools: ['copy_design', 'design_from_screenshot', 'publish_website', 'connect_domain'], accent: '#0984e3'
  },
  {
    id: 'higgsfield', name: a('Higgsfield', 'Higgsfield'), category: CATEGORIES[3], url: 'https://mcp.higgsfield.ai/mcp',
    description: a('توليد الفيديو والصور بنماذج Higgsfield.', 'Generate video and images with Higgsfield models.'),
    capabilities: [a('فيديو', 'Video'), a('صور', 'Images'), a('توليد', 'Generation')],
    auth: a('تفويض OAuth عبر متصفحك', 'OAuth in your browser'), authDetail: a('تسجيل ديناميكي للعميل عبر Clerk مع openid وemail وoffline_access.', 'Dynamic client registration via Clerk with openid, email and offline_access.'),
    authKind: 'oauth-dcr', scopes: 'openid email offline_access', docsUrl: 'https://higgsfield.ai/docs', exampleTools: ['generate_video', 'generate_image'], accent: '#fdcb6e'
  },
  {
    id: 'notion', name: a('Notion', 'Notion'), category: CATEGORIES[4], url: 'https://mcp.notion.com/mcp',
    description: a('بحث وتحديث مساحة عمل Notion وإنشاء الصفحات.', 'Search and update your Notion workspace and create pages.'),
    capabilities: [a('بحث', 'Search'), a('صفحات', 'Pages'), a('تحديث', 'Update')],
    auth: a('تفويض OAuth عبر متصفحك', 'OAuth in your browser'), authDetail: a('تسجيل ديناميكي للعميل عبر mcp.notion.com بنطاق default.', 'Dynamic client registration via mcp.notion.com with the default scope.'),
    authKind: 'oauth-dcr', scopes: 'default', docsUrl: 'https://developers.notion.com/docs/mcp', exampleTools: ['notion-search', 'notion-fetch', 'notion-create-pages', 'notion-update-page'], accent: '#f0f0f0'
  },
  {
    id: 'slack', name: a('Slack', 'Slack'), category: CATEGORIES[4], url: 'https://mcp.slack.com/mcp',
    description: a('رسائل وقنوات Slack والكانفاس والبحث.', 'Slack messages, channels, canvases and search.'),
    capabilities: [a('رسائل', 'Messages'), a('قنوات', 'Channels'), a('كانفاس', 'Canvases'), a('بحث', 'Search')],
    auth: a('تفويض Slack يدوي', 'Manual Slack authorization'), authDetail: a('الخادم لا يوفّر تسجيلًا ديناميكيًا؛ أدخل Client ID وClient Secret من تطبيق Slack، ثم أكمل التفويض في المتصفح.', 'The server has no dynamic registration; enter Client ID and Secret from a Slack app, then complete browser authorization.'),
    authKind: 'oauth-manual', scopes: 'chat:write channels:read search:read.files users:read', docsUrl: 'https://api.slack.com/authentication/mcp', exampleTools: ['slack_send_message', 'slack_search_channels', 'slack_read_channel', 'slack_create_canvas'], accent: '#4a154b'
  },
  {
    id: 'evernote', name: a('Evernote', 'Evernote'), category: CATEGORIES[4], url: 'https://mcp.evernote.com/mcp',
    description: a('الملاحظات والمهام والدفاتر في Evernote.', 'Notes, tasks and notebooks in Evernote.'),
    capabilities: [a('ملاحظات', 'Notes'), a('مهام', 'Tasks'), a('دفاتر', 'Notebooks')],
    auth: a('تفويض OAuth عبر متصفحك', 'OAuth in your browser'), authDetail: a('تسجيل ديناميكي للعميل عبر accounts.evernote.com بنطاقات read وcreate وwrite وdelete.', 'Dynamic client registration via accounts.evernote.com with read, create, write and delete.'),
    authKind: 'oauth-dcr', scopes: 'read create write delete', docsUrl: 'https://dev.evernote.com', exampleTools: ['create_note', 'edit_note', 'create_task', 'create_notebook'], accent: '#00a82d'
  },
  {
    id: 'meistertask', name: a('MeisterTask', 'MeisterTask'), category: CATEGORIES[4], url: 'https://mcp.meistertask.com/mcp',
    description: a('المهام والمشاريع والقوائم والتسميات في MeisterTask.', 'Tasks, projects, checklists and labels in MeisterTask.'),
    capabilities: [a('مهام', 'Tasks'), a('مشاريع', 'Projects'), a('قوائم', 'Checklists')],
    auth: a('تفويض MeisterTask يدوي', 'Manual MeisterTask authorization'), authDetail: a('الخادم لا يوفّر تسجيلًا ديناميكيًا؛ أدخل Client ID وClient Secret من Meister Accounts.', 'The server has no dynamic registration; enter Client ID and Secret from Meister Accounts.'),
    authKind: 'oauth-manual', scopes: 'meistertask openid', docsUrl: 'https://developers.meistertask.com', exampleTools: ['mt_checklists_create', 'mt_labels_create', 'mt_batch_execute'], accent: '#00b4d8'
  },
  {
    id: 'read_ai', name: a('Read AI', 'Read AI'), category: CATEGORIES[4], url: 'https://api.read.ai/mcp',
    description: a('محاضر الاجتماعات والتفريغ وتقاريرها.', 'Meeting transcripts, notes and shared reports.'),
    capabilities: [a('اجتماعات', 'Meetings'), a('تفريغ', 'Transcripts'), a('تقارير', 'Reports')],
    auth: a('تفويض OAuth عبر متصفحك', 'OAuth in your browser'), authDetail: a('تسجيل ديناميكي للعميل مع نطاقي mcp:execute وmeeting:read.', 'Dynamic client registration with mcp:execute and meeting:read.'),
    authKind: 'oauth-dcr', scopes: 'openid profile email offline_access mcp:execute meeting:read', docsUrl: 'https://www.read.ai/help', exampleTools: ['list_meetings', 'get_meeting_by_id', 'share_meeting_report'], accent: '#6c63ff'
  },
  {
    id: 'supersei_crm', name: a('Supersei CRM', 'Supersei CRM'), category: CATEGORIES[5], url: 'https://api.supersei.com/mcp',
    description: a('عملاء محتملون وواتساب وحملات وأتمتة مبيعات بأكثر من 190 أداة.', 'Leads, WhatsApp, campaigns and sales automation with 190+ tools.'),
    capabilities: [a('عملاء', 'Leads'), a('واتساب', 'WhatsApp'), a('حملات', 'Campaigns')],
    auth: a('تفويض OAuth أو مفتاح API', 'OAuth or API key'), authDetail: a('الخادم يقبل Bearer ilcrm_... أو تفويض OAuth بتسجيل ديناميكي. أدخل مفتاح API لبدء سريع.', 'The server accepts a Bearer ilcrm_... key or OAuth with dynamic registration. Paste an API key for a quick start.'),
    authKind: 'api-key', docsUrl: 'https://api.supersei.com', exampleTools: ['add_note', 'assign_lead', 'bulk_enroll_in_sequence'], accent: '#00d2a8'
  },
  {
    id: 'nutshell_crm', name: a('Nutshell CRM', 'Nutshell CRM'), category: CATEGORIES[5], url: 'https://app.nutshell.com/mcp',
    description: a('العملاء والصفقات والتقارير والأحداث في Nutshell.', 'Leads, deals, reports and events in Nutshell.'),
    capabilities: [a('عملاء', 'Leads'), a('صفقات', 'Deals'), a('تقارير', 'Reports')],
    auth: a('تفويض Nutshell يدوي', 'Manual Nutshell authorization'), authDetail: a('الخادم يعلن OAuth بنطاقي read وwrite لكن بيانات خادم التفويض غير متاحة آليًا؛ أدخل Client ID وClient Secret من Nutshell.', 'The server declares OAuth with read and write but its authorization metadata is not machine-readable; enter a Client ID and Secret from Nutshell.'),
    authKind: 'oauth-manual', scopes: 'read write', docsUrl: 'https://www.nutshell.com/api', exampleTools: ['nutshell_leads_report', 'nutshell_list_entity', 'nutshell_events'], accent: '#f39c12'
  },
  {
    id: 'mychatbot', name: a('MyChatBot', 'MyChatBot'), category: CATEGORIES[5], url: 'https://connector.mychatbot.app/mcp',
    description: a('بناء مساعد مبيعات وقاعدة معرفة وويدجت للموقع وقبول الطلبات.', 'Build a sales assistant, knowledge base and website widget with order taking.'),
    capabilities: [a('مساعد', 'Assistant'), a('ويدجت', 'Widget'), a('طلبات', 'Orders')],
    auth: a('تفويض OAuth عبر متصفحك', 'OAuth in your browser'), authDetail: a('تسجيل ديناميكي للعميل بنطاق sales-management.', 'Dynamic client registration with the sales-management scope.'),
    authKind: 'oauth-dcr', scopes: 'sales-management', docsUrl: 'https://mychatbot.app', exampleTools: ['build_assistant', 'create_website_widget', 'create_faq_knowledge_base', 'enable_order_taking'], accent: '#9b59b6'
  },
  {
    id: 'codewords', name: a('CodeWords', 'CodeWords'), category: CATEGORIES[6], url: 'https://runtime.codewords.ai/run/devx_mcp/mcp',
    description: a('بناء ونشر وكلاء وأتمتة وتشغيل كود وسجلات سير العمل.', 'Build and deploy agents and automations, run code and read workflow logs.'),
    capabilities: [a('وكلاء', 'Agents'), a('أتمتة', 'Automation'), a('سجلات', 'Logs')],
    auth: a('تفويض OAuth عبر متصفحك', 'OAuth in your browser'), authDetail: a('تسجيل ديناميكي للعميل عبر codewords.agemo.ai بنطاقي api:read وapi:write.', 'Dynamic client registration via codewords.agemo.ai with api:read and api:write.'),
    authKind: 'oauth-dcr', scopes: 'api:read api:write', docsUrl: 'https://codewords.ai/docs', exampleTools: ['deploy_service', 'run_code', 'search_templates', 'get_workflow_logs'], accent: '#2d3436'
  },
  {
    id: 'exa', name: a('Exa', 'Exa'), category: CATEGORIES[6], url: 'https://mcp.exa.ai/mcp',
    description: a('بحث ويب وسياق توثيق الكود وبحث متعدد الخطوات.', 'Web search, code documentation context and multi-step research.'),
    capabilities: [a('بحث ويب', 'Web search'), a('توثيق الكود', 'Code docs'), a('بحث عميق', 'Deep research')],
    auth: a('مفتاح API اختياري', 'Optional API key'), authDetail: a('الخادم يستجيب بدون توثيق؛ أضف مفتاح Exa لتوسيع الحدود.', 'The server responds without auth; add an Exa key for higher limits.'),
    authKind: 'api-key', optionalToken: true, docsUrl: 'https://docs.exa.ai', exampleTools: ['web_search_exa', 'get_code_context_exa'], accent: '#e17055'
  },
  {
    id: 'cloudflare', name: a('Cloudflare', 'Cloudflare'), category: CATEGORIES[6], url: 'https://bindings.mcp.cloudflare.com/mcp',
    description: a('Workers وKV والتخزين وحسابات Cloudflare.', 'Workers, KV, storage and Cloudflare accounts.'),
    capabilities: [a('Workers', 'Workers'), a('KV', 'KV'), a('الحسابات', 'Accounts')],
    auth: a('تفويض OAuth عبر متصفحك', 'OAuth in your browser'), authDetail: a('تسجيل ديناميكي للعميل عبر bindings.mcp.cloudflare.com.', 'Dynamic client registration via bindings.mcp.cloudflare.com.'),
    authKind: 'oauth-dcr', docsUrl: 'https://developers.cloudflare.com/agents', exampleTools: ['workers_list', 'kv_namespace_create', 'accounts_list'], accent: '#f6821f'
  },
  {
    id: 'huggingface', name: a('Hugging Face', 'Hugging Face'), category: CATEGORIES[6], url: 'https://huggingface.co/mcp',
    description: a('النماذج والبيانات والمساحات على Hugging Face.', 'Models, datasets and Spaces on Hugging Face.'),
    capabilities: [a('نماذج', 'Models'), a('بيانات', 'Datasets'), a('Spaces', 'Spaces')],
    auth: a('توكن اختياري', 'Optional token'), authDetail: a('الخادم يعمل للقراءة العامة؛ أضف توكن Hugging Face للعمليات الخاصة.', 'The server works for public reads; add a Hugging Face token for private operations.'),
    authKind: 'api-key', optionalToken: true, docsUrl: 'https://huggingface.co/docs/hub/mcp', exampleTools: ['hf_fs', 'hf_whoami'], accent: '#ffd21e'
  },
  {
    id: 'fiverr', name: a('Fiverr', 'Fiverr'), category: CATEGORIES[6], url: 'https://mcp.fiverr.com/mcp',
    description: a('البحث عن مستقلين وخدمات Fiverr وتقييمهم وتحديد نطاق العمل.', 'Find, vet and scope Fiverr freelancers and services.'),
    capabilities: [a('مستقلون', 'Freelancers'), a('خدمات', 'Services'), a('تقييم', 'Vetting')],
    auth: a('مفتوح للبحث', 'Open for search'), authDetail: a('الخادم يسمح initialize وtools/list بدون توثيق للبحث والتقييم.', 'The server allows initialize and tools/list without auth for search and vetting.'),
    authKind: 'none', docsUrl: 'https://www.fiverr.com/mcp', exampleTools: ['search_freelancers', 'get_gig_details'], accent: '#1dbf73'
  }
]
