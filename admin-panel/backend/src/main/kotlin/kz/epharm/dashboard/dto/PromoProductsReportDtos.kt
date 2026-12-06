package kz.epharm.dashboard.dto

/**
 * 05.12.2026, Sasha: «отчёт по промо товарам: какие хорошо идут, какие нет; при нажатии раскрывался список, какие замены
 * и допродажи по этому промотовару есть». One row per active promo for the period, with the same days before it.
 */
data class PromoProductsReportDto(
    val from: String,
    val to: String,
    /** The same number of days right before the period: the trend of each product. */
    val prevFrom: String,
    val prevTo: String,
    /** Days of the period whose sales are still being computed. */
    val missingDays: Int,
    /** Days of the previous period still being computed: the trend is not shown while it is above zero. */
    val prevMissingDays: Int,
    val rows: List<PromoProductRowDto>,
)

data class PromoProductRowDto(
    /** The promo (campaign) id: the row links to its card. */
    val id: String,
    val title: String,
    /** The product of the promo when it reads differently from the title. */
    val productName: String,
    val brand: String,
    val image: String?,
    /** Bonus to the pharmacist per pack, from the first tier. */
    val bonus: Long,
    /** Receipts with the product, refunds excluded; every seller, known or not. */
    val receipts: Int,
    val packs: Double,
    val amount: Long,
    /** Pharmacies that sold it at least once in the period. */
    val pharmacies: Int,
    val prevPacks: Double,
    val prevAmount: Long,
    /** Tips of its substitutions and cross-sells shown on the tills in the period. */
    val shown: Int,
    /** Of them, the offered product was in the same receipt. */
    val done: Int,
    val doneAmount: Long,
    val offers: List<PromoOfferStatDto>,
)

/** One substitution or cross-sell of the promo: what the till reacts to and how the tip worked in the period. */
data class PromoOfferStatDto(
    val ruleId: String,
    /** `substitution` or `crosssell`. */
    val kind: String,
    /** The product or the group the till reacts to. */
    val trigger: String,
    /** `active`, `paused`, `draft` or `archived` (a retired pair still shows what it did in the period). */
    val status: String,
    val shown: Int,
    val done: Int,
    val amount: Long,
)
