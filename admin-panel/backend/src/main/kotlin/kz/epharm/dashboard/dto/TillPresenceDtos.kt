package kz.epharm.dashboard.dto

/** Tills with ePharm online: now and by Almaty day of the period. */
data class TillPresenceDto(
    val onlineNow: Int,
    val pharmaciesNow: Int,
    /** Active pharmacies of the network today: the base of the coverage share. */
    val activePharmacies: Int,
    /** Only days with data, in order; the chart never shows an invented zero. */
    val daily: List<TillPresenceDayDto> = emptyList(),
)

data class TillPresenceDayDto(
    val date: String,
    val tills: Int,
    val pharmacies: Int,
    /** Active pharmacies of the network on that day. */
    val activePharmacies: Int,
    /** false: the peak online at one moment from monitoring (before 02.12.2026), so the day may have had more. */
    val exact: Boolean,
)
