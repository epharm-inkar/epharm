package kz.epharm.dashboard.dto

/**
 * «Эффективность продаж» (Sasha, 14.12.2026: «отчёт как „Замены по подсказкам“, только не завязан на подсказку, просто
 * эффективность продаж», with charts by city and division and the growth of each). One cell is one pharmacist in one
 * pharmacy with the chosen days and the same number of days just before them, so the page adds the cells up by
 * pharmacist, pharmacy, city or division without another request.
 */
data class SalesReportDto(
    val from: String,
    val to: String,
    /** The days compared with: as many as the chosen ones, right before them. */
    val previousFrom: String,
    val previousTo: String,
    /** Days whose sums are still being computed; the page says so instead of showing less in silence. */
    val missingDays: Int,
    val previousMissingDays: Int,
    val cells: List<SalesCellDto>,
    val daily: List<SalesDayDto>,
    val sellers: List<SubstitutionSellerDto>,
    val pharmacies: List<SubstitutionPharmacyDto>,
    /** Sales and promo of the whole network from Standard-N; null while no day of it is held. */
    val network: SalesNetworkDto? = null,
    val coverage: SalesCoverageDto = SalesCoverageDto(),
)

data class SalesCellDto(
    /** Blank: receipts whose seller is unknown. */
    val sellerId: String,
    val pharmacyId: String,
    val now: SalesFiguresDto,
    val before: SalesFiguresDto,
)

data class SalesFiguresDto(
    val receipts: Int = 0,
    /** Every receipt, refunds excluded, ₸. */
    val amount: Long = 0,
    /** Receipt lines of the active promo products, ₸. */
    val promoAmount: Long = 0,
    /** Products sold by an ePharm tip (accepted offers), and their offer prices, ₸. */
    val tipSold: Int = 0,
    val tipAmount: Long = 0,
) {
    operator fun plus(other: SalesFiguresDto) = SalesFiguresDto(
        receipts = receipts + other.receipts,
        amount = amount + other.amount,
        promoAmount = promoAmount + other.promoAmount,
        tipSold = tipSold + other.tipSold,
        tipAmount = tipAmount + other.tipAmount,
    )
}

data class SalesDayDto(
    val date: String,
    val receipts: Int,
    val amount: Long,
    val promoAmount: Long,
    val tipAmount: Long,
)

/**
 * The same figures on the whole sales of every pharmacy in Standard-N (INK-527, 14.12.2026: the tab showed +65% in Almaty
 * while Standard-N sold +3.5%, because receipts that reached ePharm were compared and ePharm lost whole days in November).
 * Today is never in it (the day is not over); the previous days are as many as these, right before them.
 */
data class SalesNetworkDto(
    val from: String,
    val to: String,
    val previousFrom: String,
    val previousTo: String,
    val days: Int,
    /** Days of each period the server holds; growth is honest only when both are complete. */
    val heldDays: Int,
    val previousHeldDays: Int,
    val complete: Boolean,
    val cells: List<SalesNetworkCellDto>,
    val daily: List<SalesNetworkDayDto>,
    /** Every pharmacy of the cells: the ePharm card, or `sn:<profile>` with Standard-N's caption. */
    val pharmacies: List<SubstitutionPharmacyDto>,
)

data class SalesNetworkFiguresDto(val receipts: Int = 0, val amount: Long = 0, val promoAmount: Long = 0) {
    operator fun plus(o: SalesNetworkFiguresDto) =
        SalesNetworkFiguresDto(receipts + o.receipts, amount + o.amount, promoAmount + o.promoAmount)
}

data class SalesNetworkCellDto(val pharmacyId: String, val now: SalesNetworkFiguresDto, val before: SalesNetworkFiguresDto)

data class SalesNetworkDayDto(val date: String, val receipts: Int, val amount: Long, val promoAmount: Long)

/** Share of the Standard-N receipts that reached ePharm from its tills, %, in the chosen days and the days before. */
data class SalesCoverageDto(val nowPct: Double? = null, val beforePct: Double? = null)
