package kz.epharm.dashboard.dto

/** Substitution tips of the period by pharmacist: who made how many and who uses them best. */
data class SubstitutionSellersDto(
    val shown: Int,
    val done: Int,
    /** Offer prices of the products sold instead. */
    val amount: Long,
    /** Tips whose seller is unknown; they are in the totals, not in the rows. */
    val unknownShown: Int,
    val unknownDone: Int,
    val rows: List<SubstitutionSellerDto>,
)

data class SubstitutionSellerDto(
    val id: String,
    val name: String,
    /** The pharmacy where the pharmacist saw most of the tips. */
    val pharmacy: String,
    val city: String,
    /** One product offered in one receipt counts once, however many times the window appeared. */
    val shown: Int,
    /** The offered product is in the receipt. */
    val done: Int,
    val amount: Long,
)
