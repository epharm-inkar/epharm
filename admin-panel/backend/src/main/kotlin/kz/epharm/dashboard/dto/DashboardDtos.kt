package kz.epharm.dashboard.dto

/**
 * Сводка KPI для обзорного экрана HQ (ТЗ §3.2 — Dashboard).
 * Чисто read-only агрегация поверх существующих таблиц rules / pharmacies / payouts.
 * Никаких новых сущностей — поэтому миграции под этот эндпоинт нет.
 */
data class DashboardSummaryDto(
    val impressions: Int,
    val accepts: Int,
    val convRate: Double,
    val activeRules: Int,
    val totalRules: Int,
    val paidOut: Long,
    val pendingPayout: Long,
    val pilotPharmacies: Int,
    val avgLiftPct: Double,
    val topRules: List<TopRuleDto>,
    val topPharmacies: List<TopPharmacyDto>,
    val topProducts: List<TopProductDto>,
    // ── 01.12.2026: one period for the whole Analytics page (Almaty days, both ends included) ──
    val from: String = "",
    val to: String = "",
    /** Of [accepts]: the receipt was printed within 2 minutes of the tip (the manufacturer report counts these). */
    val soldUnder2m: Int = 0,
    /** Offer prices of the tips that ended in a sale, ₸ (not receipt revenue, not bonuses). */
    val revenue: Long = 0,
    /** Pharmacies where a till showed at least one tip in the period. */
    val pharmacies: Int = 0,
    val medianSecondsToSale: Int? = null,
    val daily: List<HintDayDto> = emptyList(),
    /** 01.12.2026: every sale of the active promo products in the period, by receipts (not only the tips). */
    val promo: PromoSalesDto? = null,
    /** 17.12.2026: set while the daily sums of the period are still being computed; [promo] is null then. */
    val promoPending: PromoPendingDto? = null,
)

/** How many days of the period the daily job has computed for the current promo list, of how many. */
data class PromoPendingDto(val readyDays: Int, val days: Int)

/** Sales of the active promo products by receipts: the whole period and each Almaty day. */
data class PromoSalesDto(
    val activePromos: Int,
    /** All receipts that reached ePharm in the period and their sum, ₸: the base for the promo share. */
    val receipts: Long,
    val revenue: Long,
    /** Receipts with at least one promo product. */
    val promoReceipts: Long,
    /** Packs of promo products sold (part of a pack counts as a share). */
    val packs: Double,
    /** Sum of the promo lines in those receipts, ₸. */
    val amount: Long,
    /** Packs × bonus per pack of the promo, ₸: what the pharmacists earn for these sales. */
    val bonus: Long,
    val pharmacies: Int,
    val pharmacists: Int,
    /** Receipts with at least one product offered by a tip. */
    val tipReceipts: Long = 0,
    val daily: List<PromoDayDto> = emptyList(),
)

data class PromoDayDto(
    val date: String,
    val receipts: Long,
    val revenue: Long,
    val promoReceipts: Long,
    val packs: Double,
    val amount: Long,
    val bonus: Long,
    val tipReceipts: Long = 0,
)

/** One Almaty day of the period; days without tips come as zeros so the chart has no gaps. */
data class HintDayDto(
    val date: String,
    val shown: Int,
    val sold: Int,
    val soldUnder2m: Int,
    val revenue: Long,
    val pharmacies: Int,
)

data class TopRuleDto(
    val id: String,
    val label: String,
    val convRate: Double,
    val accepts: Int,
)

data class TopPharmacyDto(
    val id: String,
    val name: String,
    val city: String,
    val rulesAccepted: Int,
)

data class TopProductDto(
    val id: String,
    val name: String,
    val revenue: Long,
)
