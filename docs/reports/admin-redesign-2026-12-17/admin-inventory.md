# HQ admin panel: inventory before the redesign (17.12.2026)

The admin panel (`admin-panel/frontend`, React 19, the same app as the pharmacist cabinet) is already on
React. Nothing is rewritten: this redesign changes the shared look (tokens, shell, shared `src/ui`
components, sign-in page) and keeps every route, role check, form, request and state as it is.
The pharmacist cabinet `/learn*` is out of scope here (PR #333). The till app (POSM) is not touched.

Checked by:
- **K** is the new built-app check `artifact-tests/admin-key-screens.spec.ts`: sign-in with a wrong and then a right
  password, then Dashboard, Promo, Pharmacies, Pharmacists and Finance at 1440×900 and 375×812. No console or page
  error, no crash screen, no sideways scroll of the page. It also took the before/after screenshots.
- **A** is an existing built-app spec in `artifact-tests/` (named).
- **U** is the existing Vitest suite of the section (number of test files).
- **M** is a manual look at the screenshot pairs.

Roles (`app/accessPolicy.ts`): core roles are SYSTEM_ADMIN, HQ_HEAD, CATEGORY_LEAD, BRAND_MANAGER and
FINANCE_REVIEWER (CATEGORY_LEAD, BRAND_MANAGER and FINANCE_REVIEWER without Fulfillment); TRAINING_MANAGER sees
Training and AI exam; REGIONAL_MANAGER and TRAINER see Training only; merch and ledger screens open by server
capability.

## Shell, sign-in and shared parts

| # | Feature | Where | Checked |
|---|---------|-------|---------|
| 1 | Sign-in by email and password, wrong password message, network error message, redirect back to the page asked for | `/login`, `features/auth/LoginPage.tsx`, `POST /api/admin/auth/login` | K, U (1), A `promo-authoring` |
| 2 | Session renewal and sign-out across tabs; cache cleared on sign-out | `lib/api.ts`, `app/store.ts`, `POST /api/admin/auth/refresh`, `GET /api/admin/auth/me` | U `app` (14) |
| 3 | Home by role: HQ to `/dashboard`, training roles to `/lms` | `app/AdministrativeHome.tsx`, `accessPolicy.ts` | U `AdministrativeHome`, `router.access` |
| 4 | Route guard by role and by server capabilities (`/api/admin/access/me`) | `RequireAuth`, `SectionRoute`, `useAdministrativeCapabilities` | U, A `unified-navigation` |
| 5 | Sidebar: seven modules, Management at the bottom, collapse to 72 px, contract block, user block | `layout/Sidebar.tsx`, `app/adminNavigation.ts` | U `Sidebar` (+ `adminNavigation`), K, A `admin-shell-responsive` |
| 6 | Phone shell: menu button, drawer sidebar, search icon | `app/AppShell.tsx`, `layout/Topbar.tsx` | A `admin-shell-responsive`, K (375) |
| 7 | Topbar: breadcrumb, global search (Ctrl/Cmd+K) over sections and pharmacies, period picker, user menu, role switcher | `layout/Topbar.tsx`, `CommandPalette`, `PeriodPicker`, `RoleSwitcher` | U `CommandPalette`, `PeriodPicker`, A `admin-shell-responsive` |
| 8 | Module tabs above a page (Analytics, Pharmacies and products, Motivation) | `layout/ModuleTabs.tsx` | U `ModuleTabs`, K |
| 9 | Contract modal | `layout/ContractModal.tsx` | U `ContractModal` |
| 10 | Own account page | `/account`, `features/settings/AccountProfilePage.tsx` | A `account-profile` |
| 11 | Not-found page, crash screen with reload, section error boundary | `NotFoundPage`, `ErrorBoundary`, `ui/SectionErrorBoundary` | U `NotFoundPage` |
| 12 | Shared UI: Button, Input, Select, Modal, Drawer, Toast, Tabs, Toggle, StatusChip, HelpTip «?», Disclosure, TableScroll, Metric, SectionCard, PageHeader, Empty, ProgressBar, Sparkline | `src/ui/*` | U `ui` (8) |
| 13 | Table sorting by heading: 1st click ascending, 2nd descending, 3rd off | `lib/tableSort.ts` | U `tableSort` |
| 14 | Language switch ru/kk for the admin dictionary | `i18n/*`, Settings | U `settings` |

## Sections

| # | Section | Route | Who (role) | Main screens and actions | Server calls | Checked |
|---|---------|-------|-----------|--------------------------|--------------|---------|
| 15 | Analytics | `/dashboard` | core roles | Period bar (today, 7/30/90 days, since launch, dates), tills online, coverage, promo sales, recommendation journal with paging and stale-data warning | `dashboard/summary`, `recommendations`, `tills`, `standardn-tills`, `standardn-coverage`, `substitutions`, `pharmacists/coverage` | K, U `dashboard` (12) |
| 16 | Sales report | `/dashboard/sales` | same | Sales, promo and promo-by-tip growth by city and division | `dashboard/sales` | U |
| 17 | Pharmacist report | `/dashboard/pharmacists` | same | Per-pharmacist events, Excel | `dashboard/pharmacist-report`, `/events` | U |
| 18 | Promo products report | `/dashboard/promo-products` | same | Which promo products sell | `dashboard/promo-products` | U |
| 19 | Campaign reports (out of the menu, by address) | `/dashboard/reports` | HQ with report capability | One campaign or producer, period, XLSX | `reports/*` | A `campaign-reports`, U `reports` (6) |
| 20 | Promo campaigns | `/promo`, `/promo/:id` | core roles | Grid/list, filters, new campaign (trigger kind, pair, reward), detail: product, gallery, budget, dates, recommendation pairs editor, save then Apply, archive/restore, price refresh | `promo`, `promo/:id`, `/changes`, `/rules`, `/archive`, `/restore`, `refresh-prices`, `storefront/products`, `catalog/trigger-options` | K, A `promo-authoring`, `promo-layout`, `promo-publication`, U `promo` (8) |
| 21 | Reconcile (receipts) | `/reconcile` | core roles | Moderation queue, approve and credit / reject, filters | `reconcile/*` | U `reconcile` (4) |
| 22 | Pharmacist ledger | `/finance/ledger` | by capability | Credits and debits, Excel | `ledger/*` | A `merch-tasks-ledger` |
| 23 | Finance: payouts | `/finance` | core roles; approve: HQ, SYSTEM_ADMIN, FINANCE_REVIEWER | Batches, items, generate, approve | `payouts`, `payouts/:id/items`, `/approve`, `payouts/generate` | K, U (1) |
| 24 | Training (LMS) | `/lms?tab=…` | training roles, HQ read-only | Dashboard, programs, courses and lessons (video, text, test, live lesson studio), events and QR, assignments, results, certificates, preferences, exports | `lms/courses*`, `training/*` | A `native-exports`, U `lms` (9) |
| 25 | AI exam | `/ai-exam` | SYSTEM_ADMIN, TRAINING_MANAGER manage | Question bank CRUD | `ai-exam/questions` | U (1) |
| 26 | Merch placements | `/merch/placements` | `canViewMerchPlacements` | Manufacturer plans | `merch/*` | A `producer-workspace`, `native-exports`, U `merch` (41) |
| 27 | Merch tasks | `/merch/tasks` | `canViewMerchTasks` | Task queue, executors, ledger | `merch/*` | A `merch-tasks-ledger`, `merch-workspace-layout` |
| 28 | Merch inventory | `/merch/inventory` | `canViewMerchInventory` | Branch shelves, six-month calendar, block/unblock with confirmation | `merch/branches`, `/inventory` | A `unified-navigation`, `native-exports` |
| 29 | Merch staff access | `/merch/staff-access` | by capability | Executor access | `merch/*` | A `unified-acceptance` |
| 30 | Pharmacy network | `/pharmacies`, `/pharmacies/:id` | core roles | Chains, groups pilot/control/rolled, search, new pharmacy, detail, POSM devices and inventory counts | `pharmacies`, `pharmacies/chains`, `pharmacies/:id` | K, A `admin-shell-responsive`, U (2) |
| 31 | Storefront / catalog | `/storefront` | core roles | Read-only product catalog | `storefront/products` | U (1) |
| 32 | Screens (tills) | `/screens` | core roles; till commands and notices: HQ, SYSTEM_ADMIN | Connected tills, diagnostics and restart, notices on tills, «Сейчас за кассой», playlists, banners, Excel | `screens/*`, `posm/*`, `banners/*` | A `staff-registry`, U `screens` (12) |
| 33 | Internet orders (fulfillment) | `/fulfillment` | HQ, SYSTEM_ADMIN | Orders, tills, pharmacy links, POSM key | `fulfillment/*` | A `admin-shell-responsive` |
| 34 | Pharmacists | `/pharmacists` | core roles; credentials: HQ, SYSTEM_ADMIN | Registry with tabs, search, format filter, activate pending, block/unblock, credentials (HQ), IIN reveal, Excel, Standard-N sellers, «ИИН указали сами», coverage tab | `pharmacists*`, `training/preferences`, `training/dashboard`, `posm/identity-claims` | K, A `staff-registry`, `unified-acceptance`, U `pharmacists` (8) |
| 35 | Lift (out of the menu, by address) | `/lift` | core roles | Pilot/control analytics | `lift` | U (1) |
| 36 | Rules engine (out of the menu, read-only) | `/rules` | core roles | Rules list | `rules`, `catalog/products` | A `admin-shell-responsive`, U `rules` (6) |
| 37 | Settings and access management | `/settings` | core roles; accounts: `canViewAccounts`/`canManageAccounts` | Language, accounts and rights, identities and transfer | `access/*` | A `management-identity`, U `settings` (7) |
| 38 | Assistant | `/helper` | shared HQ account (server decides) | Separate glass app, outside the shell | `helper/*` | U (1) |
| 39 | Public portals | `/producer/login`, `/producer`, `/staff`, `/merch/staff`, `/merch/portal`, `/tasks/staff` | producers, merch executors | Own sign-in and pages, outside the shell | `merch/*`, `producer/*` | A `producer-workspace`, `staff-access`, `legacy-task-entry` |

## What this redesign may and may not change

- May change: colours, borders, shadows, radii, spacing, button sizes and states, the sign-in page layout, the
  KPI tile, the sidebar look.
- Must not change: routes, role and capability checks, request shapes, query keys, labels that tests and people rely
  on, table sorting, money formatting, the period logic.
- Must stay as before: the cabinet `/learn*` and the public portals (they share `.btn`/`.card`, so admin-only
  styles are scoped to `.admin-console` and the admin sign-in page).

## Server calls per feature folder (generated from `src/lib/queries` and direct `api.*` calls)

### ai-exam (1 files)
- DELETE /api/admin/ai-exam/questions/:id
- GET /api/admin/ai-exam/questions
- POST /api/admin/ai-exam/questions

### auth (1 files)


### dashboard (34 files)
- GET /api/admin/dashboard/pharmacist-report
- GET /api/admin/dashboard/pharmacist-report/events
- GET /api/admin/dashboard/promo-products
- GET /api/admin/dashboard/recommendations
- GET /api/admin/dashboard/sales
- GET /api/admin/dashboard/standardn-coverage
- GET /api/admin/dashboard/standardn-tills
- GET /api/admin/dashboard/substitutions
- GET /api/admin/dashboard/summary
- GET /api/admin/dashboard/tills
- GET /api/admin/pharmacists/coverage

### finance (1 files)
- GET /api/admin/payouts
- GET /api/admin/payouts/:id/items
- POST /api/admin/payouts/:id/approve
- POST /api/admin/payouts/generate

### fulfillment (1 files)
- DELETE /api/admin/fulfillment/devices/:id
- GET /api/admin/fulfillment/devices
- GET /api/admin/fulfillment/orders
- GET /api/admin/fulfillment/pharmacy-links
- GET /api/admin/fulfillment/status
- GET /api/admin/pharmacies
- POST /api/admin/fulfillment/devices
- POST /api/admin/fulfillment/orders/:id/actions
- POST /api/admin/fulfillment/orders/:id/assign
- PUT /api/admin/fulfillment/pharmacy-links

### helper (1 files)


### lift (1 files)
- GET /api/admin/lift

### lms (13 files)
- DELETE /api/admin/lms/courses/:id
- DELETE /api/admin/lms/courses/:id/lessons/:id
- DELETE /api/admin/lms/courses/:id/lessons/:id/attachments/:id
- GET /api/admin/lms/courses
- GET /api/admin/lms/courses/:id
- GET /api/admin/lms/courses/:id/lessons/:id/live
- GET /api/admin/training/assignments
- GET /api/admin/training/assignments/:id/format-history
- GET /api/admin/training/assignments/page
- GET /api/admin/training/certificates
- GET /api/admin/training/dashboard
- GET /api/admin/training/events
- GET /api/admin/training/events/:id/participants
- GET /api/admin/training/events/:id/qr
- GET /api/admin/training/pharmacists
- GET /api/admin/training/programs
- PATCH /api/admin/lms/courses/:id
- PATCH /api/admin/lms/courses/:id/lessons/:id
- PATCH /api/admin/lms/courses/:id/lessons/:id/live/messages/:id
- PATCH /api/admin/lms/courses/:id/lessons/:id/live/status
- PATCH /api/admin/training/assignments/:id/format
- PATCH /api/admin/training/assignments/:id/stages/:id/result
- PATCH /api/admin/training/events/:id
- PATCH /api/admin/training/events/:id/participants/:id
- PATCH /api/admin/training/programs/:id
- POST /api/admin/lms/courses
- POST /api/admin/lms/courses/:id/lessons
- POST /api/admin/lms/courses/:id/lessons/:id/attachments
- POST /api/admin/lms/courses/:id/lessons/:id/live/messages
- POST /api/admin/lms/courses/:id/lessons/:id/live/polls/:id/vote
- POST /api/admin/lms/courses/:id/lessons/:id/live/reactions
- POST /api/admin/lms/courses/:id/lessons/:id/video
- POST /api/admin/lms/courses/import/package
- POST /api/admin/lms/courses/import/package/preview
- POST /api/admin/training/assignments
- POST /api/admin/training/events
- POST /api/admin/training/programs
- POST /api/admin/training/programs/certificate-asset
- POST /api/admin/training/programs/cover
- PUT /api/admin/lms/courses/:id/lessons/reorder

### merch (54 files)
- GET /api/admin/merch/branches
- GET /api/admin/merch/branches/:id/availability
- GET /api/admin/merch/branches/:id/inventory
- GET /api/admin/merch/inventory/organizations
- GET /api/admin/merch/tariffs
- GET :id/:id
- GET :id/:id/results
- GET :id/branches
- GET :id/evidence/:id
- GET :id/items/:id/attempts
- GET :id/items/:id/comments
- GET :id/items/:id/instruction
- GET :id/items/:id/reference
- GET :id/media/:id
- GET :id/options
- GET :id/targets
- GET :id/templates
- GET :id/visits/branches
- POST /api/admin/merch/branches/:id/availability
- POST /api/admin/merch/placements/:id/producer-binding
- POST :id/:id/cancel
- POST :id/:id/review
- POST :id/:id/revoke
- POST :id/bulk
- POST :id/items/:id/attempts
- POST :id/items/:id/block
- POST :id/items/:id/cancel
- POST :id/items/:id/comments
- POST :id/items/:id/evidence
- POST :id/items/:id/reviews
- POST :id/items/:id/source-continuation
- POST :id/items/:id/stock
- POST :id/items/:id/submit
- POST :id/photos
- POST :id/templated
- POST :id/visits
- PUT /api/admin/merch/tariffs/:id

### pharmacies (3 files)
- DELETE /api/admin/pharmacies/:id
- GET /api/admin/pharmacies
- GET /api/admin/pharmacies/:id
- GET /api/admin/pharmacies/chains
- PATCH /api/admin/pharmacies/:id
- POST /api/admin/pharmacies

### pharmacists (15 files)
- DELETE /api/admin/posm/pharmacist-mappings/:id
- DELETE :id/:id
- GET /api/admin/pharmacies
- GET /api/admin/pharmacists
- GET /api/admin/pharmacists/coverage
- GET /api/admin/posm/identity-claims
- GET /api/admin/posm/pharmacist-mappings
- GET /api/admin/posm/pharmacist-mappings/unmapped
- GET /api/admin/training/dashboard
- GET /api/admin/training/pharmacists/:id/preference-history
- GET /api/admin/training/pharmacists/:id/profile
- GET /api/admin/training/preferences
- PATCH /api/admin/pharmacists/:id
- PATCH /api/admin/training/pharmacists/:id/preference
- PATCH /api/admin/training/pharmacists/preferences
- POST /api/admin/pharmacists
- POST /api/admin/pharmacists/:id/activate
- POST /api/admin/pharmacists/:id/block
- POST /api/admin/pharmacists/:id/unblock
- POST /api/admin/posm/identity-claims/:id/confirm
- POST /api/admin/posm/identity-claims/:id/reject
- POST /api/admin/posm/pharmacist-mappings
- POST :id/:id/download

### promo (12 files)
- GET /api/admin/catalog/trigger-options
- GET /api/admin/promo
- GET /api/admin/promo/${encodeURIComponent(id ?? 
- GET /api/admin/promo/:id
- GET /api/admin/storefront/products
- GET /api/admin/storefront/products/:id
- PATCH /api/admin/promo/:id
- POST /api/admin/promo
- POST /api/admin/promo/:id/archive
- POST /api/admin/promo/:id/changes/apply
- POST /api/admin/promo/:id/restore
- POST /api/admin/promo/refresh-prices
- PUT /api/admin/promo/:id/changes

### reconcile (4 files)
- GET /api/admin/catalog/products
- GET /api/admin/reconcile
- GET /api/admin/reconcile/summary
- GET :id/:id
- POST /api/admin/reconcile/:id/approve
- POST /api/admin/reconcile/:id/reject
- POST /api/admin/reconcile/import-excel
- POST :id/:id/decision

### reports (10 files)
- GET /api/admin/promo
- GET /api/admin/promo/:id/producer
- GET /api/admin/reports/campaigns/:id/pdf
- GET /api/admin/reports/ledger
- GET /api/admin/reports/producers
- POST /api/admin/promo/:id/producer/retractions
- POST /api/admin/promo/producers
- PUT /api/admin/promo/:id/producer

### rules (6 files)
- GET /api/admin/rules

### screens (16 files)
- DELETE /api/admin/banners/:id
- DELETE /api/admin/screens/broadcast/profiles/:id/slots/:id
- GET /api/admin/banners
- GET /api/admin/pharmacies
- GET /api/admin/posm-at-till
- GET /api/admin/posm-messages
- GET /api/admin/posm-messages/courses
- GET /api/admin/posm-messages/pharmacists
- GET /api/admin/screens/broadcast/profiles
- GET /api/admin/screens/broadcast/profiles/:id
- GET /api/admin/screens/connected
- GET /api/admin/screens/connected/summary
- GET /api/admin/screens/coverage
- GET /api/admin/screens/fleet
- GET /api/admin/tills/commands
- PATCH /api/admin/banners/:id
- POST /api/admin/banners
- POST /api/admin/banners/image
- POST /api/admin/posm-messages
- POST /api/admin/posm-messages/:id/withdraw
- POST /api/admin/posm-messages/preview
- POST /api/admin/screens/broadcast/profiles/:id/slots/:id
- POST /api/admin/tills/commands
- PUT /api/admin/screens/broadcast/profiles/:id/pharmacies

### settings (8 files)
- GET /api/admin/access/accounts
- GET /api/admin/access/accounts/:id
- GET /api/admin/access/catalog
- GET /api/admin/access/me
- GET /api/admin/access/people
- GET /api/admin/access/pharmacist-options
- GET /api/admin/access/source-accounts
- GET /api/admin/auth/me
- POST /api/admin/access/accounts
- POST /api/admin/access/people
- POST /api/admin/access/pharmacist-person-links
- POST /api/admin/access/source-accounts/:id/bind
- POST /api/admin/access/source-accounts/:id/provision
- POST /api/admin/auth/password
- PUT /api/admin/access/accounts/:id/grants
- PUT /api/admin/access/accounts/:id/status

### storefront (1 files)
- GET /api/admin/storefront/products