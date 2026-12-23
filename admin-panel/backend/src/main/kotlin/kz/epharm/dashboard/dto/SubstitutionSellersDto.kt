package kz.epharm.dashboard.dto

import com.fasterxml.jackson.annotation.JsonInclude

/**
 * Substitution tips of the period. One cell is one pharmacist in one pharmacy, so the page can add the same tips up by
 * pharmacist, pharmacy, city or division, and open a pharmacy from its division, without another request.
 */
data class SubstitutionSellersDto(
    val shown: Int,
    val done: Int,
    /** Offer prices of the products sold instead. */
    val amount: Long,
    val cells: List<SubstitutionCellDto>,
    val sellers: List<SubstitutionSellerDto>,
    val pharmacies: List<SubstitutionPharmacyDto>,
)

data class SubstitutionCellDto(
    /** Blank: the seller is unknown. */
    val sellerId: String,
    val pharmacyId: String,
    /** One product offered in one receipt counts once, however many times the window appeared. */
    val shown: Int,
    /** The offered product is in the receipt. */
    val done: Int,
    val amount: Long,
)

data class SubstitutionSellerDto(val id: String, val name: String)

data class SubstitutionPharmacyDto(
    val id: String,
    val name: String,
    /** Blank: the city is unknown. */
    val city: String,
    /** Null: the pharmacy is not in the division table. */
    val division: Int?,
    val director: String,
    /** The pharmacy network manager (МАС). Absent when unknown, and always absent in the public API. */
    @field:JsonInclude(JsonInclude.Include.NON_EMPTY)
    val manager: String = "",
)
