package kz.epharm.publicapi

import kz.epharm.dashboard.dto.SalesFiguresDto
import kz.epharm.dashboard.dto.SalesReportDto
import kz.epharm.dashboard.dto.SubstitutionPharmacyDto

/** How the summary of the API adds the cells up. */
enum class SalesGroup { total, city, division, pharmacy, pharmacist }

/** One row of the summary: flat, so a BI tool (DataLens, Sheets, Power BI) reads it as a table without unpacking. */
data class PublicSalesRowDto(
    val key: String,
    val name: String,
    val city: String?,
    val division: Int?,
    val pharmacies: Int,
    val receipts: Int,
    val amount: Long,
    val promoAmount: Long,
    val tipSold: Int,
    val tipAmount: Long,
    val receiptsBefore: Int,
    val amountBefore: Long,
    val promoAmountBefore: Long,
    val tipSoldBefore: Int,
    val tipAmountBefore: Long,
    /** Growth to the days before, %; null when there were no sales then (growth from zero has no meaning). */
    val amountGrowthPct: Double?,
    val promoAmountGrowthPct: Double?,
    val tipAmountGrowthPct: Double?,
)

data class PublicSalesSummaryDto(
    val from: String,
    val to: String,
    val previousFrom: String,
    val previousTo: String,
    val groupBy: SalesGroup,
    val missingDays: Int,
    val previousMissingDays: Int,
    val rows: List<PublicSalesRowDto>,
)

object PublicSalesSummary {
    /** Shown for receipts whose seller is unknown, and for a pharmacy, city or division the directory does not know. */
    const val UNKNOWN = "Не определено"

    fun of(report: SalesReportDto, by: SalesGroup): PublicSalesSummaryDto {
        val pharmacies = report.pharmacies.associateBy { it.id }
        val sellers = report.sellers.associate { it.id to it.name }
        val groups = report.cells.groupBy { cell ->
            val pharmacy = pharmacies[cell.pharmacyId]
            when (by) {
                SalesGroup.total -> "total"
                SalesGroup.city -> pharmacy?.city.orEmpty()
                SalesGroup.division -> pharmacy?.division?.toString().orEmpty()
                SalesGroup.pharmacy -> cell.pharmacyId
                SalesGroup.pharmacist -> cell.sellerId
            }
        }
        val rows = groups.map { (key, cells) ->
            val now = cells.fold(SalesFiguresDto()) { sum, c -> sum + c.now }
            val before = cells.fold(SalesFiguresDto()) { sum, c -> sum + c.before }
            val pharmacy = pharmacies[cells.first().pharmacyId]
            PublicSalesRowDto(
                key = key,
                name = nameOf(by, key, pharmacy, sellers),
                city = if (by == SalesGroup.pharmacy || by == SalesGroup.city) pharmacy?.city?.ifBlank { null } else null,
                division = if (by == SalesGroup.pharmacy || by == SalesGroup.division) pharmacy?.division else null,
                pharmacies = cells.map { it.pharmacyId }.toSet().size,
                receipts = now.receipts,
                amount = now.amount,
                promoAmount = now.promoAmount,
                tipSold = now.tipSold,
                tipAmount = now.tipAmount,
                receiptsBefore = before.receipts,
                amountBefore = before.amount,
                promoAmountBefore = before.promoAmount,
                tipSoldBefore = before.tipSold,
                tipAmountBefore = before.tipAmount,
                amountGrowthPct = growthPct(now.amount, before.amount),
                promoAmountGrowthPct = growthPct(now.promoAmount, before.promoAmount),
                tipAmountGrowthPct = growthPct(now.tipAmount, before.tipAmount),
            )
        }.sortedWith(compareByDescending<PublicSalesRowDto> { it.amount }.thenBy { it.name }.thenBy { it.key })
        return PublicSalesSummaryDto(
            from = report.from,
            to = report.to,
            previousFrom = report.previousFrom,
            previousTo = report.previousTo,
            groupBy = by,
            missingDays = report.missingDays,
            previousMissingDays = report.previousMissingDays,
            rows = rows,
        )
    }

    /** One decimal: 12 000 against 10 000 is 20.0. */
    fun growthPct(now: Long, before: Long): Double? =
        if (before <= 0) null else Math.round((now - before) * 1000.0 / before) / 10.0

    private fun nameOf(
        by: SalesGroup,
        key: String,
        pharmacy: SubstitutionPharmacyDto?,
        sellers: Map<String, String>,
    ): String = when (by) {
        SalesGroup.total -> "Все аптеки"
        SalesGroup.city -> key.ifBlank { UNKNOWN }
        SalesGroup.division -> if (key.isBlank()) UNKNOWN else "Дивизион $key"
        SalesGroup.pharmacy -> pharmacy?.name ?: UNKNOWN
        SalesGroup.pharmacist -> if (key.isBlank()) UNKNOWN else sellers[key] ?: key
    }
}
