package kz.epharm.dashboard.dto

/** How pharmacists use the /learn cabinet in the period (INK-681). */
data class CabinetUsageDto(
    /** Different pharmacists who opened the cabinet. */
    val people: Int,
    val visits: Int,
    /** Active pharmacists of the network: the base of the share. */
    val activePharmacists: Int,
    /** Every day from the first counted one, also the days without visitors. */
    val daily: List<CabinetUsageDayDto> = emptyList(),
    val sections: List<CabinetUsageShareDto> = emptyList(),
    val sources: List<CabinetUsageShareDto> = emptyList(),
    val devices: List<CabinetUsageShareDto> = emptyList(),
    /** Errors on the pharmacists' screens, the most frequent first. */
    val errors: List<CabinetUsageErrorDto> = emptyList(),
)

data class CabinetUsageDayDto(val date: String, val people: Int, val visits: Int)

/** [key]: a section, a source or a device; one person may count in several. */
data class CabinetUsageShareDto(val key: String, val people: Int)

data class CabinetUsageErrorDto(val text: String, val count: Int, val people: Int, val lastAt: String)
