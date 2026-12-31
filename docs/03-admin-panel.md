# Admin Console

## 17.12.2026: a simpler admin (owner's request)

The owner: little text, numbers that show at a glance what is good and what is bad. Mockups:
`docs/reports/admin-simplify-2026-12-17/mockups.html`, before and after shots beside it in `shots/`.

- **Menu** (`app/adminNavigation.ts`): Аналитика, Мотивация фармацевтов (Промо-кампании, Начисления, Финансы / выплаты),
  Обучение, Экраны и кассы (Управление экранами, Интернет-заказы), Мерчендайзинг (always shown inactive,
  «Не подключено»), Управление. The ⌘K search builds from the same list.
- **Removed pages**: «Сверка чеков» (receipts are checked automatically; the queue was empty), «Фармацевты» with
  «Добавить фармацевта», ЛК credentials and the Excel registry, «Сеть аптек», «Витрина / Каталог», «AI-экзаменация»,
  and the month picker in the header (nothing read it). Their routes redirect (list below). The backend endpoints stay.
- **Обучение** is three tabs (`app/trainingNavigation.tsx`, `features/lms`):
  - «Курсы» (`CourseCards.tsx`): a program is the course's settings now, no separate «Программы» tab. One card per
    course: status, lessons, minutes, bonus, the share of assigned pharmacists who passed it as a big number with a bar,
    certificates and the week's new ones; buttons Уроки, Настройки, Назначить, or «Открыть фармацевтам» for a course
    without a program (creates the program with this course). Archived courses sit behind «Архив · N».
  - «Отчёты» (`report/TrainingReport.tsx`, INK-705, 22.12.2026): one course or «Кто пользуется ePharm», a period, the
    groups (passed, began and did not finish, did not begin), ready tables or own columns and sheets, cities and legal
    entities, a preview of the file and Excel. The last own table is kept in this browser. Since
    31.12.2026 (INK-992) «Кто отвечает за аптеку и где она» (Дивизион, ДД, МАС, Город) is always on the page; the ready
    tables have ДД, МАС and the city, except «Отчёт производителю». Server: `docs/02-backend.md`.
  - «Сертификаты» (`CertificatesSearch.tsx`): one search over number, pharmacist, course and issue date (every word must
    match, ё = е), course and period filters, column sorting (on, reversed, off), 25 per page; cards on a phone.
  - Removed: dashboard, «Назначения», offline events, attendance, results and exams, training analytics, training
    settings, AI exam. Old `?tab=` links open «Курсы».
- Test courses were deleted from prod on 18.12.2026 with the owner's consent (backup
  `C:\Users\grigo\epharm-backups\epharm-training-test-data-2026-12-18.tsv`); three courses remain: Петровакс,
  Пожарная безопасность, Как работает ePharm.

## 09.12.2026: the pharmacist cabinet installs on the phone (PWA, INK-444)

Owner: everything goes through the browser, the pharmacist puts the cabinet on the phone's home screen.

- `public/learn.webmanifest` (scope and start `/learn`, standalone, teal `#07877F`), icons in `public/pwa/`
  (192, 512, maskable 512, `apple-touch-icon` 180; source `pwa/icon.svg`, the receipt glyph of `layout/Logo.tsx`).
- `public/learn-sw.js`, scope `/learn` only: pages always from the network, without a connection
  `pwa/offline.html`. No API, media or personal data is cached. The admin console is never controlled.
- `features/learner/pwa.ts`: `useLearnerPwa()` in `LearnerLayout` adds the manifest and Apple tags only while a
  `/learn` page is open (the admin shares `index.html`) and registers the worker in a production build.
- `InstallAppCard` on the cabinet home: Chromium browsers get «Установить» (the deferred `beforeinstallprompt`);
  iPhone/iPad get «В Safari нажмите «Поделиться», затем «На экран Домой»». Hidden in the installed app, after
  installing and after «Не сейчас» (`localStorage epharm.learner.install.dismissed`).
- Chrome shows its own install dialog only with a worker that has a real `fetch` handler; the menu install works
  without it. Checked on the production build: `Page.getInstallabilityErrors` empty, worker controls `/learn`, not
  `/login`.

## 26.11.2026: tables fill their cards, «?» tips, campaign page in two groups

**Tables** (`index.css`, `ui/TableScroll`). The shared rule `.admin-console main table` no longer sets `display: block`.
That rule made the rows of every table an anonymous table that shrank to its content, so a table ended at 46 to 97% of
its card at 1440 px and 32 to 98% at 1920 px (analytics journal, media plans, ledger, payouts, courses, results, certificates, storefront, orders, coverage,
access). A table is a real table again (`width: 100%`); a wide one scrolls inside its wrapper, `TableScroll` or any
`overflow-x-auto` parent, never the page. `TableScroll` now also wraps the two tables that had no scroll box (Reconcile,
training analytics). `ui/TableScroll.test.tsx` reads `index.css` and fails if the block rule comes back. `Metric` keeps a
figure on one line (the note drops under it), `SectionCard`, `PageHeader` and the `Tabs` strip wrap their action row on a phone; fixed-column grids of
figures became two by two (Lift, AI exam, Reconcile, training, ledger, pharmacy card). On a phone a product name wraps
(`max-sm:line-clamp-2`, `sm:truncate` keeps the one-line ellipsis from 640 px) in the Rules rows, which now stand one product
under the other, and in the campaign product cards; the fulfillment links form and list stack in one column.

**«?» tips** (`ui/HelpTip`). A small button named «Что это? <topic>». A mouse hover or a tap opens a bubble, Escape or a press
outside closes it, Tab away closes it; the text is also the button's accessible description, so a screen reader reads it
without opening anything. The bubble is a fixed layer on `<body>` kept inside the screen (also at 375 px). `PageHeader`,
`SectionCard`, `Metric` and `Field` take `help`; `Field` puts the "?" beside its label, outside it, so a click never reaches the
input and the input keeps its name. Texts are `help.*` in `i18n/dict.ts` (ru and kk, one to three plain sentences, each checked
against the code); the training and media plan pages have no kk, so their texts are Russian literals. Where they stand:
analytics journal and its five figures, promo list (page, «Освоено», «Сумма ограниченных бюджетов»), campaign page (prepared
changes, budget with «Без лимита», bonus, goal, replacements, add-ons), Rules, training header and the «Только просмотр» chip
(also in the AI exam), media plans header. The bonus is paid for every sale of a promo product however it was sold; replacements
and add-ons only show the till tip that reminds the pharmacist, and the texts say so.

**Campaign card** (`features/promo/PromoPage`). The «Бюджет» label stands above its value; the spent amount and the limit
(or «Без лимита бюджета») wrap only between each other, never inside a number. «Открыть подробности» is never cut, the KPI line
takes two lines. A campaign with no photo of its own takes the product picture from the catalogue (`useStorefrontProduct`, the
same source as the campaign page); with none at all the card shows a neutral block with the product name, not a made-up
image. The four figures go two by two on a phone.

**Campaign page** (`features/promo/PromoDetailPage`, `CreatePromoModal`, `ui/Disclosure`). Fields are grouped, none removed,
validation and the save request are the same: «Главное» (name, brand, product, price, bonus, dates, budget; status and network
size on top) is always open; «Дополнительно» (barcode, iPartID, period, KPI, cover colour, own photo and gallery, own description
and characteristics) is folded and says in one line what is inside; a server error on save opens it. Replacements, add-ons and the
goal stay in their own card. The columns stack on a phone (the summary column first), the pairs of fields stack under 640 px, the
identifier in the side card wraps and has a «Копировать» button. In the create modal the dates moved out of the folded settings.
There is no tier editor in the form (`tiers` is a legacy field filled by the server).

**Term.** The admin says «Допродажа» (plural «Допродажи») for what the code calls `crosssell` / `crossSells`; the wire values,
enum names and query parameters are unchanged. «Замена» stays.

## 26.11.2026: «ИИН указали сами» and where an IIN and a name came from

**Pharmacists page** (`features/pharmacists`). The button «ИИН указали сами (N)», N = open claims, beside «Продавцы
Standard-N» opens `IdentityClaimsModal`. Same gate as the seller mappings (`canManageStandardNMappings`: `SYSTEM_ADMIN`
and `HQ_HEAD` of non-managed accounts; the three routes are NOT_READY in `unified-admin-routes.json`). Tabs: «Ждут
решения», «Расхождения» (a claim the Standard-N directory contradicted in the last 30 days), «Решённые». A row shows the
kind (IIN and name from a till, or a name from the cabinet), the Standard-N user with its name as the till reported it,
the typed IIN (masked, «Показать ИИН» shows it) and name, the pharmacy and what to look at (`conflicts`: the IIN of
another card, the same IIN in another claim or in the directory, an existing mapping, the other IIN the directory
brought). «Подтвердить» asks one question that carries the full IIN, the name, the pharmacy and every flag, then sends
exactly what was shown; «Отклонить» needs a reason, which the pharmacist reads at the till or in the cabinet. Strings are
in `i18n/identityClaimsDict.ts` (ru and kk, the same keys); data hooks in `lib/queries/identityClaims.ts`.

**Source of the IIN and the name.** The roster shows a line under the pharmacist's name: «ИИН и ФИО: из Стандарт-Н»,
«... указал(а) сам(а), подтверждено» (green), «... при регистрации» or «... внесено в офисе» (`IdentitySourceNote`,
`PharmacistDto.iinSource` and `nameSource`; an older backend shows nothing). A name changed by hand in the roster becomes
«внесено в офисе», and the directory no longer rewrites it. The cabinet profile shows the same sources and, for a card
whose name has fewer than two words, a field «Укажите ФИО полностью» (`features/learner/IdentityNameClaim.tsx`).

## 26.11.2026: course reminders, notices to people at a till, «Сейчас за кассой»

**Screens** → «Уведомления на кассах» (`TillMessagesPanel`, HQ only). The audience is «Всем фармацевтам», «Аптекам»,
«Сотрудникам» or «Не прошли курс»; under it a switch «Только тем, кто сейчас за кассой» works with any of them. The
button «Напомнить о курсе» at the top does it in one click: it takes the course that most people have not finished,
chooses «Не прошли курс», switches «только за кассой» on and puts «Пройдите курс «…» до ДД.ММ: Мой кабинет → Обучение»
into the text (the date only when every open task has the same due day and it is not past); the owner can change the
text, the course or the switch, and a text he has edited is not overwritten when the course changes. «Сотрудникам» has a
search (`PharmacistSearchPicker`) by surname, name, patronymic, phone digits, IIN, pharmacy or address, several people or
one; each result shows whether the person is at a till now or when they were. Before sending, the server counts
(`AudiencePreview`, `POST /api/admin/posm-messages/preview`): «Получат: 37. Сейчас за кассой: 21.» with the first names
when the people are chosen at sending; with nobody to send to the button asks nothing and says why. The list of sent
notices names the course and «только тем, кто был за кассой при отправке» and keeps the seen and closed counters.

**Screens** → «Сейчас за кассой» (`AtTillPanel`, HQ only, `?tab=attill`): the number of pharmacists at a till now, a
refresh button, a search (any part of the name, phone digits, IIN, pharmacy) and a pharmacy filter, then a table (cards
on a phone) with the person, the pharmacy of the till, the till, since when and when the till last named them. The page
updates itself once a minute. A person from another pharmacy shows where they belong.

**Pharmacists**: the activity column of the roster shows «за кассой сейчас» or «был за кассой 26.11 14:05»
(`TillSeenBadge`); nothing for a person no till has named. Strings are in `i18n/dict.ts` (`msg.*`, `att.*`, `phc.*`,
ru and kk). Hooks: `lib/queries/posmMessages.ts`, `lib/queries/atTill.ts`. Tests: `TillMessagesPanel.test.tsx`,
`AtTillPanel.test.tsx`, `atTillFormat.test.ts`, `tillMessages.test.ts`, `ScreensPage.test.tsx`,
`PharmacistsPage.test.tsx`.

## 26.11.2026: analytics start, course preview, payouts in development

**Analytics** (`features/dashboard`). The page opens with «Фармацевты в ePharm» (`PharmacistsUsage`): pharmacists in
the system (everyone except blocked), how many worked with ePharm today and in the last 7 days with their shares, and
two daily charts since the launch (people, and their share of the system). It reads the same query as the pharmacists
«Покрытие» tab (`usePharmacistCoverage`, `GET /api/admin/pharmacists/coverage`), so the numbers and the rule are one:
«worked» is a sale the till attributed, a tip shown or a cabinet sign-in. The page asks for 366 days (the server's
limit, was 120) and drops the leading days with nobody in the system (`sinceLaunch`), so the chart starts at the first
pharmacist. Each day carries `active1d` and `coverage1dPct` and the response `activeToday` and `coverageTodayPct`
(`CoverageMath` in `PharmacistActivityService`, unit-tested without a database); an older backend lacks them and the
page shows «нет данных» for today and charts only the 7-day line. The share of a past day is counted against the
roster the system had that day, so people brought in later (for example from the Standard-N directory) raise the
denominator only from the day they joined, the same as in «Покрытие». «Скачать график» draws both on-screen SVG
charts, the period and the figures into one PNG (`chartPng.ts`). «Динамика
принятых рекомендаций» (Pilot vs Control) and «Карта активности» were empty placeholders and are removed.

**Course preview** (`features/lms/CoursePreview`, `features/learner/course/CoursePreviewScreen`). The course drawer
has the tab «Как видит фармацевт» (the first one for roles that can edit nothing, e.g. HQ_HEAD; editors start on the
lessons tab). The cabinet's own `LessonPage` runs with `preview`: nothing is saved or sent, no lesson is locked, the
video is unrestricted, the text does not wait for its reading time, a test is graded in the browser by the server's
rule (`gradePreviewTest`), a live lesson is a card. The path is the cabinet's `CoursePath`. The phone is an iframe
with `srcdoc` that carries the page's stylesheets and a React portal into it (`PhoneFrame`): Tailwind's `sm:` and
`lg:` follow the frame's width, so the layout is the phone's. The frame is `sandbox` (same origin, no scripts of its
own) and, being `srcdoc`, is not blocked by the admin's `X-Frame-Options: DENY` / `frame-ancestors 'none'`. The
preview chunk loads on the first open of the tab and only the open lesson loads media. The lessons tab shows one line
per lesson (video, text length, questions) instead of a player and raw text.

**Payouts.** «Финансы / выплаты» shows «Функционал выплат находится в разработке» at the top; «Сформировать выплату»
and «Утвердить выплату» are disabled with the reason as a tooltip (`PAYOUTS_ENABLED` in `FinancePage`), reading the
batches and the Excel report stay. The cabinet profile shows the same notice in place of the card-linking text. Only
the screens changed: `POST /api/admin/payouts/generate`, `/approve` and the cron on the 1st and 16th are as they were.

## Explicit unlimited campaign budget — candidate 2026-11-16

Campaign detail offers “Без лимита” only with fresh server-confirmed financial
permission. Enabling requires confirmation, then the usual prepare/review/apply
flow; checking the box alone does not change the published campaign. The selected
mode is retained when other fields are edited, including an existing prepared draft.
Creation remains capped by default. Unlimited cards and rows show actual spending
and an explicit unlimited label, never a fictitious remaining amount or percentage.
Mixed summaries total finite caps separately and count unlimited campaigns.
Returning to a finite cap below already committed spending is rejected by the server.
The mode is per campaign, not a global setting or automatic activation of zero caps.

## Sales display correction — 2026-11-16

The dashboard summary and paginated journal both refresh every 15 seconds while
the screen is active. The conversion KPI explicitly counts recommendations with
a sale, not all cash-register receipts. Refund rows use the explicit optional
`receiptStatus=refund` field and a separate amber label; legacy responses remain
compatible. The UI does not infer refunds from product names or change amount signs.

The pharmacist registry and detail now read `receipts30d` from captured receipts,
not the stale profile counter. One grouped query serves the visible list. Only the
saved internal seller ID and current pharmacy match; refunds and future/out-of-window
receipts are excluded. Existing financial masking still returns unavailable rather
than a fabricated zero. Raw/unmapped cashiers remain visible in the dashboard
journal but are not silently attached to a person or credited with a bonus.

## Seller attribution repair candidate — 2026-11-16

The Standard-N mappings action requires a freshly confirmed LEGACY access profile
and HQ_HEAD/SYSTEM_ADMIN role. MANAGED, unknown and failed access profiles do not
show or mount the mapping dialog; server NOT_READY restrictions remain unchanged.
This is not a grant of mapping permissions to managed accounts.

HQ → Pharmacists → Standard-N sellers now distinguishes missing native USER_ID,
missing names/accounts, inactive recipients and source conflicts. Different observed
names under one USER_ID warn about shared/reused accounts. The displayed name is the
last observation, not an alphabetical maximum. A blank USER_ID is diagnostic-only.
HQ must explicitly select and confirm an active same-pharmacy person; stale candidates
cannot be submitted. No historical reassignment or payment occurs on confirmation.
An empty queue does not claim complete fleet attribution. Connected registers show
native context health separately from RPS login; `resolved` is not a financial identity
proof. Old clients without the field show unknown, not successful source verification.

## Registration, analytics and pharmacy computers — candidate 2026-11-16

Authenticated learner requests and mutations are bound to the originating page/session.
Logout, account replacement or unmount prevents late responses from restoring another
learner's assignment, overview, error or navigation, and stops refresh-driven retries
and follow-up reads from that obsolete session. Current-session errors remain visible.
This does not cancel a mutation already accepted by the server, alter saved progress,
or change the SMS-free initial RPS registration and verified recovery flows.

The separate `/learn` login is one form since 25.11.2026: «ИИН или номер телефона» and a
password (`login-identifier.ts`: twelve digits are an IIN, sent as the old `{iin, password}`;
a Kazakhstan number goes as `{phone: "+7XXXXXXXXXX"}`). Changing the login, navigation or
unmount cancels an outstanding sign-in; a response from the previous identity cannot persist
tokens or replace the current form. Failed requests keep what was typed; nothing is resubmitted
automatically. The cabinet has no SMS activation, registration or reset: a hint sends the
pharmacist to the till (ePharm icon by the clock, then «Мой профиль»). Since 17.12.2026 a typed
login that is neither an IIN nor a phone, or a password under four characters, is named under the
field after the pharmacist leaves it.

The pharmacy network shows three independent counters on desktop and mobile:
inventory PCs (`inventoryDeviceCount`), registered POSM device identities, and devices
with a fresh heartbeat. Unknown inventory is "Не сверено", not zero. The inventory
source and observation timestamp are shown separately from server heartbeat freshness.
An old backend lacking counters displays an unavailable state. These counters do not
assert physical installations or use fuzzy AnyDesk/address matching.

Analytics keeps loading, failure, real zero and stale previous data distinct. Monetary
offer values are labelled as offered/accepted product prices, not paid receipt revenue;
approved statement totals are not proof of bank transfers. Missing sale duration is
unknown, while an actual zero-second duration is valid. The journal's rolling window
is explicit and is not silently presented as the selected calendar month. Unimplemented
time-series charts are labelled unavailable, not "no activity". Changing report context
cancels the previous export without leaving its button stuck when the context returns.

## Local audit fixes: responsive shell, safe actions and readable state

The authenticated HQ shell now uses a responsive drawer below the desktop
breakpoint instead of a fixed 1024/1280px canvas. Wide domain tables keep their
own horizontal scroll; the page itself must not collapse to one character or be
covered by navigation. Session-expiry logout shows an explicit notice and a
validated internal return path. The AI Exam route is bundled with the entry graph
to avoid a stale lazy-chunk failure after an atomic frontend replacement.

At phone width, the top bar exposes separate menu and search actions. Merch task
queues and the pharmacy network use compact cards rather than clipped desktop
tables, while desktop keeps its information-dense tables. Pharmacy metrics reflow
to two columns and tab overflow stays inside the tab strip. These responsive views
preserve the same routes, permissions and task-opening behavior.

Pharmacist IIN and phone values are masked by default even for permitted legacy
accounts and require an explicit reveal. Producer commercial plans are not fetched
in the admin realm until one producer is selected. Payout approval remains a
server-authoritative operation and is disabled while item data is loading, denied
or inconsistent with batch totals. Storefront category handles are resolved to
category names where the source tree is available, with a readable UI fallback.

Task overdue state and fulfillment attention are derived presentation signals;
they do not replace or mutate the underlying workflow status. Shelf dimensions
use the database unit (metres), and tariff timestamps render in Asia/Almaty.

## Local continuation: own account and review queue

`/account` is an authenticated self-service route, available from the account menu
to every internal role without granting Management access. It fetches only the
current `/api/admin/auth/me` identity, rejects mismatched IDs, isolates responses
by account/session and does not persist that query. Profile identity/role remain
read-only. Password change sends current/new passwords only and clears all fields
after a response. Success clears the local session/cache and returns to login;
an uncertain network result is never automatically retried.

The old Settings screen no longer simulates saved 2FA, notification, timezone or
auto-approval settings. Those controls are explicitly unavailable; existing server
rules are not changed. Interface language selection remains functional.

Task summaries expose server-derived `pendingReviewCount` and
`nextPendingReviewItemId` independently of the total item count. These are
navigation metadata, not authorization. The detail prioritizes a fresh item with
`canReview=true`, and moves to the next available item after a decision. View-only
users may inspect pending items but do not gain review actions. Old API responses
without counts show unavailable data, not zero.

The `mine` queue ("Мне выполнить") is available to users with execution capability.
The backend intersects view and execution scope before pagination, then selects
an eligible item from a confirmed imported personal assignment, the current
person's monthly visit, or their current native attempt. Missing or inconsistent
identity bindings produce no inferred assignments. Branch visibility, task
authorship and the pharmacy's business owner are not executor identities.
Future/terminal work and unresolved legacy reports needing HQ continuation are
not presented as work ready to execute. `nextExecutionItemId` is a navigation hint
only: opening the task fetches fresh details and keeps all server-owned action
permissions. The hint cannot authorize execution or review. Ordinary lists and
details do not supply this hint. This is not a new generic MAS assignment API or
a division model; those remain separate work.

The sidebar, breadcrumb and page heading consistently call this section "Задания
мерча". A task can also be opened by its title in the first table column, so the
primary action does not require horizontal scrolling on a smaller desktop.
Both entry points preserve the same queue-specific item focus and fresh checks.

## Course package import and post-deploy usability

Course import supports a preview before creation. The existing XLSX-only endpoint
remains compatible; the new package preview/import pair accepts XLSX or one ZIP.
The client binds confirmation to the selected file's SHA-256 digest, disables
selection while pending, and clears preview on selection changes. Exact retries
by the same author open the existing course rather than creating duplicates.
The example is `public/templates/epharm-course-package-example.zip`.

The merch queue shows authorized pharmacy address, task status/type/priority and
total item count. This is not a pending-review count. Access management supports
blocking/unblocking eligible managed accounts with fresh HQ password proof and
optimistic version checking. It does not permit blocking the designated owner,
the actor or another account of the same person. Existing refresh tokens are
revoked on block. Stateless access JWTs are denied while blocked; no permanent
invalidation after a later explicit unblock is claimed.

The learner training section separates active courses and history, shows real
scores independently of completion progress, and permits repeat material viewing.
Bank-card UI remains informational; no financial credentials are collected.

Path: `admin-panel/frontend/`.

Stack:

- React 19;
- Vite 8;
- TypeScript 6;
- Tailwind 3;
- React Router v6;
- TanStack Query v5;
- Zustand v5;
- axios;
- lucide-react;
- Vitest, Testing Library, Playwright.

The admin console keeps desktop information density but supports narrow screens through a
drawer and component-level table scrolling. The separate `/learn`, `/producer` and public
task portals retain their own responsive layouts.

## Routes

The public Caddy ingress explicitly allows GET/HEAD for each native `/merch` SPA page,
including trailing slashes and query filters. The legacy `/merch/*` deny fence remains
in place for unknown paths and unsupported methods. Adding a native route requires updating
this allowlist; the proxy contract test compares it with the React router. A Vite preview
alone cannot verify hard refresh through production ingress.

The recommendation editor stacks its form and preview below the 2xl breakpoint, wraps
action groups and constrains grid children. Artifact geometry checks cover long product/INN
labels, comparison inputs and action buttons at 1280, 1440 and 1920 pixels.

The local unified-admin candidate groups the existing routes into seven modules: Analytics;
Pharmacist motivation; Training; Merchandising; Pharmacies and products; Pharmacists; Management.
Management stays at the bottom of the sidebar. Grouping does not change canonical URLs or grant
permissions. The command palette uses the same available destinations, including every LMS tab.
The separate `/learn` cabinet and its personal session are unchanged.

The native `/merch/inventory` screen reads branch equipment and a six-month availability calendar.
It is shown only after a fresh `/api/admin/access/me` response explicitly grants
`canViewMerchInventory`; a legacy HQ or regional role alone is insufficient. A regional manager
with that capability keeps the existing training boundary and gains this Merch screen only.
Manufacturer plans now have the native `/merch/placements` workspace, guarded independently by
`canViewMerchPlacements`. The native `/merch/tasks` queue is independently guarded by
`canViewMerchTasks`; inventory or placement rights do not grant task rights.

The inventory screen paginates authorized branches and uses the native `/api/admin/merch/branches`
API. Block/unblock requires selected shelf IDs, an explicit month range, and confirmation.
Server-owned `canManage`, `canEdit`, and protected-placement checks remain authoritative. Failed
writes are not retried automatically. Withheld prices render as `—`, never as a zero price.
No inventory GET creates bookings or expires existing reservations.

Access Management distinguishes `PHARMACY` from `MERCH_BRANCH` permission scopes. The
**Аптеки мерча** selector stores `allMerchBranches/merchBranchIds` independently from
`allPharmacies/pharmacyIds`; the two identity domains are never guessed or combined. An empty
selection gives no access. Per-action delegation limits, role ceilings, CAS version and fresh
password confirmation are retained. Capabilities and inventory projections are not persisted in
the offline query cache.

The separate **Личности и перенос** tab keeps identity migration out of the default grant editor.
HQ explicitly records a verified person with an internal reference and current-password proof;
then it may bind a source CRM account to an existing managed account of that exact person, or
provision a new managed account with empty grants. No FIO/email match creates a binding. Source
inactive status and password compatibility are validated by the server; hashes never reach the
UI. Advertisers continue in their producer SMS realm. A narrow paginated
`/api/admin/access/pharmacist-options` picker supports pharmacist/person links without reading
phone, IIN, bank or balance fields. An existing link is not reassigned. Passwords/references are
not persisted; cancelling or completing the form clears password state. Source identity actions
do not authenticate pharmacists on POSM or activate RPS.

### Manufacturer plans and separate producer portal (local candidate)

The internal workspace lists authorized plans, opens fresh details and preserves cancelled item
history. The picker uses `/api/admin/merch/placements/producers` and `/placements/catalog`, scoped
to the intersection of a manufacturer and CRM branch. It does not require or borrow inventory
permissions. Draft creation/save do not reserve places. Submit, approve, reject, cancel and direct
administrative assignment require explicit confirmation, the fetched revision and current server
`can*` flags. Reject/cancel require a reason. Conflicts are never retried or rebased automatically.
Server quotes are authoritative, withheld amounts render `—`, and unresolved historical producer
links remain read-only. The saved plan and each item retain their status and origin.
For an unresolved plan with no owner, only the separate global and object-level server binding
capabilities reveal HQ's explicit producer-binding form. It requires a complete active company,
current revision, private audit reason, acknowledgement and current password. The reason is not
sent to public notes or the producer profile. There is no reassignment or automatic name match.

`/producer/login` and `/producer` are a separate public producer realm, outside the admin shell and
`/learn`. SMS request/verification and rotating refresh tokens use `/api/producer/**` exclusively.
The dedicated fetch client sends producer bearer tokens with `credentials: omit`; it never uses
admin/mobile tokens or interceptors. Its session-storage namespace is `epharm.producer.session.v1`.
Refresh is single-flight; logout changes the local epoch immediately and late old-session responses
cannot restore a logged-out or different producer. OTP values are never stored. Disabled auth
(including default-off feature responses) is shown as unavailable. When enabled, a verified SMS
may create a new producer identity; the first login then completes the typed company profile.
The frontend never invents a registered company or derives one from a matching name.

The external picker reads active branches and fetches the quote for the selected branch only.
Create omits `producerId`; the server derives identity from its producer principal. External
screens have no manufacturer selector, approval/rejection or administrative assignment actions.
Reservations show the server's three-business-day period, state, deadline and Asia/Almaty timezone.
No read expires a hold, and no booking status proves a bank payment. Payment remains disconnected.

The producer may read/edit its own typed company profile using GET/PUT `/api/producer/profile`,
with revision CAS. Null legacy names show “Компания не указана”; names are never guessed from a
brand. An incomplete profile can retain drafts but must be completed before submit/assignment.
The form preserves optional legal/bank metadata, supports explicit empty values and never writes
phone/password/tariff fields. Bank metadata does not enable payments. Profile conflicts require
an explicit reload; a stale profile cannot silently overwrite newer values.

Placement permissions require both branch scope and a separate manufacturer scope on each action.
`allProducers/producerIds` cannot be inferred from `allMerchBranches/merchBranchIds`, combined
between actions, or populated by an empty selection. Server delegation limits remain authoritative.
These flows are source/tested locally; they are not evidence of a production release or real SMS delivery.

### Native pharmacist tasks and financial exports (local candidate)

The HQ task queue uses `/api/admin/merch/tasks` and its task-scoped branch selector, not the
inventory API. New tasks require an active authorized branch, a title, a future due date and
at least one required item. Deadlines are entered in Asia/Almaty time. Per-item instructions,
photo minimums and checklist rows are preserved; a reward can only be configured when the
selected branch explicitly returns `canConfigureReward`. Pagination keeps the server-owned
queue/search filters and does not invent a global count from the current page.

The native task workspace uses full-height right panels for manual creation, template assignment
and task detail. Form sections and a read-only summary do not replace server validation. Creation
actions stay outside the scrolling body; item reviews keep their own confirmations and CAS checks.
Nested review Escape closes only the top confirmation and restores focus in the task panel;
closing the task returns focus to its queue row. The admin shell remains a desktop workspace;
the panels fit narrow viewports without changing the separate mobile pharmacist/QR interfaces.

Every item action uses fresh server `canStart/canUpload/canSubmit/canReview` flags. Photo uploads
are authenticated private JPG/PNG bytes (20 MB / 12 MP server gate); failed uploads are not
retried automatically. A retained `clientUploadId` protects an explicit retry of the same file.
Submission includes the current attempt number and completed checklist IDs. Review requires
the selected attempt ID, current item version, an explicit reason and confirmation. A 409
requires reloading, not a silent retry. Prior photos and attempts remain history and cannot
satisfy a new attempt's photo minimum. The UI never overrides server self-review restrictions.

Imported in-progress/submitted items with no current attempt cannot be claimed by opening a
new QR link. Only explicit HQ leaf capabilities reveal source continuation actions: request a
new attempt or adopt the submitted historical report for review, with current version and a
reason. Preserved-source review requires its own manual acknowledgement; this is distinct from
the unverified free-link executor acknowledgement. Neither acknowledgement confirms identity
or credits a paid historical report automatically.

`/tasks/staff?task=1#task=...` is the new native public task route. Its capability is consumed from
the fragment into memory and removed from history before telemetry starts. It is never accepted
from query parameters or written to storage. Public task requests send `X-Merch-Task-Token`
without cookies/admin/learner authorization and use a no-referrer policy. Free tasks support
their own allowed photo workflow. Paid tasks and identity-bound monthly visits expose only metadata
before linking to the separate `/learn/merch/tasks/:id` pharmacist session; a zero-reward monthly
visit still requires an identified executor, without a monetary OTP. There is no RPS or Standard-N lock.

For an unbound paid task, only `OTP_NOT_VERIFIED` opens the native executor confirmation flow.
The original QR capability plus the current learner session fetch immutable task context.
SMS is requested only by the user; the recipient phone is read-only and server-derived. Verify
sends only challenge ID and code. An existing binding skips SMS; a wrong pharmacy/person remains
denied. SMS/delivery feature flags remain default-off and tests use mocked providers. Legacy
`/merch/staff` CRM compatibility routes are unchanged.

`/finance/ledger` reads wallet postings, not a new sum of underlying rewards. Period/source
filters apply identically to the report and its separate Excel button. Missing historical
pharmacy or balance is shown as unknown, never replaced by the current pharmacy or zero.
Scoped unresolved counts may be withheld. Registry, payout and single-campaign XLSX downloads
have separate server export capabilities; the payout period means batch creation, and an
approved batch is not proof of a bank transfer. Registry search/training filters not supported
by its export API are explicitly excluded. XLSX MIME is checked so an error page is not saved
as a spreadsheet. These local flows do not constitute a production deployment.

Separate native merchandising XLSX buttons export inventory for the displayed branch/calendar,
placements for the applied producer/status, and the task queue's authorized history. Opening a
detail does not filter the queue export; no hidden period is added. Courses and programs have
separate XLSX buttons covering their authorized registries, without answer keys; table text
search is not silently treated as an export filter. Every button requires its own fresh server
export capability. A 413 asks to narrow filters and 429 asks to retry later; no truncated file or
HTML error is accepted as Excel. These buttons do not alter lesson content, test scoring or the
separate learner session.

Public:

The learner's forgotten-password flow uses three exact public POST routes under
`/api/mobile/auth/password-reset`: `request` accepts the IIN; `verify` requires that
IIN, its opaque `challengeId` and the SMS code; `complete` requires the same IIN, the
single-use `resetToken` and the new password. The server obtains the existing bound
phone; the browser cannot choose a recipient, create an employee or activate one.
Request responses use the same generic hint for unavailable identities. The grant
is held only in component memory and is cleared on back, IIN change, sign-out,
unmount, successful authentication or failed completion. Late responses cannot
restore it. Recovery responses use `no-store`; passwords and codes are never cached.
Provider codes/proofs are purpose-bound, phone-wide issuance limits apply even when
merch/RPS features are off, and completion rechecks the current phone, status and
password fingerprint before atomically spending the proof and revoking old refresh
tokens. Existing access JWTs retain their normal short TTL; this is not instant
access-token revocation. Automatic tests use disposable databases and mocked SMS,
not evidence of real delivery or a production release. RPS remains disabled.

- `/login`
- `/learn`, `/learn/recommendations`, `/learn/certificates`, `/learn/profile` and
  course links — a separate pharmacist cabinet using its own personal session, not
  an HQ session. The Recommendations button stays in this cabinet and lists active
  authored groups/offers from `/api/mobile/me/recommendations`; the home balance
  comes from `/api/mobile/me/balance`. Neither read creates a sale, impression or reward.
  Authentication/availability errors are explicit, not disguised as a zero balance or
  empty feed. Sign-out clears personal data and rejects late responses from that session.
- `/learn/merch/claim` — mobile-friendly pharmacist identity confirmation for a CRM task; it uses
  pharmacist authentication, not the HQ admin session, and does not grant access to the admin shell.
- `/learn/merch/tasks/:taskId` — native task detail and paid executor confirmation in that same
  personal pharmacist session.
- `/learn/merch/visits` — start or resume an identified pharmacist’s monthly photo report,
  using that same learner session and the authorized current pharmacy.
- `/tasks/staff` — native fragment-capability free task / paid task metadata portal.
- `/producer/login`, `/producer` — separate producer SMS realm.

Protected under `AppShell`:

- `/dashboard`
- `/dashboard/pharmacists` — «Отчёт по фармацевтам», tab of «Аналитика» with the same `?from=&to=` (`PharmacistReportPage`): one row per
  pharmacist, opened in place into tips and receipts (`PharmacistEvents`); a table from 1280 px, blocks below. Exactly Sasha's
  columns with his words and an «Итого» row, the last one «Заработал бонусов» (10.12.2026, credited to the wallet as earned
  in those days); pharmacists with no receipt, no tip and no bonus in the days are left out (counted under the table); no
  filter buttons or cards (Grigoriy, 04.12.2026)
- `/dashboard/promo-products` — «Отчёт по промо-товарам» (Sasha, 05.12.2026), third tab of «Аналитика», same `?from=&to=`
  (`PromoProductsPage`): three bar lists on top («Продаются лучше всего», «Продаются хуже всего» with unsold first,
  «Замены и допродажи, которые работают»; a click opens that product in the table), then one row per active promo with
  «Итого», the trend against the same days before (hidden while those days are computed) and tips; a row opens into
  its substitutions and cross-sells (`PromoOffers`). Logic in `promoProductsReport.ts`
- Sorting by a column heading in every table: `src/lib/tableSort.ts` (`cycleSort`, `ariaSort`): down, up, off on the
  third click (report by pharmacist, «Фармацевты», till fleet). New tables use the same
- `/dashboard/reports` — HQ/SYSTEM_ADMIN XLSX reports and explicit producer provenance, linked from Dashboard
- `/promo`
- `/promo/:id`
- `/rules`
- `/screens`
- `/pharmacies/:id` (pharmacy card, opened from the ⌘K search)
- `/finance`
- `/finance/ledger`
- `/merch/inventory`, `/merch/placements`, `/merch/tasks`
- `/lift`
- `/lms` («Курсы»), `/lms?tab=certificates` («Сертификаты»)
- `/settings`
- Removed 17.12.2026, kept as redirects for old links: `/pharmacies` and `/storefront` → `/screens`,
  `/pharmacists` and `/reconcile` → `/dashboard`, `/ai-exam` → `/lms`

`/` redirects by role: business roles go to `/rules`, training roles go to `/lms`. `/banners`
redirects to `/screens` because banners are now a tab/panel in the Screens section.

## Sections

| Section     | Current purpose                                                                                                                                                                                  |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Dashboard   | HQ summary/KPI entrypoint and paginated 90-day journal of recommendation shows and POS sales.                                                                                                    |
| Promo       | Product campaign CRUD, Medusa product picker, gallery/cover, tiers, dates, goals, campaign rules, grid/list view.                                                                                |
| Rules       | Read-only/global rules view plus rule builders/components; campaign rules are edited from Promo.                                                                                                 |
| Screens     | Connected cash desks, «Все кассы» (HQ: diagnostics and restart of a till without AnyDesk), «Уведомления на кассах» (HQ: notices to pharmacists, to people who have not finished a course and to people at a till now, with seen and closed counts), «Сейчас за кассой» (HQ: who sits at a till now), Excel inventory of POSM/client screens, 12-slot playlists, banners. |
| Pharmacies  | Chains/pharmacies, CRUD, detail page, real Medusa-derived pharmacy seed data.                                                                                                                    |
| Pharmacists | Registry, pending-profile activation with pharmacy assignment, block/unblock, status/balance data.                                                                                               |
| Reconcile   | Receipt moderation queue, claimed promos, POS/Excel source columns, approve/reject.                                                                                                              |
| AI Exam     | Question bank CRUD.                                                                                                                                                                              |
| Finance     | Payout batches, generation, approval with finance/HQ role checks.                                                                                                                                |
| Lift        | Pilot/control analytics view.                                                                                                                                                                    |
| Training    | Dashboard, programs/routes, courses (including scheduled live lessons and their studio), events/QR and six-digit attendance codes, assignments, attendance, results, certificates and analytics. |
| Storefront  | Read-only product catalog through the backend; the configured Inkar website is preferred, with a local snapshot as outage fallback.                                                              |
| Settings    | Language/timezone/session settings.                                                                                                                                                              |

Campaign rule authoring validates the editable request contract before saving. Optional barcode, iPartID and goal
fields may remain empty. Once a goal or a comparison row is started, its conditionally required fields are marked
inline. Backend `fields` paths are mapped back to the exact pair/input; a hidden recommendation section opens
automatically, the first invalid control receives focus, and the form keeps an accessible error summary. Read-only
Medusa name/brand/MNN snapshots are bounded to the backend contract during request normalization so external catalog
metadata cannot leave the editor in an error state the user has no way to repair.

In each replacement or cross-sell pair, the campaign product and up to four additional offered
products have independent pharmacist reward amounts. New offers start at `0` (no reward); an
explicit positive KZT amount makes only that offer's POSM card green. Old rules without an
individual amount retain their previously inherited campaign reward until edited. The preview
uses the same green/white distinction and preserves the configured offer order. In the local
unification candidate both editor save buttons prepare one campaign-and-rules bundle. Saving
does not change the published offer. Explicitly inherited rewards follow the campaign reward
when that saved bundle is applied; explicit per-offer rewards stay independent. Historical
unknown inheritance is preserved rather than guessed.

An already issued recommendation in an open receipt keeps its event's quoted price and reward,
including after publication changes. A new receipt uses current published terms. Delayed shown/
outcome requests keep their original event identity even after the rule is retired.

The trigger of a pair can remain a specific Medusa product or be selected from an imported ACC
group, subgroup (shown together with its parent group), or INN. The taxonomy selector displays
the active snapshot and eligible member counts; only scopes with unambiguous barcode members are
available. A new broad-scope pair starts as a draft and requires an explicit activation decision.
The offered products and their independent bonuses are unchanged. Saving and reopening a campaign
must round-trip both old product pairs and broad-scope pairs without reclassifying or deleting them.
The Rules section labels these trigger kinds distinctly but remains read-only. The ACC file is a
versioned, manually imported snapshot, not a live prices/stock feed.

The new-campaign form and each existing pair support additional “AND” factors. Every selected
factor must describe one scanned product, not different items in the receipt. Conditions are
shown again before Apply and in read-only recommendations. Adding the same conjunction twice
is rejected without replacing either pair's texts, rewards or offers. Matching a classification
does not establish medical interchangeability; the existing ingredient/dose/form review remains.

Both save buttons validate money, goals and rules. Catalogue descriptions are reference placeholders,
not automatic edits that make a saved campaign appear dirty. The budget card distinguishes
published and prepared values; prepared changes take effect only after Apply. Budget remains the
existing campaign financial field, without introducing an automatic spending cut-off.

Occupied general broadcast slots have a confirmed “Delete video” action in grid and list views.
Targeted overrides retain the separate “Restore general video” action. Deleting a general slot
removes it from inherited playlists too; independent overrides remain. POSM applies changes after
successful polling. Final-slot/cache removal requires the updated POSM client described in doc 05.

The new-campaign modal starts with “What triggers the recommendation?” and offers exact catalogue
product, ACC group, subgroup, or INN. Only the relevant searchable picker appears; ACC choices
show their parent, eligible barcode-member count, and snapshot source. The user then chooses
replacement versus cross-sell and the separate catalogue product to offer. The two exact products
cannot be the same. Campaign name and reward follow, while dates, cover, identifiers, and media
overrides are collapsed under additional settings. A single POST creates the campaign and its
first pair atomically as drafts; the form navigates to the campaign detail for card review.
In the local unification candidate the manager saves the enabled recommendations, then uses
the separate Apply action for that saved revision. Unsaved edits cannot be published. Applying
an existing paused campaign preserves its pause. Revision or published-source conflicts require
an explicit reload/discard, without silent retry or overwrite. MANAGED accounts cannot bypass
this process through the old direct content endpoints; LEGACY contracts remain available until
controlled account conversion. The old product-only POST remains compatible for legacy clients.

Administrator caches are bound to the authenticated account and role. Switching account or
logging out detaches and clears the old client; late requests cannot populate the next session.
Prepared campaign bundles and access-management data are never persisted. A 401/403 removes
the denied projection, while a same-account temporary server failure can retain ordinary cached
data. These boundaries do not clear the separate learner session or course progress.

Exact-product triggers retain all confirmed barcode aliases, not just a primary EAN. The picker
shows the barcode count/list and accepts a product with a usable `barcodes[]` even when the legacy
`barcode` is empty. Website `WARE_ID` is joined case-insensitively to the active reviewed ACC snapshot;
only barcode ownership unambiguous across that snapshot is usable. Marketplace SKU and similar names
are not scan identifiers. Unlike variant strengths/forms/packs are not merged. A product with no
confirmed barcode or explicit Standard-N iPartID remains unavailable as an exact scan trigger.
Fresh metadata for the same product IDs must refresh the picker, including previously disabled rows.

Create/edit/read/price refresh preserve the alias list and a compatible primary `barcode`. The backend
checks browser-provided plural aliases against the selected source or saved identity. A complete
new source identity replaces revoked aliases (including an explicitly empty mapping); an unavailable
or incomplete source does not erase the saved identity. This does not publish a draft or activate a
medical replacement. All four trigger kinds and per-offer reward settings remain independent.

The initial exact-product picker disables products without a usable barcode or iPartID and explains
why they cannot trigger a cash-desk scan. This restriction does not affect offered products or ACC
scopes. Catalogue prices are resolved by the backend from the configured source; the browser's
preview price is not the campaign price authority.

## State and Data

The pharmacist table shows IIN/JSN as a separate text column, retaining leading zeroes. Passwords
and password hashes are never returned or rendered; only the existing set/change actions are
available to authorized roles. Unknown/absent IIN values are shown as a dash, not invented data.
Connected cash desks additionally show a fixed-label staff sign-in diagnostic. Unknown client codes
are never rendered verbatim. `authenticated` is self-reported operational telemetry, not proof of
employee identity, eligibility for money or successful visual acceptance on a real Windows desktop.

The connected-cash-desk card is a live view, not a permanent installation registry. Its Excel button
exports the same active heartbeat snapshot with pharmacy name/city/address, Windows device id, last
heartbeat and the customer-screen state. `Есть` means Windows reports at least two monitors, `Нет`
means one monitor, and `Не определено` means the POSM client has not yet rolled forward to a version
that sends monitor topology. The last state becomes known automatically through POSM auto-update;
reinstalling pharmacy packages is not required.
The detailed live-device list starts collapsed and has an accessible expand/collapse control; the
summary, coverage warning and Excel export remain visible while the long list is collapsed.

- `src/app/store.ts` owns UI/session state: auth user/tokens, period, language, sidebar state,
  command palette, role switcher, contract modal.
- `src/lib/api.ts` owns the axios singleton and token refresh. It de-duplicates refresh requests.
- TanStack Query is used for server state. Mutations invalidate focused query keys.
- Query cache is persisted to localStorage and cleared on logout.
- DTO types live in `src/lib/api-types.ts` and should mirror backend DTOs exactly.

The dashboard journal shows metrics only after a successful response. An initial request failure
displays an explicit error and retry action, not an empty journal or zero sales. A failed automatic
refresh retains the last successful rows and metrics with a stale-data warning. Its rolling window
is configured on the backend and does not follow the header's month selector.

Manufacturer reports use a separate `/dashboard/reports` form. The current HQ interface exports
XLSX only; legacy campaign-PDF endpoints remain compatibility APIs, and certificate PDFs are
unchanged. HQ explicitly selects one campaign or a producer and an inclusive 1–366-day Almaty
period. The producer index lists confirmed binding counts and unbound campaigns; brand/author/name
matching is never a binding. Export requires the separate fresh server report capability and
financial/view intersection. Errors do not turn into files; unfinished requests are cancelled.
Confirmed replacement sales mean “approved”; the 0–120-second recommendation-sale subset remains
separately labelled. Campaign reports retain methodology and source limitations.

With `canManageCampaignProducer`, HQ may explicitly add or retract a campaign's producer binding
using its current revision, an evidence reference and either a bounded approved interval or an
explicit whole-history confirmation. Overlapping/stale changes require a reload, not auto-rebase.
Retractions preserve original records. This flow does not change recommendation rules or bonuses.
HQ may add a business manufacturer for campaigns using an idempotent request ID kept only in the
open form's memory. An uncertain retry retains the same ID and payload. This does not create a
phone, SMS portal login or staff identity, and never auto-links a campaign.

Assignment/result XLSX buttons have independent capabilities. Assignment export carries applied
format/status/program filters across all pages; result export covers recorded result history,
without a hidden date interval or answer keys. Any active unsupported name search disables the
button with a clear explanation. If the legacy training dashboard/list is denied, an explicitly
separate export-only panel remains available under the new export permission; it does not reopen
legacy read, CSV or result-edit permissions. Test scoring and learner video content are unchanged.
See [rollout and reporting contract](21-rps-rollout-and-manufacturer-reports.md).

## UI and Design

Admin redesign 17.12.2026 (owner's UI rules, see «Owner's UI rules» in `admin-panel/design-tokens-admin.md`):
flat cards with a hairline, shadows only on floating elements, a neutral canvas and a solid sidebar, grey KPI icons,
one filled button per screen, pressed and keyboard-focus states, a new sign-in page with 56 px floating-label fields
(`features/auth/AuthField.tsx`), problems shown after leaving a field, and a show/hide password button. Routes, role
checks and requests are unchanged; the inventory is `docs/reports/admin-redesign-2026-12-17/admin-inventory.md`.
`artifact-tests/admin-key-screens.spec.ts` signs in and opens Dashboard, Promo, Pharmacies, Pharmacists and Finance
at 1440 and 375 px on the built app with an in-memory API (build with `VITE_API_BASE_URL=` so requests stay on the
page's origin, as in the Docker image).

Current design source of truth is `admin-panel/design-tokens-admin.md`:

- coral/cream Claude-style palette;
- class names `brand-green-*` and `brand-blue-*` remain for compatibility, but values are coral;
- semantic success green remains only for approved/success states;
- Manrope for UI and JetBrains Mono/tabular numbers for dense numeric data;
- quiet cream canvas, dark warm sidebar, coral as accent/CTA.

Important layout rules:

- Use `PageHeader`, `SectionCard`, `Metric`, `SummaryBar`, tables, drawers, and modals from `src/ui`.
- Do not flood pages with KPI cards; dense pages prefer `SummaryBar`.
- No raw hex colors in production components unless the design-token file explicitly requires a one-off.
- All money values use full KZT formatting, never abbreviated millions.

## Auth

HQ routes are protected by `RequireAuth`; public learner/merch-claim entry points
perform their own pharmacist authentication and never grant access to `AppShell`.
The axios interceptor adds
`Authorization: Bearer <accessToken>` and performs refresh on 401. If refresh fails as auth failure,
the store is cleared and the user returns to login.

Manual receipt approval/rejection, Excel sales import and balance adjustments are limited to
`SYSTEM_ADMIN`, `HQ_HEAD` and `FINANCE_REVIEWER`. Other business roles retain receipt/detail
and pharmacist/balance reads, but do not see reconciliation mutation controls. The current
pharmacist registry displays balances read-only; ordinary profile/password PATCH requests omit
`balance` entirely. Changing another pharmacist's password or phone is restricted separately to
`SYSTEM_ADMIN` and `HQ_HEAD`, not `FINANCE_REVIEWER`; password reset controls follow that policy.
Backend authorization remains authoritative even if browser controls are bypassed.

Legacy navigation and direct routes keep their existing role ceilings; managed accounts also require current server permissions:

- `TRAINING_MANAGER` gets the dedicated training workspace plus `AI Exam` and lands on `/lms` after login;
- `REGIONAL_MANAGER` and `TRAINER` get the training workspace with actions narrowed by backend capabilities;
- in the dedicated training workspace, dashboard, programs, courses, offline events, assignments,
  attendance, results, certificates, analytics, and training settings are first-class sidebar items;
  these destinations are grouped under the expandable Training module; the duplicate horizontal tab bar remains hidden in the dedicated training workspace;
- `HQ_HEAD` keeps all operational sections and also sees `Training` and `AI Exam` in read-only mode;
- other core business roles keep operational and analytics sections without training navigation;
- `SYSTEM_ADMIN` retains its legacy navigation ceiling. It is not inferred to be the designated HQ owner and receives no new Merch access from that role alone.

This is not only a visual restriction. `SecurityConfig` separates `/api/admin/training/**`,
`/api/admin/lms/**`, and `/api/admin/ai-exam/**` from the rest of `/api/admin/**`. A training token
calling catalog, rules, screens, finance, settings, or other HQ APIs receives JSON `403 FORBIDDEN`.
An `HQ_HEAD` token can read training data and export reports, while every training mutation returns
JSON `403 FORBIDDEN`; the frontend mirrors this contract by hiding all editing controls.
The LMS roster uses `/api/admin/training/pharmacists`, a read-only projection for assignments.
Managers can open the certificate editor from the certificates section. Its settings belong to one
training program: ePharm and partner logos, signer, and validity period. The editor previews the
certificate composition before saving; only roles with `canManagePrograms` can change it. The
participant, completed program, issue date, and verification QR come from the actual certificate
when it is issued, not from the sample shown in the editor.

The training workspace also accepts an Excel course template. Import creates a draft for review,
not a published course; the manager can inspect lessons and tests before publishing. Program covers
are uploaded through the backend and stored as returned URLs rather than typed as arbitrary links.

## Pharmacist Onboarding

### Learner home, training and card placeholder

The separate pharmacist portal keeps its own authentication and never enters the HQ shell.
`/learn` shows the canonical personal balance/rating and one current available course: started
assignments first, then existing priority/deadline order. Completed, cancelled, paused and future
assignments do not occupy the home card. The `Training` navigation item and `All courses` action
open `/learn/training`, listing all non-cancelled assignments returned for that account, including
completed courses. Status, progress and deadline are visible; existing course/lesson URLs and
server-side progression checks remain unchanged. Desktop and mobile share five navigation items.

The profile contains an explicitly disconnected bank-card placeholder. Its `Link card` button
only expands an explanation: there are no editable payment fields, API requests, storage writes,
card-link success state or transfers. Connecting a bank requires a separate implementation.

### Cabinet look (redesign 17.12.2026)

The cabinet follows the owner's UI rules (collected from design reels on 17.12.2026); screens, routes,
API calls and saved data did not change. The full list of what the cabinet does, with how each item is
checked, is in `docs/reports/cabinet-redesign-2026-12-17/learner-inventory.md`.

- Colour 60/30/10: a neutral page (`--learner-page`), white cards, the teal accent only on the main
  action, the active section and progress. No decorative gradients, glows or colour plates behind icons.
- Shadows only on what floats: the phone bottom bar, the phone header while it sticks, the lesson's
  finish bar on a phone, dialogs. Cards lying on the page get a thin translucent outline (`shadow-card`).
- One filled button per screen: on home and in «Обучение» only the first course card's button is filled,
  the others are outlined; the install card and the course path use outlined buttons.
- Buttons are at least 44 px (`btn-md`), 52 px for the main action (`btn-lg`), with hover, press
  (scale 0.98), focus ring and disabled states. Corners: cards 20 px, blocks inside them 12 px.
- One font in two weights (600/700): `font-extrabold` and `font-black` are gone from the cabinet.
- Sign-in fields are 56 px with the label inside (floating). A problem shows after the pharmacist leaves
  a field they typed in (`loginIdProblem`, `passwordProblem` in `login-identifier.ts`) and goes away as
  soon as the value is right; an untouched empty field shows nothing. «Войти» stays disabled as before.
- Loading shows the page shape (`PortalSkeleton`, `.learner-skeleton`) instead of a spinner; the text
  «Загружаем обучение…» stays for screen readers.
- Empty states name the next step: «Перейти к обучению» on empty certificates, «Открыть историю
  обучения» when only finished courses exist.
- Phone header hides while the page scrolls down and comes back on scroll up (`useSmartHeader`).
- Computer: a light sidebar instead of the dark one; home puts the balance in a right column next to
  the courses; the course page is at most 896 px wide.
- `body.learner-portal` is set in a layout effect, before the first paint: set later, the admin coral
  and dark field borders showed for a moment and animated to the cabinet colours.

Checked by `artifact-tests/learner-course-journey.spec.ts`: sign-in with a wrong and a right password,
a whole course (text with reading pauses and a self-check, a video with the watch threshold, a lesson
test, a final test failed and retried, finish, certificate) and every cabinet section, at 375×812 and
1440×900, with no console errors and no unexpected requests. `LEARNER_SHOTS_DIR=<folder>` saves a
screenshot of every step.

### Merchandising executor confirmation

CRM may open `https://epharm.inkar.kz/learn/merch/claim#challenge=...` for a rewarded task.
The signed capability is removed from the URL before telemetry starts and kept only in page memory;
refreshing the page requires scanning the task QR again. The page reuses the pharmacist IIN/password
login and its existing session-token namespace, never the admin session or the editable CRM executor name.

The backend validates the CRM challenge, active pharmacist and exact pharmacy assignment before
returning task context. The page then requests a fresh, purpose-scoped SMS only after an explicit
button press. The recipient is the account's server-bound phone, displayed masked and not editable.
OTP expiry, resend cooldown, expired login, wrong pharmacy and retryable network errors have explicit
states. This flow neither activates Standard-N accounts nor changes ordinary pharmacist login.

After confirmation the page offers only the backend-issued, allowlisted
`https://crm.inkar.kz/staff#claim=...&grant=...` handoff. ePharm JWTs, passwords and SMS codes never
leave the ePharm origin; the short-lived opaque grant is not saved in browser storage. Returning to
CRM identifies the executor but does not itself credit money. Rewards require actual completion and
the manager's approval. Existing anonymous task execution remains a separate, non-rewarded path.

### Existing onboarding

Mobile self-registration creates a `pending` pharmacist without a pharmacy assignment. In
`/pharmacists`, HQ selects an active pharmacy and activates that profile. This assignment is used
when backend maps the active Standard-N cashier to an internal pharmacist for analytics and bonuses.

## Build and Tests

```bash
cd admin-panel/frontend
npm install
npm run dev
npm run lint
npm test
npm run build
npm run test:e2e
```

Playwright E2E expects backend and local infra to be running. Vite can be launched by Playwright's
webServer configuration.

## Historical References

`admin-panel/references/` is a historical JSX prototype and visual reference. Production code lives in
`admin-panel/frontend/src`. Use the references only to understand intent, not as current architecture.

### Native merchandising operations

The operational UI separates placements, period budgets/team, instructions and authorized HQ
tariffs into named sections. A section mounts on first visit and retains its unsaved fields
when hidden; changing the session/capability boundary still resets or removes protected content.
The producer budget workspace has its own recovery boundary: malformed producer data cannot
replace the entire HQ shell, and an administrator must select one producer before private plans
are requested. Global search describes its real scope and searches permitted pharmacies by name,
chain, city, district or address; an API failure is not presented as an empty result.
The inventory calendar keeps the shelf column fixed within its own horizontal scroll region,
labels the selected branch/period and explains status colours in words. Floorplan objects can
also be selected through a labelled select rather than only small graphical targets.

Task queues separate lookup/filter controls from secondary tools. On phone and ordinary laptop
widths the queue uses readable cards; the full table remains available on wide desktops.
Opening a task or the next
review item moves focus to that content. Item cards distinguish instructions, checklist, current
attempt, attachments and discussion; the submit section lists unmet requirements without
weakening server validation. Public free-task guidance distinguishes uploading from submission;
paid tasks continue to require the separate learner/SMS path.

Shared dialogs constrain their body to the viewport, retain visible headers/footers, wrap focus,
restore it on close and close only the topmost dialog on Escape. External producer/public flows
reflow on narrow screens; dense data tables scroll inside labelled regions. The existing HQ
desktop shell remains desktop-oriented, not a new mobile HQ application. Instruction deadlines
are explicitly entered and displayed in Asia/Almaty (UTC+05:00), independently of browser timezone.

The task workspace separates comments, a personal impediment, item cancellation and dispatch
cancellation. A comment requires a verified author; a fragment capability reads the allowed
conversation without granting a person identity. Cancellation requires its own permission, reason
and current revision and cannot reverse a posted reward. Templates snapshot all or occupied shelves
atomically, within the 500-item limit. Monthly visits resume the same branch/month/person record.

A placement line keeps private reference-photo versions; an issued task pins one exact version.
Opening a reference uses an authenticated Blob with cleanup on task/session exit. The planning
workspace exposes authorized coordinates, published floorplans and explicit preliminary auto-pick
with exact budgets. Adding a proposal does not reserve a place. Saved-plan draft recovery requires
the same owner, version and current edit permission; unsaved drafts use explicit JSON preview.
The HQ tariff entry uses the fresh server capability and compare-and-set updates.

## D9 credential download

The pharmacist registry shows the separate credential export action only with fresh
`canExportLearnerCredentials`. Its dialog snapshots selected account IDs, takes a purpose
and current HQ password, and prepares/downloads at most25 selected rows. It clears password
state immediately on submit/cancel, aborts on session/version/unmount changes, and never
uses query cache/storage for credential values. Ordinary report export remains separate.
Errors use a safe status allowlist and never echo Axios request bodies or server details.

## The cabinet at /kabinet/ (INK-861)

`src/kabinet-app/` is an application of its own with its own build (`vite.kabinet.config.ts`, `kabinet/index.html`, into
`dist/kabinet/`), so the admin's bundles stay as the release verifier knows them. ESLint lets it import from the admin only
`@/lib/{api,api-types,tokenStore}`: it uses the admin's sign-in. Whose eyes it is seen with is in the address (`?as=division:4`).
Every page has the «?» window (`help.tsx`), several looks (`parts.tsx`: table, bars, board; `team.tsx`: tree) and keeps the look,
the sorting and the search in the address.
**The show** (`show.ts`, `example/`). An administrator sees, by default, the parts whose data does not come yet filled with
made-up data: complaints, 2GIS review texts, tasks, saved sales, «Прослушка», «Мерч» and a WhatsApp chat. Every
such place carries the chip «пример». The examples are computed in the browser from the pharmacies on the screen, the same for a
pharmacy everywhere; actions on them stay in the browser and never reach the server. The switch «Показ с примерами» in the menu
turns them off; managers and division heads never get them (`useShow` asks for `me.admin`). Who deals with a complaint is in
`duty.ts` and follows `KabinetNotices`: the manager, the division head after 24 h, the director after 48 h; an urgent one goes to
the first two at once and to the director when nobody took it for 3 h.

**The demonstration** at `/kabinet/demo/` (`demo/`) is the same build over a network that does not exist, to show to other
companies. It needs no sign-in: `main.tsx` puts `demo/server.ts` in place of the axios adapter before anything is asked, so no
request leaves the page, a kept sign-in is not read, and the search engines are told not to index it. It is the only place with
«Камеры» (`example/cameras.ts`, `screens/Cameras.tsx`). Never import real names or figures into `demo/` or `example/`.

The page of a task's receiver is `/kabinet/t/<token>`. Local: `npx vite --config vite.kabinet.config.ts`.

## The cabinet of a course's owner at /partner (INK-942)

`features/partner/`: a producer signs in with a login and a password and watches their own course. «Результаты»: the share that
passed, days, lessons, cities and pharmacies, Excel; the figures are read again every minute. «Курс»: the lessons and the
pharmacist's screens on a phone (`CoursePreview`, preview mode). Nothing can be changed. The session token lives in
`epharm.partner.session.v1` and goes only to `/api/partner/**`; the query keys start with `partner` and are never persisted.
`/partner/demo` is the same page over `demo.ts`: made-up figures, no request, to show before a course exists. Never put real
names or figures there.

HQ gives the access on a course card: «Доступ клиенту» (`features/lms/access/`), for those who may edit programs. The password
is shown once. One client may have several courses; closing the last one closes the access.
