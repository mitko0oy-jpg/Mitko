// Генерирано от scripts/master-catalog.mjs – не пипай на ръка. Списъкът с API-то за инструмента api_endpoints на мастър достъпа.
export const CATALOG: { fn: string; paths: string[]; schedule?: string; about: string; routes: string[] }[] = [
 {
  "fn": "acc",
  "paths": [
   "/api/acc",
   "/api/acc/*"
  ],
  "about": "Счетоводство (само собственикът): печалба, продажби, разходи, банка, НАП файлове и писмото до счетоводителката, настройки, импорт.",
  "routes": [
   "/api/acc/bank",
   "/api/acc/bank/:x",
   "/api/acc/bank/:x/expense",
   "/api/acc/closing",
   "/api/acc/entries",
   "/api/acc/entries/:x",
   "/api/acc/entries/:x/delete",
   "/api/acc/foreign-limits",
   "/api/acc/freight",
   "/api/acc/import",
   "/api/acc/nap",
   "/api/acc/nap/csv",
   "/api/acc/nap/document",
   "/api/acc/nap/letter",
   "/api/acc/nap/send",
   "/api/acc/nap/xml",
   "/api/acc/profit",
   "/api/acc/report",
   "/api/acc/sales",
   "/api/acc/settings"
  ]
 },
 {
  "fn": "ads",
  "paths": [
   "/api/ads",
   "/api/ads/*"
  ],
  "about": "",
  "routes": [
   "/api/ads",
   "/api/ads/adset",
   "/api/ads/analyze",
   "/api/ads/auto",
   "/api/ads/auto/control",
   "/api/ads/auto/kick",
   "/api/ads/auto/kie",
   "/api/ads/auto/kie-credits",
   "/api/ads/auto/kie-off",
   "/api/ads/auto/lib",
   "/api/ads/auto/lib-off",
   "/api/ads/auto/light",
   "/api/ads/auto/market-import",
   "/api/ads/auto/memory",
   "/api/ads/auto/plan",
   "/api/ads/auto/run",
   "/api/ads/auto/scan",
   "/api/ads/auto/settings",
   "/api/ads/capi",
   "/api/ads/capi/:x",
   "/api/ads/connect",
   "/api/ads/disconnect",
   "/api/ads/do",
   "/api/ads/drafts",
   "/api/ads/drafts/:x/delete",
   "/api/ads/drafts/:x/launch",
   "/api/ads/ideas",
   "/api/ads/ideas/:id/banner",
   "/api/ads/ideas/:x/again",
   "/api/ads/ideas/:x/approve",
   "/api/ads/ideas/:x/banner",
   "/api/ads/ideas/:x/edit",
   "/api/ads/ideas/:x/generate",
   "/api/ads/ideas/:x/reject",
   "/api/ads/log",
   "/api/ads/lp",
   "/api/ads/lp/analyze",
   "/api/ads/lp/light",
   "/api/ads/lp/pages/:x/base-remove",
   "/api/ads/lp/pages/:x/pause",
   "/api/ads/lp/pages/:x/resnap",
   "/api/ads/lp/run",
   "/api/ads/lp/settings",
   "/api/ads/lp/tests/:x/approve",
   "/api/ads/lp/tests/:x/edit",
   "/api/ads/lp/tests/:x/regen",
   "/api/ads/lp/tests/:x/reject",
   "/api/ads/lp/tests/:x/stop",
   "/api/ads/lp/tests/:x/win",
   "/api/ads/notes",
   "/api/ads/nova",
   "/api/ads/preview",
   "/api/ads/profit",
   "/api/ads/profit/settings",
   "/api/ads/proposals",
   "/api/ads/proposals/:x/approve",
   "/api/ads/proposals/:x/reject",
   "/api/ads/proposals/all",
   "/api/ads/report",
   "/api/ads/run"
  ]
 },
 {
  "fn": "agent",
  "paths": [
   "/api/agent/*"
  ],
  "about": "API for the phone agent (Authorization: Bearer AGENT_TOKEN). See lib/agent.mts.",
  "routes": []
 },
 {
  "fn": "api-v1",
  "paths": [
   "/api/v1",
   "/api/v1/*"
  ],
  "about": "Публичното API за външни фирми (от 07.12.2026): с API ключ (Потребители → API ключове) една външна фирма – напр. кол център с своя система – чете поръчките на своите магазини и ги потвърждава, отказва, пише бележки и коригира клиента, доставката и продуктите. С правото waybill (от 15.12.2026) потвърждението може да пусне и товарителницата (за Google таблицата на кол центъра). Нищо друго: без SMS, статуси на ръка и другите магазини. Описанието за техния програмист е на /api-docs/.",
  "routes": []
 },
 {
  "fn": "apikeys",
  "paths": [
   "/api/apikeys",
   "/api/apikeys/*"
  ],
  "about": "Потребители → „API ключове“ (само собственикът): ключове за външни фирми, които четат и коригират поръчките на избраните магазини от своята система през /api/v1 (виж lib/apikeys.mts и /api-docs/).",
  "routes": [
   "/api/apikeys",
   "/api/apikeys/:x/change",
   "/api/apikeys/:x/revoke"
  ]
 },
 {
  "fn": "auth",
  "paths": [
   "/api/auth/*"
  ],
  "about": "Вход, изход, първи вход и кой е влязъл (GET /api/auth/me).",
  "routes": [
   "/api/auth",
   "/api/auth/:x",
   "/api/auth/logout",
   "/api/auth/me",
   "/api/auth/register"
  ]
 },
 {
  "fn": "bigarena",
  "paths": [
   "/api/bigarena",
   "/api/bigarena/*"
  ],
  "about": "BigArena в Куриери: токен за всеки магазин (криптиран, не се връща към браузъра). GET /api/bigarena – магазините и кой има токен (само последните 4 знака) POST /api/bigarena/token – { shop, token } (собственикът) POST /api/bigarena/remove – { shop, old? } (собственикът; old – само стария токен) POST /api/bigarena/run – „Обнови сега“",
  "routes": [
   "/api/bigarena",
   "/api/bigarena/remove",
   "/api/bigarena/run",
   "/api/bigarena/token"
  ]
 },
 {
  "fn": "blocked",
  "paths": [
   "/api/blocked",
   "/api/blocked/*"
  ],
  "about": "Блокирани клиенти: GET /api/blocked (the list; ?order=<id> – what can be blocked from that order), POST /api/blocked {items: [{kind: email|phone|name, value}]} or {order, kinds: [...]}, POST /api/blocked/remove {kind, value}.",
  "routes": [
   "/api/blocked",
   "/api/blocked/remove"
  ]
 },
 {
  "fn": "calls",
  "paths": [
   "/api/calls",
   "/api/calls/*"
  ],
  "about": "Кол център (/kol-centar/): the AI agents' calls and the SMS to customers. See lib/calls.mts.",
  "routes": [
   "/api/calls",
   "/api/calls/:x",
   "/api/calls/:x/audio",
   "/api/calls/:x/handled",
   "/api/calls/control",
   "/api/calls/history",
   "/api/calls/sms",
   "/api/calls/stats",
   "/api/calls/supervisor",
   "/api/calls/training"
  ]
 },
 {
  "fn": "chat",
  "paths": [
   "/api/chat/*"
  ],
  "about": "",
  "routes": [
   "/api/chat/c/:x",
   "/api/chat/c/:x/reply",
   "/api/chat/c/:x/status",
   "/api/chat/c/:x/translate",
   "/api/chat/list",
   "/api/chat/s",
   "/api/chat/settings/:x"
  ]
 },
 {
  "fn": "collect",
  "paths": [
   "/api/collect"
  ],
  "about": "",
  "routes": [
   "/api/collect"
  ]
 },
 {
  "fn": "companies",
  "paths": [
   "/api/companies",
   "/api/companies/*"
  ],
  "about": "",
  "routes": [
   "/api/companies",
   "/api/companies/:x"
  ]
 },
 {
  "fn": "confirm-link",
  "paths": [
   "/api/confirm-link",
   "/api/confirm-link/*"
  ],
  "about": "„Потвърждение с линк“ for the team: the settings, the link of one order (to paste in Viber or an SMS) and the reasons for refusals.",
  "routes": [
   "/api/confirm-link",
   "/api/confirm-link/order/:x"
  ]
 },
 {
  "fn": "confirm-page",
  "paths": [
   "/o/*"
  ],
  "about": "The page behind the customer's link: /o/<16 characters>. No login, no scripts, no analytics. GET only shows – mail programs and antivirus open links by themselves; the answer is a POST from the button.",
  "routes": []
 },
 {
  "fn": "customer-mails",
  "paths": [
   "/api/customer-mails"
  ],
  "about": "„Имейли до клиента“ за екипа: настройките на двете писма („Поръчката е изпратена“ и поканата за отзив), магазините с езика им, готовите текстове и числата за 30 дни. Променя само собственикът.",
  "routes": [
   "/api/customer-mails"
  ]
 },
 {
  "fn": "dot-bridge",
  "paths": [
   "/api/dot",
   "/dot/token",
   "/dot/mcp",
   "/.well-known/oauth-authorization-server",
   "/.well-known/oauth-protected-resource/dot/mcp",
   "/.well-known/oauth-protected-resource"
  ],
  "about": "Separate surface for ChatGPT. Never use the master or ordinary MCP link here.",
  "routes": [
   "/api/dot"
  ]
 },
 {
  "fn": "email-open",
  "paths": [
   "/e/*"
  ],
  "about": "Публично: картинка 1×1 в имейлите за незавършени поръчки (/e/<ключ>.gif). Когато пощата на клиента я зареди, се записва само кога писмото е отворено за първи път – без адрес, устройство и бисквитки. Отговорът е един и същ за всеки ключ, за да не казва дали такъв има.",
  "routes": []
 },
 {
  "fn": "hook",
  "paths": [
   "/api/hooks/*"
  ],
  "about": "ConvertBuilder webhooks: order_created / order_updated. The body is the whole order. Signed with HMAC-SHA512 of the raw body (header X-Webhook-Signature) using the secret we gave when registering.",
  "routes": []
 },
 {
  "fn": "interest",
  "paths": [
   "/api/interest"
  ],
  "about": "",
  "routes": [
   "/api/interest"
  ]
 },
 {
  "fn": "invoices",
  "paths": [
   "/api/invoices",
   "/api/invoices/*"
  ],
  "about": "Фактури, кредитни известия и проформи: списък, чернова от поръчка, издаване, PDF, изпращане по имейл, анулиране, настройки, Excel.",
  "routes": [
   "/api/invoices",
   "/api/invoices/:x/credit",
   "/api/invoices/:x/email",
   "/api/invoices/:x/pdfdl",
   "/api/invoices/:x/send",
   "/api/invoices/:x/void",
   "/api/invoices/draftpfId",
   "/api/invoices/export",
   "/api/invoices/proforma",
   "/api/invoices/settings"
  ]
 },
 {
  "fn": "jobs",
  "paths": [
   "/api/jobs/*"
  ],
  "about": "Background work (up to 15 minutes), started by sync-cron and track-cron (and the ads autopilot).",
  "routes": []
 },
 {
  "fn": "kasa",
  "paths": [
   "/api/kasa/*"
  ],
  "about": "„Чекаут настройки“ (като в Middleware) – падащото меню с офисите на Еконт и Спиди в касата на магазина, а за магазините в чужбина (BigArena) – офисите и автоматите на услугите на BigArena. GET /api/kasa/:shop – публично: настройките за скрипта /k.js (от сайта на магазина) GET /api/kasa/:shop/settings – настройките, линкът за връзка и кога скриптът е видян (вход) POST /api/kasa/:shop/settings – запис (собственикът на фирмата) GET /api/kasa/:shop/services – чужбина: услугите на BigArena с офиси/автомати за държавата на магазина (вход) GET /api/kasa/:shop/points – чужбина: колко точки ще излязат в касата с избраните услуги (вход)",
  "routes": [
   "/api/kasa",
   "/api/kasa/:x/points",
   "/api/kasa/:x/services",
   "/api/kasa/:x/settings"
  ]
 },
 {
  "fn": "klienti",
  "paths": [
   "/api/klienti",
   "/api/klienti/*"
  ],
  "about": "Клиенти: GET /api/klienti (list, filters, summary) and GET /api/klienti/<last 9 digits of the phone> (their orders).",
  "routes": [
   "/api/klienti",
   "/api/klienti/:x"
  ]
 },
 {
  "fn": "lab",
  "paths": [
   "/api/lab",
   "/api/lab/*"
  ],
  "about": "Лаборатория: /api/lab – идеите за нови продукти и книги, оценката им, новите идеи от Claude и тестовете („🚀 Създай“: продажбената страница + рекламите, на пауза до „▶ Пусни теста“). Четенето – собственик и служител; промените и заявките към Claude – само собственикът на фирмата.",
  "routes": [
   "/api/lab",
   "/api/lab/generate",
   "/api/lab/ideas",
   "/api/lab/ideas/:x",
   "/api/lab/ideas/:x/create",
   "/api/lab/ideas/:x/delete",
   "/api/lab/job",
   "/api/lab/kick",
   "/api/lab/meta",
   "/api/lab/settings",
   "/api/lab/tests/:x",
   "/api/lab/tests/:x/:x"
  ]
 },
 {
  "fn": "labp",
  "paths": [
   "/p/*",
   "/api/labp"
  ],
  "about": "Public, for the test pages of Лаборатория (lib/lab-test.mts, lib/lab-page.mts): GET /p/<адрес> – продажбената страница на теста (HTML), на адреса на OrderDesk или на домейна на държавата; GET /api/labp?ping=1 – „тук ли е OrderDesk“ (проверката на домейна при „Създай“); POST /api/labp {t:\"v\", s} – посещение (веднъж на таб, само докато тестът върви); POST /api/labp {t:\"o\", s, name, phone, city|email, qty, offers, consent, utm, fbc, fbp, vid} – предварителна поръчка. Само от същия адрес (Origin), лимит по IP.",
  "routes": [
   "/api/labp"
  ]
 },
 {
  "fn": "leads",
  "paths": [
   "/api/leads",
   "/api/leads/*"
  ],
  "about": "Unfinished orders for the team: list (tabs: open / ordered / hidden / all), hide, restore or link to an order, the cart stream, SMS and e-mail reminders (by hand and their automatic settings).",
  "routes": [
   "/api/leads",
   "/api/leads/:x",
   "/api/leads/email",
   "/api/leads/reminders",
   "/api/leads/stream"
  ]
 },
 {
  "fn": "live",
  "paths": [
   "/api/live"
  ],
  "about": "Сега в сайтовете: live visitors per shop, the open sessions and today's numbers.",
  "routes": [
   "/api/live"
  ]
 },
 {
  "fn": "lp",
  "paths": [
   "/api/lp",
   "/m/*"
  ],
  "about": "Public, for the shop pages (Лендинги, lib/landing.mts): GET /api/lp?h=<домейн>&p=<път>[&v=<преглед>] – какво да промени c.js на страницата (CDN ~1 мин); GET /m/<ключ> – снимките и клиповете за страниците (от базата; клипът – на части, както го иска Safari).",
  "routes": [
   "/api/lp"
  ]
 },
 {
  "fn": "manager-chat",
  "paths": [
   "/api/manager-chat"
  ],
  "about": "",
  "routes": [
   "/api/manager-chat"
  ]
 },
 {
  "fn": "manager-inbox",
  "paths": [
   "/api/manager-inbox"
  ],
  "about": "",
  "routes": [
   "/api/manager-inbox"
  ]
 },
 {
  "fn": "market-budgets",
  "paths": [
   "/api/market-budgets"
  ],
  "about": "",
  "routes": [
   "/api/market-budgets"
  ]
 },
 {
  "fn": "mcp",
  "paths": [
   "/mcp/*",
   "/api/mcp",
   "/api/mcp/*"
  ],
  "about": "",
  "routes": [
   "/api/mcp",
   "/api/mcp/master",
   "/api/mcp/master/log"
  ]
 },
 {
  "fn": "nekorekten",
  "paths": [
   "/api/nekorekten/*"
  ],
  "about": "nekorekten.com from the app: settings (owner), check a phone now, send a report about an order.",
  "routes": [
   "/api/nekorekten/check",
   "/api/nekorekten/report",
   "/api/nekorekten/settings"
  ]
 },
 {
  "fn": "nextlevel",
  "paths": [
   "/api/nextlevel",
   "/api/nextlevel/*"
  ],
  "about": "Next Level (фулфилмънтът за чужбина) в Куриери: връзка с App ID + Secret, състояние и „Обнови сега“.",
  "routes": [
   "/api/nextlevel",
   "/api/nextlevel/connect",
   "/api/nextlevel/disconnect",
   "/api/nextlevel/run"
  ]
 },
 {
  "fn": "offices",
  "paths": [
   "/api/offices/*"
  ],
  "about": "Public: the Econt and Speedy offices for the office picker on the shops' order forms (zdravets.eu …), and /api/offices/places – the towns and villages with their post codes for delivery to an address. Offices as [id, city, name, address] (with ?apt=1 also the automats, marked \"a\"). Public data, so any shop may read it; Netlify's CDN keeps the answer a day, so the function itself (and the courier API) runs rarely. /api/offices/ba/<shop> – a shop abroad: the offices and automats of its BigArena services in its country ([id, city, name, address, \"a\" | \"\", courier, post code]; BigArena wants its lists downloaded and kept, not asked from checkouts).",
  "routes": [
   "/api/offices",
   "/api/offices/ba",
   "/api/offices/places"
  ]
 },
 {
  "fn": "onboarding",
  "paths": [
   "/api/onboarding",
   "/api/onboarding/*"
  ],
  "about": "Setup is admin-only. All signed-in roles can ask for support. No external keys.",
  "routes": [
   "/api/onboarding",
   "/api/onboarding/entry",
   "/api/onboarding/guide",
   "/api/onboarding/support"
  ]
 },
 {
  "fn": "order-trace",
  "paths": [
   "/api/order-trace"
  ],
  "about": "",
  "routes": [
   "/api/order-trace"
  ]
 },
 {
  "fn": "orders",
  "paths": [
   "/api/orders",
   "/api/orders/*"
  ],
  "about": "Поръчките: списък с филтри (GET /api/orders), една поръчка (GET /api/orders/:id), действия по поръчка (POST /api/orders/:id/<действие>: confirm, unconfirm, note, edit, contact, stage, cancel-order, uncancel-order, archive, not-duplicate, ai-call, sms …), нова поръчка, Excel, запазени филтри, търсене на клиент, внос от Middleware.",
  "routes": [
   "/api/orders",
   "/api/orders/:x",
   "/api/orders/:x/:x",
   "/api/orders/:x/ai-call",
   "/api/orders/:x/cancel-order",
   "/api/orders/:x/confirm",
   "/api/orders/:x/contact",
   "/api/orders/:x/duplicate",
   "/api/orders/:x/edit",
   "/api/orders/:x/not-duplicate",
   "/api/orders/:x/note",
   "/api/orders/:x/refresh",
   "/api/orders/:x/reset",
   "/api/orders/:x/stage",
   "/api/orders/:x/uncancel-order",
   "/api/orders/archive-many",
   "/api/orders/customer",
   "/api/orders/export",
   "/api/orders/saved"
  ]
 },
 {
  "fn": "page-public",
  "paths": [
   "/s/*"
  ],
  "about": "Публично: пуснатата страница от „Страници“. /s/<адрес> – цялата страница; /s/<адрес>.js – същата страница като един ред за страница в магазина (ConvertBuilder), където са пикселът и касата. Без вход, без бисквитки, без скриптове в самата страница. Показва се само публикуваното (не черновата).",
  "routes": []
 },
 {
  "fn": "pages",
  "paths": [
   "/api/pages",
   "/api/pages/*"
  ],
  "about": "„Страници“ – конструкторът на продаващи страници за екипа: списъкът, новата страница (празна или с текстове от AI), редакторът (запази, преглед, версии, публикувай), снимките и асистентът.",
  "routes": [
   "/api/pages",
   "/api/pages/:x",
   "/api/pages/:x/archive",
   "/api/pages/:x/assist",
   "/api/pages/:x/confirm",
   "/api/pages/:x/kick",
   "/api/pages/:x/light",
   "/api/pages/:x/publish",
   "/api/pages/:x/rename",
   "/api/pages/:x/restore",
   "/api/pages/:x/save",
   "/api/pages/:x/unpublish",
   "/api/pages/:x/write",
   "/api/pages/pictures",
   "/api/pages/preview",
   "/api/pages/upload"
  ]
 },
 {
  "fn": "parcel-link",
  "paths": [
   "/t/*"
  ],
  "about": "",
  "routes": []
 },
 {
  "fn": "pat",
  "paths": [
   "/api/pat",
   "/api/pat/*"
  ],
  "about": "Път на клиента: how the orders got there (first and last visit, paid or not, the paths, by shop, when), and the shops' connection to Microsoft Clarity.",
  "routes": [
   "/api/pat",
   "/api/pat/clarity"
  ]
 },
 {
  "fn": "phone-check",
  "paths": [
   "/api/phone-check",
   "/api/phone-check/*"
  ],
  "about": "",
  "routes": [
   "/api/phone-check",
   "/api/phone-check/settings"
  ]
 },
 {
  "fn": "pickup-watch",
  "paths": [
   "/api/pickup-watch"
  ],
  "about": "",
  "routes": [
   "/api/pickup-watch"
  ]
 },
 {
  "fn": "plans",
  "paths": [
   "/api/plans"
  ],
  "about": "",
  "routes": [
   "/api/plans"
  ]
 },
 {
  "fn": "products",
  "paths": [
   "/api/products"
  ],
  "about": "Продуктите на магазините (за корекция и нова поръчка).",
  "routes": [
   "/api/products"
  ]
 },
 {
  "fn": "recovery",
  "paths": [
   "/api/recovery",
   "/api/recovery/*"
  ],
  "about": "Потвърждения на изоставени поръчки през Gmail. Само в сесията на собственика. Изпращане към BigArena само с изрично одобрение.",
  "routes": [
   "/api/recovery"
  ]
 },
 {
  "fn": "reklami",
  "paths": [
   "/api/reklami"
  ],
  "about": "Реклами: where the orders came from (channel, campaign, ad set, ad, landing page) and how many were really taken.",
  "routes": [
   "/api/reklami"
  ]
 },
 {
  "fn": "review-page",
  "paths": [
   "/r/*"
  ],
  "about": "Страницата за отзив зад линка от имейла: /r/<16 знака>. Без вход, без скриптове, без проследяване. GET само показва (пощите и антивирусите отварят линковете сами); отзивът е POST от бутона – веднъж на поръчка.",
  "routes": []
 },
 {
  "fn": "reviews",
  "paths": [
   "/api/reviews",
   "/api/reviews/*"
  ],
  "about": "Отзивите на клиентите за екипа: списъкът (по магазин, „искат внимание“, непрегледани), „Прегледано“ и скриване.",
  "routes": [
   "/api/reviews",
   "/api/reviews/:x/handled",
   "/api/reviews/:x/hide"
  ]
 },
 {
  "fn": "settings",
  "paths": [
   "/api/settings",
   "/api/settings/*"
  ],
  "about": "Общи настройки: обновяване и история на поръчките, webhooks, дублирани поръчки, SMS (токен, подател, шаблони, автоматични), товарителници (подател), автоматизация.",
  "routes": [
   "/api/settings",
   "/api/settings/courier",
   "/api/settings/duplicates",
   "/api/settings/history",
   "/api/settings/hooks",
   "/api/settings/sync",
   "/api/settings/track",
   "/api/settings/users",
   "/api/settings/users/change",
   "/api/settings/users/delete"
  ]
 },
 {
  "fn": "shops",
  "paths": [
   "/api/shops",
   "/api/shops/*"
  ],
  "about": "Магазините в ConvertBuilder: списък, нов, промяна (име, пазар, валута), спиране, теглене на поръчките.",
  "routes": [
   "/api/shops",
   "/api/shops/:x",
   "/api/shops/:x/sync"
  ]
 },
 {
  "fn": "sms",
  "paths": [
   "/api/sms/*"
  ],
  "about": "SMS към клиент по поръчка и пробен SMS (SMSAPI).",
  "routes": [
   "/api/sms/draft",
   "/api/sms/mobica-",
   "/api/sms/mobica-status",
   "/api/sms/send",
   "/api/sms/service-:x",
   "/api/sms/service-provider",
   "/api/sms/service-send",
   "/api/sms/service-status",
   "/api/sms/settings",
   "/api/sms/test"
  ]
 },
 {
  "fn": "speedy-transfer",
  "paths": [
   "/api/speedy-transfer"
  ],
  "about": "Запазване на поръчки за MySpeedy, проверка и свързване на потвърдената товарителница.",
  "routes": [
   "/api/speedy-transfer"
  ]
 },
 {
  "fn": "stats",
  "paths": [
   "/api/stats",
   "/api/stats/*"
  ],
  "about": "Таблото: обобщение, табло по период, звънчето (alerts).",
  "routes": [
   "/api/stats",
   "/api/stats/alerts",
   "/api/stats/markets",
   "/api/stats/summary"
  ]
 },
 {
  "fn": "stock",
  "paths": [
   "/api/stock",
   "/api/stock/*"
  ],
  "about": "Склад: продукти, доставни цени, броене, доставки, брак, връзки с продуктите от поръчките, Excel.",
  "routes": [
   "/api/stock",
   "/api/stock/:x",
   "/api/stock/:x/move",
   "/api/stock/export",
   "/api/stock/ignore",
   "/api/stock/link",
   "/api/stock/products"
  ]
 },
 {
  "fn": "supervisor-cron",
  "paths": [],
  "schedule": "15 17,18 * * *",
  "about": "",
  "routes": []
 },
 {
  "fn": "sync-cron",
  "paths": [],
  "schedule": "*/30 * * * *",
  "about": "Every 30 minutes: new and changed orders from the shops (plus history import when one is running). The work runs as a background job; only if that cannot start, a short run happens here (Netlify cuts a scheduled call off after ~15 s, cold start included).",
  "routes": []
 },
 {
  "fn": "track-cron",
  "paths": [],
  "schedule": "17 * * * *",
  "about": "Every hour: where is each parcel (Speedy, Econt), and which waybills Middleware made. The work runs as a background job; only if that cannot start, a short run happens here.",
  "routes": []
 },
 {
  "fn": "unsub",
  "paths": [
   "/api/unsub",
   "/u/*"
  ],
  "about": "The \"unsubscribe\" link in the reminder e-mails: no more reminders to this e-mail (or phone).",
  "routes": []
 },
 {
  "fn": "visual-review",
  "paths": [
   "/api/visual-review"
  ],
  "about": "",
  "routes": [
   "/api/visual-review"
  ]
 },
 {
  "fn": "waybills",
  "paths": [
   "/api/waybills/*"
  ],
  "about": "Товарителници Спиди и Еконт: цена, създаване, масово, етикети (PDF), анулиране, пренасочване, куриерите (достъп, изпращане), профили на подателя.",
  "routes": [
   "/api/waybills/cancel",
   "/api/waybills/clients",
   "/api/waybills/create",
   "/api/waybills/draft",
   "/api/waybills/label",
   "/api/waybills/offices",
   "/api/waybills/price",
   "/api/waybills/queue",
   "/api/waybills/recipient",
   "/api/waybills/recipients",
   "/api/waybills/redirect",
   "/api/waybills/settings"
  ]
 }
];
