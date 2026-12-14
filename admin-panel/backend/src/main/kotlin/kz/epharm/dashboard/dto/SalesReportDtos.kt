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
