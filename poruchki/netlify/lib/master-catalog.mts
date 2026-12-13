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
   "/api/acc/closing/director",
   "/api/acc/closing/excel",
   "/api/acc/closing/gmail",
   "/api/acc/closing/link",
   "/api/acc/closing/pdf",
   "/api/acc/closing/programs",
   "/api/acc/closing/remove",
   "/api/acc/closing/review",
   "/api/acc/closing/send",
   "/api/acc/closing/statement",
   "/api/acc/closing/status",
   "/api/acc/closing/upload",
   "/api/acc/entries",
   "/api/acc/entries/:x",
   "/api/acc/entries/:x/delete",
   "/api/acc/foreign-limits",
   "/api/acc/import",
   "/api/acc/nap",
   "/api/acc/nap/csv",
   "/api/acc/nap/letter",
   "/api/acc/nap/send",
   "/api/acc/nap/xml",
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
  "about": "Рекламен мениджър: /api/ads/* – връзката с Meta, целите и режимите, отчетът, действията, предложенията, новите реклами и AI анализът. Четенето – собственик и служител; промените – само собственикът на фирмата.",
  "routes": [
   "/api/ads",
   "/api/ads/adset",
   "/api/ads/analyze",
   "/api/ads/auto",
   "/api/ads/auto/kick",
   "/api/ads/auto/kie",
   "/api/ads/auto/kie-credits",
   "/api/ads/auto/kie-off",
   "/api/ads/auto/lib",
   "/api/ads/auto/lib-off",
   "/api/ads/auto/light",
   "/api/ads/auto/market-import",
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
   "/api/ads/proposals/:x/approve",
   "/api/ads/proposals/:x/reject",
   "/api/ads/proposals/all",
   "/api/ads/report",
   "/api/ads/run",
   "/api/ads/settings",
   "/api/ads/sync",
   "/api/ads/texts"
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
  "about": "Публичното API за външни фирми (от 07.12.2026): с API ключ (Потребители → API ключове) една външна фирма – напр. кол център с своя система – чете поръчките на своите магазини и ги потвърждава, отказва, пише бележки и коригира клиента, доставката и продуктите. Нищо друго: без товарителници, SMS, статуси на ръка и другите магазини. Описанието за техния програмист е на /api-docs/.",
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
   "/api/auth/me"
  ]
 },
 {
  "fn": "bigarena",
  "paths": [
   "/api/bigarena",
   "/api/bigarena/*"
  ],
  "about": "BigArena в Куриери: токен за всеки магазин (криптиран, не се връща към браузъра). GET /api/bigarena – магазините и кой има токен (само последните 4 знака) POST /api/bigarena/token – { shop, token } (собственикът) POST /api/bigarena/remove – { shop } (собственикът) POST /api/bigarena/run – „Обнови сега“",
  "routes": [
   "/api/bigarena",
   "/api/bigarena/remove",
   "/api/bigarena/run",
   "/api/bigarena/token"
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
   "/api/calls/history",
   "/api/calls/sms",
   "/api/calls/stats"
  ]
 },
 {
  "fn": "chat",
  "paths": [
   "/api/chat/*"
  ],
  "about": "Чат на сайта на магазина. Публично (скриптът /chat.js от сайта на магазина; приема само от домейна на магазина, или от OrderDesk за проба): GET /api/chat/s/:shop – настройките за балончето (нищо тайно) GET /api/chat/s/:shop/m?sid=&after=N – съобщенията след N-тото (историята и отговорите на човек) POST /api/chat/s/:shop – {sid, text, page} като text/plain (без preflight) → новите съобщения За екипа (вход): GET /api/chat/list?tab=human|all|done&shop= – разговорите, броевете и магазините с настройките им GET /api/chat/c/:id – един разговор (отбелязва се като видян) POST /api/chat/c/:id/translate – съобщенията на клиента и асистента на български (пазят се като bg) POST /api/chat/c/:id/reply {text} – отговор от човек POST /api/chat/c/:id/status {status} – bot / human / done GET|POST /api/chat/settings/:shop – настройките на магазина (запис – само собственикът на фирмата)",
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
  "about": "Public: what a customer typed in a shop's order form (sent by /c.js on the shop pages). Plain text body (no preflight), accepted only from the shops' own domains, rate-limited per IP.",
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
  "about": "Companies on the platform (only the platform owner): who uses it, without their orders. GET /api/companies – list (name, people, shops) POST /api/companies – new company with its first owner { name, userName, email, password } POST /api/companies/:id – rename { name } or switch off { archived: true|false }",
  "routes": [
   "/api/companies",
   "/api/companies/:x"
  ]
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
   "/api/leads/streamshop"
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
  "fn": "mcp",
  "paths": [
   "/mcp/*",
   "/api/mcp"
  ],
  "about": "Връзка с Claude: the MCP server at /mcp/<company>.<token> (read only), and its settings at /api/mcp (owner only).",
  "routes": [
   "/api/mcp"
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
  "about": "AI асистент за настройка. Само за администратор с активна сесия в OrderDesk. Достъпът чрез външни ключове е изключен.",
  "routes": [
   "/api/onboarding",
   "/api/onboarding/entry"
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
   "/api/sms/send",
   "/api/sms/settings",
   "/api/sms/test"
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
   "/api/waybills/redirect",
   "/api/waybills/settings"
  ]
 }
];
