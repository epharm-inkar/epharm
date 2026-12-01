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
