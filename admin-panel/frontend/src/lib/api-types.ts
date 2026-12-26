// Типы API — соответствуют DTO бэкенда (kz.epharm.auth.dto.*).
// Когда обновляем бэкенд DTO — синхронизируем здесь.

export type AdminRole =
  | 'SYSTEM_ADMIN'
  | 'HQ_HEAD'
  | 'TRAINING_MANAGER'
  | 'REGIONAL_MANAGER'
  | 'TRAINER'
  | 'CATEGORY_LEAD'
  | 'BRAND_MANAGER'
  | 'FINANCE_REVIEWER'

export interface UserDto {
  id: string
  email: string
  name: string
  role: AdminRole
  company: string
}

export interface AuthTokens {
  /** JWT access token, передаётся в Authorization: Bearer <...>. */
  accessToken: string
  /** ISO-8601 timestamp expire access-токена. */
  accessTokenExpiresAt: string
  /** Raw refresh token, нужен для /api/admin/auth/refresh. */
  refreshToken: string
  refreshTokenExpiresAt: string
}

export interface LoginRequest {
  email: string
  password: string
}

export interface LoginResponse {
  tokens: AuthTokens
  user: UserDto
}

export interface RefreshRequest {
  refreshToken: string
}

export interface RefreshResponse {
  tokens: AuthTokens
}

export type ApiErrorCode =
  | 'INVALID_CREDENTIALS'
  | 'INVALID_REFRESH_TOKEN'
  | 'USER_NOT_FOUND'
  | 'USER_NOT_ACTIVE'
  | 'VALIDATION_FAILED'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'INTERNAL'

export interface ApiErrorResponse {
  code: ApiErrorCode
  message: string
  timestamp: string
  fields?: Record<string, string>
}

// ─── Catalog (Этап 3.2) ──────────────────────────────────────────────────
// Зеркало kz.epharm.catalog.dto.*

export interface ProductDto {
  id: string
  name: string
  brand: string
  vendor: string
  mnn: string
  price: number
}

// Зеркало kz.epharm.catalog.dto.CreateProductRequest — id задаёт клиент
// (на него ссылаются правила), формат [a-z0-9_]{2,64}.
export interface CreateProductRequest {
  id: string
  name: string
  brand: string
  vendor: string
  mnn: string
  price: number
}

// Зеркало UpdateProductRequest — partial PATCH (id неизменяем).
export interface UpdateProductRequest {
  name?: string
  brand?: string
  vendor?: string
  mnn?: string
  price?: number
}

export interface BrandDto {
  brand: string
  vendor: string
  productCount: number
}

export interface MnnGroupDto {
  mnn: string
  productCount: number
}

// ─── Rules (Этап 3.2) ────────────────────────────────────────────────────
// Зеркало kz.epharm.rules.dto.* + kz.epharm.rules.entity.RuleTrigger/RuleAbTest.

export type RuleType = 'substitution' | 'crosssell'
export type RuleStatus = 'active' | 'paused' | 'draft' | 'archived'

export type TriggerKind =
  'product' | 'mnn' | 'product_any' | 'acc_group' | 'acc_subgroup' | 'acc_mnn'

/** Stable ACC taxonomy scope used by campaign recommendation triggers. */
export type PromoTriggerKind = 'product' | 'acc_group' | 'acc_subgroup' | 'acc_mnn'

/** Additional ACC predicates, all required for the same scanned product. */
export interface PromoTriggerCondition {
  kind: Exclude<PromoTriggerKind, 'product'>
  value: string
  label?: string | null
}

export interface AccTriggerOptionDto {
  key: string
  label: string
  parentLabel?: string | null
  count: number
}

export interface AccTriggerOptionsDto {
  snapshot: {
    sha256: string
    sourceName: string
    itemCount: number
    barcodeCount: number
    importedAt: string
  } | null
  options: AccTriggerOptionDto[]
}

export interface RuleTriggerDto {
  kind: TriggerKind
  /**
   * Полиморфно:
   *   kind='product'     → string (productId)
   *   kind='mnn'         → string (MNN name; опц. exclude:string[])
   *   kind='product_any' → string[] (productIds)
   *   kind='acc_*'       → string (stable key from the active ACC taxonomy snapshot)
   */
  value: string | string[]
  /** Human-readable ACC taxonomy label, when supplied by a scoped rule. */
  label?: string | null
  exclude?: string[]
  conditions?: PromoTriggerCondition[]
}

export interface RuleAbTestDto {
  variant: string
  share: number
}

// ─── Богатая карточка рекомендации (Фаза 2) — зеркало kz.epharm.rules.entity.RuleCard ───
export interface RuleComparisonRowDto {
  label: string
  triggerValue: string
  recommendValue: string
  recommendHighlight: boolean
}

export interface RuleCardDto {
  partnerLabel: string | null
  comparison: RuleComparisonRowDto[]
  goalLabel: string | null
  goalTarget: number | null
  goalBonus: number | null
}

export interface RuleDto {
  id: string
  type: RuleType
  status: RuleStatus
  trigger: RuleTriggerDto
  recommend: string
  bonus: number
  script: string
  advantages: string[]
  abTest: RuleAbTestDto | null
  /** Богатая карточка (Фаза 2): сравнение, партнёр, цель. null — нет богатой карточки. */
  card: RuleCardDto | null
  pharmacies: number
  impressions: number
  accepts: number
  convRate: number
  revenue: number
  payout: number
  createdBy: string
  createdAt: string
  updatedAt: string
}

export interface CreateRuleRequest {
  type: RuleType
  status?: RuleStatus
  trigger: RuleTriggerDto
  recommend: string
  bonus?: number
  script?: string
  advantages?: string[]
  abTest?: RuleAbTestDto | null
  card?: RuleCardDto | null
}

// ─── Finance / Payouts (Этап 3.5) ────────────────────────────────────────

export type PayoutBatchStatus = 'pending' | 'approved'

export interface PayoutBatchDto {
  id: string
  period: string
  status: PayoutBatchStatus
  pharmacists: number
  amount: number
  items: number
  reviewerId: string | null
  reviewerName: string | null
  approvedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface PayoutItemDto {
  id: string
  batchId: string
  pharmacistId: string
  pharmacistName: string
  pharmacy: string
  city: string
  receipts: number
  rules: number
  amount: number
  flag: string | null
}

// ─── Pharmacies + Pharmacists (Этап 3.4) ─────────────────────────────────

export type PharmacyGroup = 'pilot' | 'control' | 'rolled'

export interface ChainDto {
  id: string
  name: string
  color: string
  points: number
  group: PharmacyGroup
}

// Зеркало kz.epharm.pharmacies.dto.CreateChainRequest — id slug [a-z0-9_],
// color hex #RRGGBB (на сеть ссылаются аптеки через chainId).
export interface CreateChainRequest {
  id: string
  name: string
  color: string
  points?: number
  group: PharmacyGroup
}

export interface UpdateChainRequest {
  name?: string
  color?: string
  points?: number
  group?: PharmacyGroup
}

export interface PharmacyDto {
  id: string
  name: string
  chainId: string
  chainName: string
  city: string
  district: string
  addr: string
  group: PharmacyGroup
  pharmacists: number
  receipts30d: number
  gmv30d: number | null
  liftPct: number
  rulesAccepted: number
  active: boolean
  createdAt: string
  updatedAt: string
  /** Active POSM registry identities, not the complete physical/AnyDesk inventory. */
  registeredDeviceCount?: number | null
  onlineDeviceCount?: number | null
  deviceCountsObservedAt?: string | null
  deviceOnlineWindowSeconds?: number | null
  inventoryDeviceCount?: number | null
  inventorySource?: string | null
  inventoryUpdatedAt?: string | null
}

export interface CreatePharmacyRequest {
  name: string
  chainId: string
  city: string
  district?: string
  addr?: string
  group: PharmacyGroup
  active?: boolean
}

export interface UpdatePharmacyRequest {
  name?: string
  city?: string
  district?: string
  addr?: string
  group?: PharmacyGroup
  active?: boolean
  receipts30d?: number
  gmv30d?: number
  rulesAccepted?: number
  inventoryDeviceCount?: number | null
  inventorySource?: string | null
}

export type PharmacistTier = 'Silver' | 'Gold' | 'Platinum'
export type PharmacistStatus = 'active' | 'pending' | 'blocked'

export interface PharmacistCoverageDayDto {
  date: string
  total: number
  active7d: number
  sellers7d: number
  coveragePct: number
  joined: number
  /** Worked with ePharm on this very day. Absent from a backend older than 26.11.2026. */
  active1d?: number
  /** Share of `total` that worked on this very day, percent. Absent from an older backend. */
  coverage1dPct?: number
}

/** GET /api/admin/pharmacists/coverage: how many pharmacists work with ePharm, by day. */
export interface PharmacistCoverageDto {
  date: string
  total: number
  fromStandardN: number
  registered: number
  active7d: number
  sellers7d: number
  cabinet7d: number
  coveragePct: number
  daily: PharmacistCoverageDayDto[]
  generatedAt: string
  /** Worked with ePharm today so far. Absent from a backend older than 26.11.2026. */
  activeToday?: number
  coverageTodayPct?: number
}

export interface PharmacistDto {
  /** Last time the pharmacist worked with ePharm in the last 30 days (sale, tip shown, cabinet). */
  lastActiveAt?: string | null
  /** Сейчас за кассой (26.11.2026): касса на связи и назвала этого человека за последние 20 минут. Старый backend не шлёт. */
  atTillNow?: boolean
  /** Когда касса последний раз назвала этого человека; null: ни разу. */
  lastTillSeenAt?: string | null
  id: string
  name: string
  iin: string | null
  phone: string | null
  standardNIinMatchStatus?: 'MATCH' | 'MISMATCH' | 'UNKNOWN' | null
  standardNIinCheckedAt?: string | null
  standardNIdentityMatchMethod?: 'IIN' | 'NAME' | 'NONE' | null
  standardNIdentityMatchStatus?: 'MATCH' | 'MISMATCH' | 'UNKNOWN' | null
  standardNIdentityCheckedAt?: string | null
  pharmacyId: string
  pharmacyName: string
  city: string
  tier: PharmacistTier
  receipts30d: number | null
  /** Sum of `receipts30d`, ₸ (25.11.2026); null without finance access. */
  sales30d?: number | null
  rulesAccepted30d: number | null
  /** Credited by the wallet ledger in the last 30 days, ₸. */
  earned30d: number | null
  balance: number | null
  coursesDone: number
  coursesTotal: number
  status: PharmacistStatus
  hasPassword: boolean
  joinedAt: string
  createdAt: string
  updatedAt: string
  /** Where the IIN and the name on the card came from (26.11.2026); an older backend sends nothing. */
  iinSource?: IdentitySource
  nameSource?: IdentitySource
}

export type IdentitySource = 'registration' | 'standardn' | 'self' | 'hq'

export interface CreatePharmacistRequest {
  name: string
  iin: string
  phone: string
  password: string
  pharmacyId: string
  tier?: PharmacistTier
  status?: PharmacistStatus
}

export interface UpdatePharmacistRequest {
  name?: string
  phone?: string
  password?: string
  tier?: PharmacistTier
  balance?: number
  coursesDone?: number
  coursesTotal?: number
}

export interface ActivatePharmacistRequest {
  pharmacyId: string
}

export interface PosmPharmacistMappingDto {
  id: string
  pharmacyId: string
  pharmacyName: string
  externalUserId: string
  externalUserName: string | null
  pharmacistId: string
  pharmacistName: string
  active: boolean
  createdAt: string
  updatedAt: string
  revokedAt: string | null
}

/** «ИИН указали сами» (26.11.2026): what a pharmacist typed about themselves, for HQ to confirm. */
export type IdentityClaimStatus = 'pending' | 'confirmed' | 'rejected' | 'superseded'
export type IdentityClaimKind = 'person' | 'name'
export type IdentityClaimConflictCode =
  | 'iin_other_card'
  | 'iin_other_claim'
  | 'iin_in_directory'
  | 'mapping_exists'
  | 'directory_iin_differs'

export interface IdentityClaimConflictDto {
  code: IdentityClaimConflictCode
  pharmacistId?: string | null
  pharmacistName?: string | null
  pharmacyName?: string | null
  pharmacistStatus?: string | null
  directoryIin?: string | null
  directoryName?: string | null
}

export interface IdentityClaimDto {
  id: string
  kind: IdentityClaimKind
  status: IdentityClaimStatus
  pharmacyId: string | null
  pharmacyName: string | null
  standardNUserId: string | null
  /** The Standard-N user name as the till reported it. */
  standardNUserName: string | null
  iin: string
  fullName: string
  pharmacistId: string | null
  pharmacistName: string | null
  conflicts: IdentityClaimConflictDto[]
  directoryIin: string | null
  decidedByName: string | null
  decidedAt: string | null
  decisionReason: string | null
  createdAt: string
}

export interface ConfirmIdentityClaimRequest {
  iin: string
  fullName: string
}

export interface UnmappedPosmSellerDto {
  pharmacyId: string
  pharmacyName: string
  externalUserId: string
  externalUserName: string | null
  salesCount: number
  lastSeenAt: string
  reason?: string
  activePharmacistCount?: number
  observedNameCount?: number
}

export interface UpsertPosmPharmacistMappingRequest {
  pharmacyId: string
  externalUserId: string
  externalUserName?: string | null
  pharmacistId: string
}

// ─── Promo (Этап 3.3) ────────────────────────────────────────────────────
// Зеркало kz.epharm.promo.dto.* + PromoStatus.

export type PromoStatus = 'active' | 'draft' | 'paused' | 'archived'

/** Ценовой порог акции: «от minQty шт → price ₸» (+ разовый bonus ₸ за порог). */
export interface PromoTierDto {
  minQty: number
  price: number
  bonus: number
}

export interface PromoDto {
  id: string
  title: string
  status: PromoStatus
  brand: string
  period: string
  pharmacies: number
  budget: number
  /** Explicit financial mode; old API responses without it remain limited. */
  budgetUnlimited?: boolean
  spent: number
  kpi: string
  cover: string
  // Товарная акция (V022): линк на товар Medusa + снимок + даты.
  medusaProductId: string | null
  productName: string
  productImage: string | null
  /** EAN-13 продвигаемого товара (из Medusa variant.barcode) — ключ матчинга на кассе. */
  barcode: string | null
  barcodes?: string[]
  /** iPartID продвигаемого товара в кассе Стандарт-Н — ручной ключ матчинга. */
  ipartId: string | null
  /** Ручной override фото товара (поверх PIM/Medusa). null — берётся productImage. */
  overrideImage: string | null
  /** Ручной override описания товара (поверх PIM/Medusa). null — нет переопределения. */
  overrideDescription: string | null
  /** Ручной override характеристик (по строке; поверх keyFacts Medusa). null — нет. */
  overrideCharacteristics: string | null
  /** Цена товара из Medusa (read-only, обновляется каждый час — НЕ редактируется в админке). */
  price: number
  /** Единый бонус фармацевту за продажу (заменил многоуровневые пороги). */
  pharmacistBonus: number
  dateStart: string | null
  dateEnd: string | null
  /** Всегда один авто-собранный порог (legacy-поле; редактора порогов в кампании нет). */
  tiers: PromoTierDto[]
  createdBy: string
  createdAt: string
  updatedAt: string
}

export interface CreatePromoRequest {
  title: string
  status?: PromoStatus
  /** Optional first draft pair, created atomically with the campaign. */
  initialRecommendation?: {
    type: 'substitution' | 'crosssell'
    trigger: PromoRuleProductRef
  }
  brand?: string
  period?: string
  budget?: number
  budgetUnlimited?: boolean
  kpi?: string
  cover?: string
  medusaProductId?: string | null
  productName?: string
  productImage?: string | null
  /** EAN-13 продвигаемого товара (из Medusa) — ключ матчинга на кассе. */
  barcode?: string | null
  barcodes?: string[]
  /** iPartID продвигаемого товара в кассе Стандарт-Н — ручной ключ матчинга. */
  ipartId?: string | null
  overrideImage?: string | null
  overrideDescription?: string | null
  overrideCharacteristics?: string | null
  pharmacistBonus?: number
  dateStart?: string | null
  dateEnd?: string | null
}

export interface UpdatePromoRequest {
  status?: PromoStatus
  title?: string
  brand?: string
  period?: string
  budget?: number
  budgetUnlimited?: boolean
  kpi?: string
  cover?: string
  medusaProductId?: string | null
  productName?: string
  productImage?: string | null
  /** EAN-13 продвигаемого товара (из Medusa) — ключ матчинга на кассе. */
  barcode?: string | null
  barcodes?: string[]
  /** iPartID продвигаемого товара в кассе Стандарт-Н — ручной ключ матчинга. */
  ipartId?: string | null
  overrideImage?: string | null
  overrideDescription?: string | null
  overrideCharacteristics?: string | null
  pharmacistBonus?: number
  dateStart?: string | null
  dateEnd?: string | null
}

// ─── Campaign rules (T2) — авторинг правил замены/кросс-селла из кампании ──────
// Зеркало backend PromoRulesViewDto / PromoRulesConfigDto / PromoRuleProductRef.

/** Дополнительный препарат в multi-offer списке POSM. */
export interface PromoOfferProductRef {
  medusaProductId: string
  name: string
  /** Explicit reward for this offer; null/omitted inherits the legacy campaign reward. */
  bonus?: number | null
  brand?: string | null
  mnn?: string | null
  volume?: string | null
  price?: number | null
  barcode?: string | null
  barcodes?: string[]
  ipartId?: string | null
}

/** Ссылка на товар витрины внутри правила кампании (снимок имени/бренда/цены). */
export interface PromoRuleProductRef {
  medusaProductId: string
  name: string
  /** Missing on legacy rules; broad ACC triggers use an empty medusaProductId. */
  triggerKind?: PromoTriggerKind
  /** Stable ACC taxonomy key, never a mutable display label. */
  triggerValue?: string | null
  triggerLabel?: string | null
  triggerConditions?: PromoTriggerCondition[]
  /** Reward for the promoted campaign product in this pair (0 = no reward). */
  bonus?: number | null
  brand?: string | null
  mnn?: string | null
  volume?: string | null
  price?: number | null
  /** EAN-13 (из Medusa variant.barcode) — ключ матчинга этой пары на кассе. */
  barcode?: string | null
  barcodes?: string[]
  /** iPartID Стандарт-Н — ручной ключ матчинга этой пары на кассе. */
  ipartId?: string | null
  // ── Поля, которые видны в блоке рекомендации на кассе (per-pair) ──────────
  /** Скрипт ЭТОЙ пары: что сказать фармацевту и почему. */
  script?: string
  /** Преимущества (по строке). */
  advantages?: string[]
  /** Метка партнёра. */
  partnerLabel?: string | null
  /** Таблица-сравнение «было/стало». */
  comparison?: RuleComparisonRowDto[]
  /** До четырёх альтернатив к основному товару кампании — итого максимум пять. */
  additionalRecommendations?: PromoOfferProductRef[]
  /** Статус ЭТОЙ пары: true=«Активно», false=«Черновик». */
  active?: boolean
}

export interface PromoRulesConfigDto {
  /** Товары, которые ЗАМЕНЯЕТ продвигаемый товар (substitution). */
  replacements: PromoRuleProductRef[]
  /** Товары, ВМЕСТЕ с которыми продаётся продвигаемый товар (cross-sell). */
  crossSells: PromoRuleProductRef[]
  script: string
  advantages: string[]
  partnerLabel: string | null
  comparison: RuleComparisonRowDto[]
  /** Цель кампании (одна на всю кампанию): «N/target <label>» + бонус за цель. */
  goalLabel: string | null
  goalTarget: number | null
  goalBonus: number | null
}

export interface PromoRulesViewDto {
  promoId: string
  config: PromoRulesConfigDto
  ruleCount: number
  activeCount: number
}

export interface PromoChangesBundle {
  campaign: UpdatePromoRequest
  rules: PromoRulesConfigDto
}

export interface PromoChangesViewDto {
  promoId: string
  revision: number
  hasPendingChanges: boolean
  bundle: PromoChangesBundle
  conflict: boolean
  updatedAt: string | null
  updatedBy: string | null
  canSave: boolean
  canApply: boolean
  canConfigureBudget?: boolean
  readinessIssues: string[]
}

export interface UpdateRuleRequest {
  status?: RuleStatus
  trigger?: RuleTriggerDto
  recommend?: string
  bonus?: number
  script?: string
  advantages?: string[]
  abTest?: RuleAbTestDto | null
  /** Поставить true чтобы явно снять abTest (т.к. undefined = «не трогать»). */
  clearAbTest?: boolean
  card?: RuleCardDto | null
  /** Поставить true чтобы явно убрать богатую карточку. */
  clearCard?: boolean
}

// ─── Dashboard (Этап 3.6) — read-only сводка KPI ───
export interface TopRuleDto {
  id: string
  label: string
  convRate: number
  accepts: number
}

export interface TopPharmacyDto {
  id: string
  name: string
  city: string
  rulesAccepted: number
}

export interface TopProductDto {
  id: string
  name: string
  revenue: number
}

export interface DashboardSummaryDto {
  impressions: number
  accepts: number
  convRate: number
  activeRules: number
  totalRules: number
  paidOut: number
  pendingPayout: number
  pilotPharmacies: number
  avgLiftPct: number
  topRules: TopRuleDto[]
  topPharmacies: TopPharmacyDto[]
  topProducts: TopProductDto[]
  // 01.12.2026: one period for the whole Analytics page. Optional while an older backend answers.
  from?: string
  to?: string
  soldUnder2m?: number
  revenue?: number
  pharmacies?: number
  medianSecondsToSale?: number | null
  daily?: HintDayDto[]
  /** 01.12.2026: every sale of the active promo products by receipts. */
  promo?: PromoSalesDto | null
}

export interface PromoSalesDto {
  activePromos: number
  receipts: number
  revenue: number
  promoReceipts: number
  packs: number
  amount: number
  bonus: number
  pharmacies: number
  pharmacists: number
  /** 03.12.2026: receipts with at least one product offered by a tip. Optional while an older backend answers. */
  tipReceipts?: number
  daily: PromoDayDto[]
}

export interface PromoDayDto {
  date: string
  receipts: number
  revenue: number
  promoReceipts: number
  packs: number
  amount: number
  bonus: number
  tipReceipts?: number
}

/** The report by pharmacist for the period (GET /api/admin/dashboard/pharmacist-report). */
/** «Отчёт по промо-товарам» (Sasha, 05.12.2026): one row per active promo for the period. */
export interface PromoProductsReportDto {
  from: string
  to: string
  /** The same number of days right before the period: the trend. */
  prevFrom: string
  prevTo: string
  /** Days whose sales are still being computed. */
  missingDays: number
  /** The same for the days before the period: the trend is hidden while it is above zero. */
  prevMissingDays: number
  rows: PromoProductRowDto[]
}

export interface PromoProductRowDto {
  /** The promo id: the row links to its card. */
  id: string
  title: string
  /** The product when it reads differently from the title, else empty. */
  productName: string
  brand: string
  image: string | null
  /** Bonus to the pharmacist per pack. */
  bonus: number
  receipts: number
  packs: number
  amount: number
  pharmacies: number
  prevPacks: number
  prevAmount: number
  /** Tips of its substitutions and cross-sells shown on the tills. */
  shown: number
  /** Of them, the product was in the same receipt. */
  done: number
  doneAmount: number
  offers: PromoOfferStatDto[]
}

export interface PromoOfferStatDto {
  ruleId: string
  kind: 'substitution' | 'crosssell'
  /** The product or the group the till reacts to. */
  trigger: string
  status: 'active' | 'paused' | 'draft' | 'archived'
  shown: number
  done: number
  amount: number
}

export interface PharmacistReportDto {
  from: string
  to: string
  /** The 30 days of «активные дни»: they end on the last day of the period. */
  activeFrom: string
  activeTo: string
  /** Days whose sales are still being computed. */
  missingDays: number
  rows: PharmacistReportRowDto[]
  /** Receipts and tips without a known seller. */
  unknown: { receipts: number; amount: number; shown: number; accepted: number }
}

export interface PharmacistReportRowDto {
  id: string
  name: string
  pharmacyName: string
  city: string
  activeDays: number
  receipts: number
  packs: number
  amount: number
  promoPacks: number
  promoAmount: number
  shown: number
  accepted: number
  /** Sasha, 10.12.2026: bonuses earned in those days, whole tenge (credited to the balance as earned). */
  bonus: number
  /** Null: the pharmacy of the row is not in the division table. */
  division?: number | null
  /** The head of the division and the network manager (МАС); blank: unknown. */
  director?: string
  manager?: string
}

export type PharmacistEventKind = 'all' | 'shown' | 'accepted' | 'sales' | 'promo'

/** Each tip and each receipt behind one row (GET /api/admin/dashboard/pharmacist-report/events). */
export interface PharmacistEventsDto {
  counts: Record<PharmacistEventKind, number>
  page: number
  pageSize: number
  total: number
  entries: PharmacistEventDto[]
}

export interface PharmacistEventDto {
  type: 'tip' | 'sale'
  id: string
  at: string
  pharmacyName: string
  amount: number
  title: string
  triggerName: string | null
  accepted: boolean
  secondsToSale: number | null
  refund: boolean
  items: { name: string; qty: number; total: number; promo: boolean }[]
  tips: string[]
}

/** Tills with ePharm online: now and by Almaty day (GET /api/admin/dashboard/tills). */
/** How pharmacists use the cabinet in the period (GET /api/admin/dashboard/cabinet). */
export interface CabinetUsageShareDto {
  key: string
  people: number
}

export interface CabinetUsageDto {
  people: number
  visits: number
  activePharmacists: number
  /** Every day from the first counted one. */
  daily: { date: string; people: number; visits: number }[]
  sections: CabinetUsageShareDto[]
  sources: CabinetUsageShareDto[]
  devices: CabinetUsageShareDto[]
  errors: { text: string; count: number; people: number; lastAt: string }[]
}

export interface TillPresenceDto {
  onlineNow: number
  pharmaciesNow: number
  activePharmacies: number
  /** Only days with data, in order. */
  daily: TillPresenceDayDto[]
}

/**
 * Real coverage of one Almaty day against the central Standard-N database
 * (GET /api/admin/dashboard/standardn-coverage, owner 09.12.2026: «почему 537 аптек… почему 1 039»).
 */
export interface StandardNCoverageDayDto {
  date: string
  /** Pharmacies (Standard-N profiles) that sold that day. */
  snPharmacies: number
  /** Of them, those whose tills sent ePharm their own receipts that day. */
  coveredPharmacies: number
  snReceipts: number
  epharmReceipts: number
  /** People who sold that day, one per IIN. */
  snSellers: number
  recognized: number
  /** People who sold in the 30 days up to this day; fired people leave after a month, holidays stay. */
  snSellers30d: number
  recognized30d: number
  /** false for today: the day is not over. */
  complete: boolean
  /** Standard-N tills (workstations) that sold that day; 0 before tills were first read (11.12.2026). */
  snTills: number
  /** Of them, those whose own receipts reached ePharm from the till itself. */
  coveredTills: number
}

/** A till that sold in Standard-N while ePharm got none of its receipts (GET /api/admin/dashboard/standardn-tills). */
export interface StandardNTillGapDto {
  profileId: number
  /** Standard-N workstation id (SESSIONS.WS_ID). */
  wsId: number
  /** Names of the ePharm pharmacy cards of the profile (they carry the address); null when ePharm has none. */
  pharmacy: string | null
  city: string | null
  receipts: number
  /** Another till of the same pharmacy sent ePharm its receipts that day. */
  otherTillCovered: boolean
}

export interface StandardNTillsDto {
  /** The day shown: the last finished day with tills; null before tills were first read. */
  day: string | null
  tills: number
  coveredTills: number
  without: StandardNTillGapDto[]
}

export interface TillPresenceDayDto {
  date: string
  tills: number
  pharmacies: number
  activePharmacies: number
  /** false: the peak online at one moment from monitoring, so the day may have had more. */
  exact: boolean
}

/** Substitution tips of the period (GET /api/admin/dashboard/substitutions): one cell per pharmacist and pharmacy. */
export interface SubstitutionSellersDto {
  shown: number
  done: number
  amount: number
  cells: SubstitutionCellDto[]
  sellers: { id: string; name: string }[]
  pharmacies: SubstitutionPharmacyDto[]
}

export interface SubstitutionCellDto {
  /** Blank: the seller is unknown. */
  sellerId: string
  pharmacyId: string
  shown: number
  done: number
  amount: number
}

export interface SubstitutionPharmacyDto {
  id: string
  name: string
  /** Blank: unknown. */
  city: string
  /** Null: the pharmacy is not in the division table. */
  division: number | null
  director: string
  /** The pharmacy network manager (МАС); absent: unknown. */
  manager?: string
}

/** One pharmacist in one pharmacy: what they sold in a period (GET /api/admin/dashboard/sales). */
export interface SalesFiguresDto {
  receipts: number
  /** Every receipt, refunds excluded, ₸. */
  amount: number
  /** Receipt lines of the active promo products, ₸. */
  promoAmount: number
  /** Products sold by an ePharm tip and their offer prices, ₸. */
  tipSold: number
  tipAmount: number
}

export interface SalesCellDto {
  /** Blank: receipts whose seller is unknown. */
  sellerId: string
  pharmacyId: string
  now: SalesFiguresDto
  /** As many days right before the chosen ones. */
  before: SalesFiguresDto
}

export interface SalesDayDto {
  date: string
  receipts: number
  amount: number
  promoAmount: number
  tipAmount: number
}

/** «Эффективность продаж» (Sasha, 14.12.2026): sales, promo and promo by tips, with the days before, by place. */
export interface SalesReportDto {
  from: string
  to: string
  previousFrom: string
  previousTo: string
  missingDays: number
  previousMissingDays: number
  cells: SalesCellDto[]
  daily: SalesDayDto[]
  sellers: { id: string; name: string }[]
  pharmacies: SubstitutionPharmacyDto[]
  /** The whole network from Standard-N (every till), without today; null while no day of it is loaded. */
  network?: SalesNetworkDto | null
  /** Share of the Standard-N receipts that reached ePharm, %, in the chosen days and the days before. */
  coverage?: { nowPct: number | null; beforePct: number | null }
}

export interface SalesNetworkFiguresDto {
  receipts: number
  amount: number
  promoAmount: number
}

export interface SalesNetworkDto {
  from: string
  to: string
  previousFrom: string
  previousTo: string
  days: number
  heldDays: number
  previousHeldDays: number
  /** Both periods fully loaded: only then is a growth honest. */
  complete: boolean
  cells: { pharmacyId: string; now: SalesNetworkFiguresDto; before: SalesNetworkFiguresDto }[]
  daily: { date: string; receipts: number; amount: number; promoAmount: number }[]
  pharmacies: SubstitutionPharmacyDto[]
}

/** Settings → «API для дашбордов»: never the key itself, only its last four characters. */
export interface PublicApiKeyStatusDto {
  enabled: boolean
  keyEnding?: string | null
  setBy?: string | null
  setAt?: string | null
  lastUsedAt?: string | null
}

/** One Almaty day of the period (YYYY-MM-DD); days without tips come as zeros. */
export interface HintDayDto {
  date: string
  shown: number
  sold: number
  soldUnder2m: number
  revenue: number
  pharmacies: number
}

// ─── Аналитика «Показано рекомендаций» (V032) — конверсия показ→продажа + время до продажи ───
export interface TimeBucketDto {
  label: string
  count: number
}

/** Строка журнала: показ рекомендации ИЛИ продажа (из двух наших таблиц). */
export interface LogEntryDto {
  id: string
  type: string // "show" | "sale" (одна строка = одна позиция чека)
  at: string // точное время события (ISO/UTC)
  title: string // что РЕКОМЕНДОВАЛИ (показ) / товар-позиция чека (продажа)
  triggerName: string | null // что ВЫБРАЛ покупатель — товар-триггер (только показ)
  pharmacyId: string
  pharmacyName: string
  pharmacistId: string
  pharmacistName: string
  amount: number // показ: ожидаемая сумма; продажа: сумма ЭТОЙ позиции
  converted: boolean // показ: продан ли рекомендованный товар
  secondsToSale: number | null // показ/позиция: через сколько секунд после показа продан
  units: number | null // продажа: количество единиц ЭТОЙ позиции; null для показа
  saleId: string | null // id чека — связь позиций одного чека (для проверки чека); null для показов
  receiptStatus?: string | null // Explicit backend completion status; absent on legacy API responses.
  pharmacistSource?:
    | 'legacy'
    | 'posm_internal'
    | 'standardn_explicit_mapping'
    | 'standardn_rps_binding'
    | 'standardn_name_match'
    | 'standardn_unmapped'
    | 'unresolved'
    | null
}

export interface RecommendationAnalyticsDto {
  windowDays: number
  shown: number
  converted: number
  convRate: number
  convertedUnder2m: number
  avgSecondsToSale: number | null
  medianSecondsToSale: number | null
  attributedRevenue: number
  buckets: TimeBucketDto[]
  log: LogEntryDto[]
  page: number // 0-based
  pageSize: number
  totalElements: number
  /** A long period: the journal length is an estimate. */
  totalEstimated?: boolean
  totalPages: number
  from?: string
  to?: string
}

// ─── Lift (Этап 3.6) — pilot vs control аналитика ───
export interface LiftSegmentDto {
  name: string
  liftPct: number
  pharmacies: number
}

export interface LiftSummaryDto {
  networkLiftPct: number
  pValue: number | null
  /** true → нет показов в pilot и/или control: lift/pValue недостоверны. */
  insufficientData: boolean
  pilotCount: number
  controlCount: number
  rolledCount: number
  pilotReceipts30d: number
  controlReceipts30d: number
  segments: LiftSegmentDto[]
}

// ─── LMS (Этап 3.6) — обучающие курсы ───
export type CourseStatus = 'published' | 'draft' | 'archived'
export type CourseLessonKind =
  | 'text'
  | 'video'
  | 'pdf'
  | 'presentation'
  | 'image'
  | 'audio'
  | 'link'
  | 'interactive'
  | 'quiz'
  | 'test'
  | 'practice'
  | 'assignment'
  | 'live'

export type CourseLiveProvider = 'youtube' | 'vimeo' | 'teams' | 'zoom' | 'custom'
export type CourseLiveStatus = 'scheduled' | 'live' | 'ended'

export interface CourseLivePollOption {
  id: string
  label: string
}

export interface CourseLivePoll {
  id: string
  prompt: string
  options: CourseLivePollOption[]
  active: boolean
}

export interface CourseQuizQuestionDto {
  id: string
  prompt: string
  options: string[]
  correctOption: number | null
  explanation: string
  /** Lesson the question checks; a failed test names these lessons to repeat. */
  lessonId?: string
}

export interface CourseLessonAttachmentDto {
  id: string
  title: string
  fileName: string
  contentType: string
  mediaUrl: string
  sizeBytes: number
  createdAt: string
  kind: 'image' | 'video' | 'audio' | 'document'
}

export interface CourseLessonDto {
  id: string
  title: string
  description: string
  content: string
  kind: CourseLessonKind
  videoUrl: string | null
  externalUrl: string | null
  liveProvider: CourseLiveProvider | null
  liveStatus: CourseLiveStatus | null
  liveStartAt: string | null
  liveEndAt: string | null
  liveChatEnabled: boolean
  liveQaEnabled: boolean
  liveReactionsEnabled: boolean
  livePolls: CourseLivePoll[]
  required: boolean
  minimumWatchPct: number | null
  quizQuestions: CourseQuizQuestionDto[]
  quizPassingScore: number
  /** Test lessons: questions per attempt drawn from the bank; null asks every question. */
  quizDrawCount?: number | null
  quizScore?: number | null
  quizAttempts?: number
  attachments: CourseLessonAttachmentDto[]
  durationMin: number
  order: number
  createdAt: string
  updatedAt: string
  progressPct?: number | null
  lastPositionSeconds?: number | null
  startedAt?: string | null
  completedAt?: string | null
}

export interface CourseDto {
  id: string
  title: string
  description: string
  status: CourseStatus
  category: string
  lessons: number
  durationMin: number
  enrolled: number
  completed: number
  bonus: number
  lessonItems: CourseLessonDto[]
  createdAt: string
  updatedAt: string
}

export interface CreateCourseRequest {
  title: string
  status?: CourseStatus
  category?: string
  description?: string
  lessons?: number
  durationMin?: number
  bonus?: number
}

export interface UpdateCourseRequest {
  title?: string
  status?: CourseStatus
  category?: string
  description?: string
  lessons?: number
  durationMin?: number
  bonus?: number
}

export interface CreateCourseLessonRequest {
  title: string
  description?: string
  content?: string
  kind?: CourseLessonKind
  externalUrl?: string | null
  liveProvider?: CourseLiveProvider | null
  liveStatus?: CourseLiveStatus | null
  liveStartAt?: string | null
  liveEndAt?: string | null
  liveChatEnabled?: boolean
  liveQaEnabled?: boolean
  liveReactionsEnabled?: boolean
  livePolls?: CourseLivePoll[]
  required?: boolean
  minimumWatchPct?: number | null
  quizQuestions?: Array<{
    id?: string | null
    prompt: string
    options: string[]
    correctOption: number
    explanation?: string
    lessonId?: string | null
  }>
  quizPassingScore?: number
  quizDrawCount?: number | null
  durationMin?: number
}

export interface UpdateCourseLessonRequest {
  title?: string
  description?: string
  content?: string
  kind?: CourseLessonKind
  externalUrl?: string | null
  clearExternalUrl?: boolean
  liveProvider?: CourseLiveProvider | null
  liveStatus?: CourseLiveStatus | null
  liveStartAt?: string | null
  liveEndAt?: string | null
  clearLiveSchedule?: boolean
  liveChatEnabled?: boolean
  liveQaEnabled?: boolean
  liveReactionsEnabled?: boolean
  livePolls?: CourseLivePoll[]
  clearLiveSettings?: boolean
  required?: boolean
  minimumWatchPct?: number | null
  clearMinimumWatchPct?: boolean
  quizQuestions?: CreateCourseLessonRequest['quizQuestions']
  quizPassingScore?: number
  /** 0 turns the bank off: every question is asked. */
  quizDrawCount?: number
  clearQuiz?: boolean
  durationMin?: number
  clearVideo?: boolean
}

export interface CourseLiveMessageDto {
  id: string
  authorName: string
  authorType: 'admin' | 'pharmacist'
  kind: 'comment' | 'question'
  body: string
  pinned: boolean
  mine: boolean
  createdAt: string
}

export interface CourseLivePollOptionResultDto {
  id: string
  label: string
  votes: number
  percent: number
}

export interface CourseLivePollResultDto {
  id: string
  prompt: string
  active: boolean
  options: CourseLivePollOptionResultDto[]
  totalVotes: number
  myOptionId: string | null
}

export interface CourseLiveRoomDto {
  lessonId: string
  title: string
  description: string
  provider: CourseLiveProvider
  status: CourseLiveStatus
  startsAt: string | null
  endsAt: string | null
  streamUrl: string | null
  chatEnabled: boolean
  qaEnabled: boolean
  reactionsEnabled: boolean
  participantCount: number
  messages: CourseLiveMessageDto[]
  polls: CourseLivePollResultDto[]
  reactions: Record<string, number>
  serverTime: string
}

// ─── Screens (Этап 3.6) — indoor-DOOH плейлисты + слайды (read-only; редактор в Этапе 5) ───
export type PlaylistStatus = 'active' | 'draft' | 'archived'
export type SlideKind = 'video' | 'image'

export interface PlaylistDto {
  id: string
  name: string
  status: PlaylistStatus
  slidesCount: number
  durationSec: number
  pharmacies: number
  /** Назначение (V016): null = все экраны (глобальный), иначе id конкретной аптеки/экрана. */
  pharmacyId: string | null
  createdAt: string
  updatedAt: string
}

export interface SlideDto {
  id: string
  title: string
  kind: SlideKind
  durationSec: number
  mediaUrl: string
  playlistId: string | null
  position: number
}

/** Один ролик упорядоченного эфира (до 12 позиций). */
export interface ActiveSlideDto {
  id: string
  url: string
  kind: SlideKind
  durationSec: number
  title: string
  /** Нулевая позиция; в UI отображается как слот 1..12. */
  position: number
  /** Для дочернего профиля: ролик взят из общего плейлиста. */
  inherited?: boolean
}
export interface ActivePlaylistDto {
  playlistId: string | null
  name: string
  slides: ActiveSlideDto[]
}

export interface BroadcastProfileSummaryDto {
  id: string
  name: string
  defaultProfile: boolean
  assignedPharmacies: number
}

export interface BroadcastProfileDto {
  id: string
  name: string
  defaultProfile: boolean
  assignedPharmacyIds: string[]
  /** Эффективные слоты: собственные ролики плюс наследуемые из общего профиля. */
  slides: ActiveSlideDto[]
}

// Зеркало kz.epharm.screens.dto.* (управление экранами, ТЗ §3.3)
export interface CreatePlaylistRequest {
  name: string
  status?: PlaylistStatus
}

export interface UpdatePlaylistRequest {
  name?: string
  status?: PlaylistStatus
  /** Применить назначение (V016). true → задать targetPharmacyId (в т.ч. null = все экраны). */
  setTarget?: boolean
  /** Целевая аптека/экран; null = все экраны. Действует только при setTarget=true. */
  targetPharmacyId?: string | null
}

export interface AssignSlideRequest {
  playlistId: string | null
  position?: number
}

// ─── Connected registers (T4) — heartbeat подключённых касс (POSM-плеер) ──────
export interface ConnectedDeviceDto {
  deviceId: string
  pharmacyId: string | null
  pharmacyName: string | null
  pharmacyAddress: string | null
  pharmacyCity: string | null
  pharmacyStreetAddress: string | null
  monitorCount: number | null
  hasClientScreen: boolean | null
  appVersion: string | null
  /** Client-reported diagnostic only, never proof of a trusted employee identity. */
  staffAuthStatus?: string | null
  /** Native cashier context diagnostic, independent of login and financial identity proof. */
  staffSourceStatus?: string | null
  lastSeen: string
}

export interface ConnectedScreensDto {
  total: number
  devices: ConnectedDeviceDto[]
}

export interface ConnectedScreensSummaryDto {
  total: number
  observedAt: string
}

export interface PosmCoverageGapDto {
  pharmacyId: string
  pharmacyName: string
  city: string
  address: string
}

export interface PosmCoverageDto {
  activePharmacies: number
  provisionedPharmacies: number
  onlinePharmacies: number
  onlineRegisters: number
  unprovisionedPharmacies: PosmCoverageGapDto[]
  observedAt: string
}

// ─── «Кассы и экраны»: все кассы сети одним снимком ──────────────────────────
/** online: пульс не старше TTL; offline: была на связи за последние дни; stale: давно не выходила. */
export type FleetRegisterState = 'online' | 'offline' | 'stale'
/** Откуда касса берёт эфир экрана покупателя, по приоритету выбора. */
export type ScreenPlaylistSource = 'pharmacy' | 'profile' | 'broadcast' | 'legacy_global' | 'none'

export interface ScreenFleetRegisterDto {
  deviceId: string
  pharmacyId: string | null
  pharmacyName: string | null
  chainName: string | null
  city: string | null
  address: string | null
  /** false: аптека закрыта в справочнике, а ключ кассы ещё действует. */
  pharmacyActive: boolean | null
  /** false: касса на связи без своего ключа (старый общий ключ). */
  registered: boolean
  registeredAt: string | null
  state: FleetRegisterState
  lastSeen: string | null
  /** Версия, мониторы и статусы известны только у касс на связи. */
  appVersion: string | null
  monitorCount: number | null
  hasClientScreen: boolean | null
  staffAuthStatus: string | null
  staffSourceStatus: string | null
  playlistId: string | null
  playlistSource: ScreenPlaylistSource
  /** Чеки этой кассы за сегодня (Алматы) и за 7 дней: касса пишет свой номер в каждый чек. */
  salesToday: number
  sales7d: number
  /** Последний чек этой кассы за 7 дней; null: за неделю чеков с неё не было. */
  lastSaleAt: string | null
  /** Чеки аптеки целиком, со всех её касс. */
  pharmacyLastSaleAt: string | null
  pharmacySalesToday: number
  pharmacySales7d: number
}

export interface ScreenFleetPlaylistDto {
  id: string
  name: string
  durationSec: number
  slides: ActiveSlideDto[]
}

export interface ScreenFleetSummaryDto {
  activePharmacies: number
  pharmaciesWithRegisters: number
  registers: number
  online: number
  offline: number
  stale: number
  clientScreens: number
  standardNUnavailable: number
  onlinePharmaciesWithoutSalesToday: number
}

export interface ScreenFleetDto {
  observedAt: string
  staleAfterDays: number
  /** false: продажи прочитать не удалось, нули не значат «продаж нет». */
  salesAvailable: boolean
  summary: ScreenFleetSummaryDto
  registers: ScreenFleetRegisterDto[]
  playlists: ScreenFleetPlaylistDto[]
  pharmaciesWithoutRegisters: PosmCoverageGapDto[]
}

// ─── Задания кассам без AnyDesk (kz.epharm.posm.commands, V117) ───
/** Фиксированный список: касса выполняет только то, что в неё зашито. */
export type TillCommandAction = 'diagnostics' | 'restart' | 'brightness' | 'second_screen'
/** pending: ждёт кассу; delivered: касса взяла; done/failed: ответ кассы; expired: срок вышел. */
export type TillCommandStatus = 'pending' | 'delivered' | 'done' | 'failed' | 'expired'

export interface CreateTillCommandRequest {
  pharmacyId: string
  deviceId: string
  action: TillCommandAction
}

export interface TillCommandDto {
  id: string
  pharmacyId: string
  deviceId: string
  action: TillCommandAction
  /** Яркость рабочего экрана, только у brightness. */
  percent?: number | null
  status: TillCommandStatus
  requestedBy: string
  createdAt: string
  /** Ждёт кассу: до какого времени касса может взять. Взято: до какого времени ждём ответ. */
  expiresAt: string
  deliveredAt: string | null
  finishedAt: string | null
  resultMessage: string | null
  /** true, пока архив диагностики можно скачать (хранится 14 дней). */
  artifactAvailable: boolean
  /** Размер архива; остаётся и после удаления архива. */
  artifactBytes: number | null
}

// ─── Уведомления фармацевтам на кассах (POSM 1.0.99, /api/admin/posm-messages, только HQ) ───
export type PosmMessageAudience = 'all' | 'pharmacies' | 'pharmacists' | 'course'

export interface CreatePosmMessageRequest {
  title: string
  text: string
  audience: PosmMessageAudience
  pharmacyIds?: string[]
  pharmacistIds?: string[]
  /** Сколько дней кассы показывают уведомление (1-30, по умолчанию 7). */
  days?: number
  /** Курс для «не прошли курс» (id программы обучения). */
  programId?: string
  /** Любым адресатам: только тем, кто сидит за кассой в момент отправки. */
  onlyAtTill?: boolean
  /** Заголовок и текст на казахском, оба или ни одного: их касса покажет тем, кто выбрал казахский в кабинете. */
  titleKk?: string
  textKk?: string
}

/** Кому уйдёт уведомление: то же тело, что у отправки, без заголовка, текста и срока (для подсчёта до отправки). */
export type PosmAudienceRequest = Omit<CreatePosmMessageRequest, 'title' | 'text' | 'days' | 'titleKk' | 'textKk'>

export interface PosmMessageDto {
  id: string
  title: string
  text: string
  audience: PosmMessageAudience
  /** Выбранные аптеки или сотрудники; 0 для «всем». */
  targetCount: number
  /** Названия первых выбранных (не больше пяти). */
  targetNames: string[]
  /** Активные карточки фармацевтов в выборке на момент отправки. */
  recipientsTotal: number
  /** Сколько человек увидели уведомление на кассе. */
  shownCount: number
  /** Сколько человек закрыли его крестиком. */
  closedCount: number
  createdAt: string
  createdBy: string
  expiresAt: string
  withdrawnAt: string | null
  withdrawnBy: string | null
  /** Кассы ещё показывают: не снято и срок не прошёл. */
  active: boolean
  /** Ушло только тем, кто был за кассой в момент отправки; людей выбрали тогда и запомнили. Старый backend не шлёт. */
  onlyAtTill?: boolean
  /** Курс уведомления «не прошли курс» и его название на момент отправки. */
  programId?: string | null
  programName?: string | null
  /** Заголовок и текст на казахском, если их написали. Старый backend не шлёт. */
  titleKk?: string | null
  textKk?: string | null
}

/** Фармацевт в поиске адресатов: только то, чем отличить однофамильцев (телефон и ИИН ищутся, но не приходят). */
export interface PosmPersonDto {
  id: string
  name: string
  pharmacyName: string
  city: string
  address: string
  /** Последние четыре цифры телефона. */
  phoneTail: string | null
  status: PharmacistStatus
  /** Сейчас за кассой. */
  atTillNow: boolean
  /** Когда последний раз был за кассой; null: ни разу. */
  lastTillSeenAt: string | null
}

/** GET /api/admin/posm-messages/pharmacists: всего найдено и первые из них. */
export interface PosmPharmacistSearchDto {
  total: number
  items: PosmPersonDto[]
}

/** GET /api/admin/posm-messages/courses: курс, который ещё не прошли. */
export interface PosmCourseOptionDto {
  id: string
  name: string
  /** Сколько человек ещё не прошли (не завершено, не на паузе, не отменено). */
  openCount: number
  /** Единый срок всех открытых заданий (дата, Алматы); null: сроки разные или их нет. */
  dueOn: string | null
}

/** POST /api/admin/posm-messages/preview: кому уйдёт уведомление, до отправки. */
export interface PosmMessagePreviewDto {
  audience: PosmMessageAudience
  /** Сколько человек получат. */
  recipients: number
  /** Из адресатов сейчас за кассой: они увидят уведомление за минуту-две. */
  atTillNow: number
  /** true: людей выбирают при отправке и запоминают (курс или «только за кассой»). */
  frozen: boolean
  /** Первые по алфавиту; пусто для «всем» и «аптекам». */
  sample: PosmPersonDto[]
  sampleMore: number
  /** Сколько минут после проверки кассы человек считается «за кассой». */
  windowMinutes: number
}

// ─── «Сейчас за кассой» (GET /api/admin/posm-at-till, только HQ) ───
export interface AtTillItemDto {
  pharmacistId: string
  name: string
  phoneTail: string | null
  homePharmacyId: string | null
  homePharmacyName: string
  /** Аптека кассы, за которой человек сидит сейчас (может быть не его). */
  pharmacyId: string
  pharmacyName: string
  city: string
  address: string
  /** Имя компьютера кассы. */
  deviceId: string
  /** С какого времени человек за этой кассой (без перерыва дольше 20 минут). */
  since: string
  /** Когда касса последний раз назвала этого человека. */
  seenAt: string
}

export interface AtTillListDto {
  observedAt: string
  windowMinutes: number
  /** Всего за кассами сейчас, до фильтров. */
  total: number
  /** После фильтров. */
  shown: number
  items: AtTillItemDto[]
}

// ─── AI-Exam (Этап 3.6) — банк вопросов (результаты/сертификаты в Этапе 4) ───
export type ExamQuestionKind = 'factual' | 'comparative' | 'scenario'

export interface ExamQuestionDto {
  id: string
  prompt: string
  kind: ExamQuestionKind
  category: string
  keywords: string[]
  difficulty: number
  createdAt: string
  updatedAt: string
}

export interface CreateExamQuestionRequest {
  prompt: string
  kind?: ExamQuestionKind
  category?: string
  keywords?: string[]
  difficulty?: number
}

export interface UpdateExamQuestionRequest {
  prompt?: string
  kind?: ExamQuestionKind
  category?: string
  keywords?: string[]
  difficulty?: number
}

// ─── Receipts / Reconcile (ТЗ §3.5) ──────────────────────────────────────
// Зеркало kz.epharm.receipts.dto.*
export type ReceiptStatus = 'pending' | 'moderation_required' | 'flagged' | 'approved' | 'rejected'

export interface ReceiptDto {
  id: string
  pharmacistId: string
  pharmacistName: string
  pharmacyId: string
  pharmacyName: string
  photoUrl: string | null
  parsedSku: string
  parsedAmount: number
  parsedCashier: string
  parsedAt: string | null
  status: ReceiptStatus
  autoApproved: boolean
  flagReason: string | null
  pendingBonusId: string | null
  /** CSV id акций (pr_*), заявленных фармацевтом при загрузке чека (контекст для модератора). */
  claimedPromoIds: string | null
  expectedAmount: number | null
  bonus: number | null
  bonusCredited: number
  source: string
  confirmedByLog: boolean
  confirmedByExcel: boolean
  reviewer: string | null
  reviewedAt: string | null
  createdAt: string
}

export interface ReconcileSummaryDto {
  queue: number
  moderationRequired: number
  flagged: number
  approved: number
  rejected: number
  autoApproved: number
}

export interface ExcelImportResultDto {
  importId: string
  fileName: string
  rowsTotal: number
  rowsMatched: number
}

// ── Витрина каталога (Medusa, read-only в админке) ──────────────────────────
// Зеркало backend MobileCatalogProductDto/MobileCatalogPageDto. Цена/бренд/фото
// nullable — реальный каталог наполняется постепенно.
export interface StorefrontProductDto {
  id: string
  name: string
  brand: string | null
  mnn: string | null
  rxOtc: string | null
  price: number | null
  currency: string
  imageUrl: string | null
  barcode: string | null
  barcodes?: string[]
  ipartId?: string | null
  category: string | null
  priceMin?: number | null
  priceMax?: number | null
  pharmacyPriceCount?: number | null
}

/** Зеркало backend MobileCatalogDetailDto — деталь товара витрины (описание + характеристики). */
export interface StorefrontProductDetailDto {
  id: string
  name: string
  brand: string | null
  mnn: string | null
  atc: string | null
  rxOtc: string | null
  price: number | null
  currency: string
  imageUrl: string | null
  images: string[]
  barcode: string | null
  barcodes?: string[]
  ipartId?: string | null
  category: string | null
  country: string | null
  manufacturer: string | null
  description: string | null
  keyFacts: string[]
  priceMin?: number | null
  priceMax?: number | null
  pharmacyPriceCount?: number | null
}

export interface StorefrontPageDto {
  items: StorefrontProductDto[]
  total: number
  limit: number
  offset: number
}

// ─── Banners (п.5) — баннеры главного экрана мобильного приложения ──────────
// Зеркало kz.epharm.banners.dto.* (BannerDtos.kt). Картинка грузится отдельно
// (POST /image → imageUrl), затем её URL передаётся в create/update.
export type BannerStatus = 'active' | 'draft' | 'archived'

/** Админская карточка баннера (все статусы). */
export interface BannerDto {
  id: string
  title: string
  subtitle: string | null
  imageUrl: string
  detailMd: string | null
  status: BannerStatus
  position: number
  createdAt: string
  updatedAt: string
}

/** Создание баннера. status по умолчанию draft на backend. */
export interface CreateBannerRequest {
  title: string
  subtitle?: string | null
  imageUrl?: string | null
  detailMd?: string | null
  status?: BannerStatus
  position?: number
}

/** Частичное обновление: только не-null поля (null/undefined = «не трогать»). */
export interface UpdateBannerRequest {
  title?: string
  subtitle?: string | null
  imageUrl?: string | null
  detailMd?: string | null
  status?: BannerStatus
  position?: number
}

/** Ответ загрузки картинки баннера (POST /api/admin/banners/image). */
export interface BannerImageUploadDto {
  imageUrl: string
}

// ─── Training programs ───────────────────────────────────────────────────
// Mirrors kz.epharm.training.dto and is shared by the operational admin UI.
export type TrainingFormat = 'online' | 'hybrid' | 'offline'
export type TrainingProgramStatus =
  'draft' | 'review' | 'scheduled' | 'published' | 'paused' | 'completed' | 'archived'
export type TrainingStageType =
  'material' | 'online_course' | 'test' | 'ai_exam' | 'offline_event' | 'manual_review'
export type TrainingStageStatus =
  'locked' | 'available' | 'in_progress' | 'waiting_review' | 'completed' | 'failed' | 'skipped'
export type TrainingAssignmentStatus =
  | 'scheduled'
  | 'not_started'
  | 'in_progress'
  | 'waiting_online'
  | 'waiting_test'
  | 'waiting_exam'
  | 'waiting_event_selection'
  | 'waiting_offline'
  | 'waiting_attendance'
  | 'waiting_review'
  | 'retake_required'
  | 'completed'
  | 'overdue'
  | 'paused'
  | 'cancelled'
export type TrainingPriority = 'low' | 'normal' | 'high' | 'critical'
export type OfflineEventStatus =
  'draft' | 'registration' | 'scheduled' | 'in_progress' | 'completed' | 'cancelled' | 'archived'
export type EventParticipantStatus =
  | 'registered'
  | 'confirmed'
  | 'attended'
  | 'late'
  | 'no_show'
  | 'excused'
  | 'cancelled'
  | 'waitlisted'
export type AttendanceMethod = 'manual' | 'qr'
export type CertificateStatus = 'valid' | 'expired' | 'revoked' | 'replaced'
export type DuplicateAssignmentPolicy = 'skip' | 'update_deadline' | 'repeat'

export interface TrainingCapabilitiesDto {
  canManagePrograms: boolean
  canManageAssignments: boolean
  canManageEvents: boolean
  canMarkAttendance: boolean
  canAdjustRewards: boolean
  canRecordResults: boolean
  canManagePreferences: boolean
  canExport: boolean
  regionalScope: string[]
}

export interface TrainingDashboardDto {
  activePrograms: number
  totalAssignments: number
  notStarted: number
  inProgress: number
  completed: number
  overdue: number
  completionRatePct: number
  averageScore: number | null
  certificates: number
  rewardsIssued: number | null
  attendanceConfirmed: number
  noShows: number
  byFormat: Partial<Record<TrainingFormat, number>>
  capabilities: TrainingCapabilitiesDto
}

export interface TrainingProgramStageDto {
  id: string
  key: string
  type: TrainingStageType
  title: string
  order: number
  required: boolean
  unlockAfterKey: string | null
  deadlineDays: number | null
  passingScore: number | null
  maxAttempts: number | null
  bonus: number
  manualReview: boolean
  applicableFormats: TrainingFormat[]
  contentUrl: string | null
}

export interface TrainingProgramDto {
  id: string
  name: string
  shortDescription: string
  description: string
  coverUrl: string | null
  certificateEpharmLogoUrl: string | null
  certificatePartnerLogoUrl: string | null
  certificateSignerName: string
  certificateValidityMonths: number
  certificateTemplate: string
  category: string
  manufacturer: string
  brand: string
  product: string
  language: string
  managerId: string | null
  managerName: string | null
  allowedFormats: TrainingFormat[]
  startsAt: string | null
  endsAt: string | null
  normativeDays: number
  tags: string[]
  status: TrainingProgramStatus
  version: number
  versionId: string
  onlineCourseId: string | null
  passingScore: number
  maxAttempts: number
  completionBonus: number
  stages: TrainingProgramStageDto[]
  /** Assignments of the current version and how many of them are completed. */
  assignments: number
  completedAssignments: number
  /** Began the course and have not finished it. */
  startedAssignments: number
  createdAt: string
  updatedAt: string
}

export interface TrainingReportColumnDto {
  key: string
  label: string
  type: 'TEXT' | 'NUMBER' | 'PERCENT' | 'TIME' | 'LINK'
  width: number
}

export interface TrainingReportSheetDto {
  key: string
  name: string
  columns: TrainingReportColumnDto[]
  rows: (string | number | null)[][]
  /** «Итого»; null for a list of people. */
  total: (string | number | null)[] | null
}

/** «Отчёты» of the training section: the same sheets the Excel file gets (INK-705). */
export interface TrainingReportDto {
  title: string
  generatedAt: string
  people: number
  counts: Record<string, number>
  outsidePeriod: number
  excluded: number
  daily: { date: string; people: number }[]
  cities: string[]
  networks: string[]
  /** Number 0: pharmacies that are not in the division table. */
  divisions: { number: number; director: string }[]
  /** Network managers (МАС) with the divisions of their pharmacies. */
  managers: { name: string; divisions: number[] }[]
  sheets: TrainingReportSheetDto[]
}

export interface CreateTrainingStageRequest {
  key: string
  type: TrainingStageType
  title: string
  order: number
  required?: boolean
  unlockAfterKey?: string | null
  deadlineDays?: number | null
  passingScore?: number | null
  maxAttempts?: number | null
  bonus?: number
  manualReview?: boolean
  applicableFormats?: TrainingFormat[]
  contentUrl?: string | null
}

export interface CreateTrainingProgramRequest {
  name: string
  shortDescription?: string
  description?: string
  coverUrl?: string | null
  certificateEpharmLogoUrl?: string | null
  certificatePartnerLogoUrl?: string | null
  certificateSignerName?: string
  certificateValidityMonths?: number
  category?: string
  manufacturer?: string
  brand?: string
  product?: string
  language?: string
  managerId?: string | null
  allowedFormats: TrainingFormat[]
  startsAt?: string | null
  endsAt?: string | null
  normativeDays?: number
  tags?: string[]
  status?: TrainingProgramStatus
  onlineCourseId?: string | null
  passingScore?: number
  maxAttempts?: number
  completionBonus?: number
  stages?: CreateTrainingStageRequest[]
}

export type UpdateTrainingProgramRequest = Partial<CreateTrainingProgramRequest> & {
  clearCoverUrl?: boolean
  clearCertificateEpharmLogoUrl?: boolean
  clearCertificatePartnerLogoUrl?: boolean
  clearManager?: boolean
  clearStartsAt?: boolean
  clearEndsAt?: boolean
  clearOnlineCourseId?: boolean
}

export interface OfflineEventDto {
  id: string
  programId: string
  programVersionId: string
  programName: string
  title: string
  eventType: string
  startsAt: string
  endsAt: string
  timezone: string
  region: string
  city: string
  address: string
  mapUrl: string | null
  trainerId: string | null
  trainerName: string | null
  organizer: string
  capacity: number
  occupied: number
  registrationDeadline: string | null
  status: OfflineEventStatus
  materialsUrl: string | null
  comment: string
  createdAt: string
  updatedAt: string
}

export interface TrainingEventQrDto {
  eventId: string
  token: string
  payload: string
  checkInCode: string
}

export interface CreateOfflineEventRequest {
  programId: string
  title: string
  eventType?: string
  startsAt: string
  endsAt: string
  timezone?: string
  region?: string
  city?: string
  address?: string
  mapUrl?: string | null
  trainerId?: string | null
  organizer?: string
  capacity: number
  registrationDeadline?: string | null
  status?: OfflineEventStatus
  materialsUrl?: string | null
  comment?: string
}

export type UpdateOfflineEventRequest = Omit<Partial<CreateOfflineEventRequest>, 'programId'> & {
  clearRegistrationDeadline?: boolean
}

export interface EventParticipantDto {
  id: string
  eventId: string
  assignmentId: string
  pharmacistId: string
  pharmacistName: string
  pharmacyName: string
  status: EventParticipantStatus
  registeredAt: string
  checkedInAt: string | null
  checkMethod: AttendanceMethod | null
  trainerComment: string | null
  score: number | null
}

export interface MarkAttendanceRequest {
  status: EventParticipantStatus
  method?: AttendanceMethod
  comment?: string | null
  score?: number | null
}

export interface TrainingAssignmentStageDto {
  id: string
  programStageId: string
  key: string
  type: TrainingStageType
  title: string
  order: number
  required: boolean
  status: TrainingStageStatus
  progressPct: number
  score: number | null
  attemptsUsed: number
  maxAttempts: number | null
  passingScore: number | null
  contentUrl: string | null
  startedAt: string | null
  completedAt: string | null
}

export interface OfflineEventSummaryDto {
  id: string
  title: string
  startsAt: string
  endsAt: string
  timezone: string
  city: string
  address: string
  status: OfflineEventStatus
}

export interface TrainingCertificateDto {
  id: string
  number: string
  assignmentId: string
  pharmacistId: string
  pharmacistName: string
  programName: string
  format: TrainingFormat
  issuedAt: string
  expiresAt: string | null
  score: number | null
  signerName: string
  status: CertificateStatus
  verificationToken: string
  pdfUrl: string | null
}

export interface TrainingRewardDto {
  id: string
  assignmentId: string
  amount: number
  reason: string
  status: string
  issuedAt: string
}

export interface TrainingNotificationDto {
  id: string
  eventType: string
  title: string
  message: string
  assignmentId: string | null
  eventId: string | null
  read: boolean
  scheduledAt: string
  readAt: string | null
}

export interface PharmacistTrainingProfileDto {
  pharmacistId: string
  pharmacistName: string
  pharmacyName: string
  city: string
  defaultFormat: TrainingFormat | null
  totalAssignments: number
  completedAssignments: number
  inProgressAssignments: number
  totalRewards: number | null
  assignments: TrainingAssignmentDto[]
  certificates: TrainingCertificateDto[]
  rewards: TrainingRewardDto[]
  preferenceHistory: TrainingPreferenceDto[]
}

export interface TrainingAssignmentDto {
  id: string
  programId: string
  programVersionId: string
  programVersion: number
  programName: string
  programShortDescription: string
  coverUrl: string | null
  pharmacistId: string
  pharmacistName: string
  pharmacyName: string
  city: string
  format: TrainingFormat
  status: TrainingAssignmentStatus
  priority: TrainingPriority
  required: boolean
  event: OfflineEventSummaryDto | null
  startsAt: string | null
  dueAt: string | null
  progressPct: number
  score: number | null
  startedAt: string | null
  completedAt: string | null
  stages: TrainingAssignmentStageDto[]
  certificate: TrainingCertificateDto | null
  reward: TrainingRewardDto | null
  createdAt: string
  updatedAt: string
}

export interface TrainingAssignmentPageDto {
  items: TrainingAssignmentDto[]
  total: number
  page: number
  size: number
  totalPages: number
}

export interface CreateTrainingAssignmentsRequest {
  programId: string
  pharmacistIds: string[]
  format: TrainingFormat
  startsAt?: string | null
  dueAt?: string | null
  eventId?: string | null
  priority?: TrainingPriority
  required?: boolean
  responsibleId?: string | null
  duplicatePolicy?: DuplicateAssignmentPolicy
}

export interface MassAssignmentResultDto {
  created: number
  updated: number
  skipped: number
  assignments: TrainingAssignmentDto[]
}

export interface RecordAssessmentResultRequest {
  score: number
  passed?: boolean | null
  feedback?: string
  competencyScores?: Record<string, number>
}

export interface TrainingAssessmentResultDto {
  id: string
  assignmentId: string
  assignmentStageId: string
  sourceType: TrainingStageType
  attempt: number
  score: number
  passed: boolean
  feedback: string
  competencyScores: Record<string, number>
  recordedBy: string
  recordedByName: string
  recordedAt: string
}

export interface TrainingPreferenceDto {
  id: string
  pharmacistId: string
  pharmacistName: string
  defaultFormat: TrainingFormat
  changedBy: string
  changedByName: string
  reason: string
  validFrom: string
  validTo: string | null
  current: boolean
}

export interface ChangeTrainingPreferenceRequest {
  defaultFormat: TrainingFormat
  reason: string
}

export interface MassChangeTrainingPreferencesRequest extends ChangeTrainingPreferenceRequest {
  pharmacistIds: string[]
}

export interface ChangeAssignmentFormatRequest {
  format: TrainingFormat
  eventId?: string | null
  reason: string
}

export interface TrainingAssignmentFormatHistoryDto {
  id: string
  assignmentId: string
  oldFormat: TrainingFormat
  newFormat: TrainingFormat
  oldEventId: string | null
  newEventId: string | null
  reason: string
  changedBy: string
  changedByName: string
  changedAt: string
}

// ─── Storefront order fulfillment ───────────────────────────────────────

export type FulfillmentStatus = 'submitted' | 'assembling' | 'ready' | 'completed' | 'cancelled'
export type FulfillmentAction = 'assemble' | 'ready' | 'issue' | 'cancel'

export interface FulfillmentFeatureStatusDto {
  enabled: boolean
  deviceRegistrationEnabled: boolean
  legacyPosmKeyEnabled: boolean
}

export interface FulfillmentLineDto {
  productId: string
  sku: string
  title: string
  quantity: number
  unitPrice: number | null
}

export interface FulfillmentOrderDto {
  orderId: string
  number: string
  pharmacyExternalId: string
  pharmacyId: string | null
  pharmacyName: string | null
  pharmacyAddress: string | null
  createdAt: string
  total: number
  currency: string
  delivery: string
  paymentMethod: string
  paymentStatus: string
  paymentStatusClaimed: string
  paymentAuthority: string | null
  demo: boolean
  status: FulfillmentStatus
  version: number
  pickupAttempts: number
  pickupLockedUntil: string | null
  cancellationReason: string | null
  completedAt: string | null
  updatedAt: string
  ageMinutes: number
  requiresAttention: boolean
  attentionReason: string | null
  lines: FulfillmentLineDto[]
}

export interface FulfillmentOrderPageDto {
  items: FulfillmentOrderDto[]
  offset: number
  limit: number
  hasMore: boolean
}

export interface FulfillmentActionRequest {
  action: FulfillmentAction
  expectedVersion: number
  code?: string
  reason?: string
  cashCollected?: boolean
}

export interface FulfillmentAssignRequest {
  pharmacyId: string
  expectedVersion: number
}

export interface FulfillmentPharmacyLinkRequest {
  externalId: string
  pharmacyId: string
  crmBranchId?: string | null
  active?: boolean
}

export interface FulfillmentPharmacyLinkDto {
  externalId: string
  pharmacyId: string
  pharmacyName: string
  pharmacyAddress: string
  crmBranchId: string | null
  active: boolean
  updatedAt: string
}

export interface FulfillmentDeviceDto {
  id: string
  deviceId: string
  pharmacyId: string
  pharmacyName: string
  active: boolean
  secretHint: string
  registeredAt: string
  lastSeenAt: string
  revokedAt: string | null
}

export interface ProvisionPosmDeviceRequest {
  deviceId: string
  pharmacyId: string
}

export interface ProvisionPosmDeviceResponse extends ProvisionPosmDeviceRequest {
  token: string
}
