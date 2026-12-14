package kz.epharm.helper

import kz.epharm.shared.error.AppException
import kz.epharm.shared.error.ErrorCode
import org.springframework.http.HttpStatus
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate
import org.springframework.stereotype.Component

/** One Standard-N pharmacy with everything the assistant groups it by. */
data class HelperPlace(
    val profileId: Long,
    val name: String,
    val city: String,
    val address: String,
    val division: Int?,
    val director: String,
    val manager: String,
    val category: String,
) {
    /** The pharmacy code of the network, as people call it: «№ 248». */
    val number: String get() = profileId.toString()
}

/** A view resolved to its pharmacies: [profiles] null means the whole network. */
data class HelperScope(val dto: HelperScopeDto, val profiles: Set<Long>?) {
    val key: String get() = "${dto.role}:${dto.id.orEmpty()}"

    fun contains(profile: Long?): Boolean = profiles == null || (profile != null && profile in profiles)
}

/** Pharmacies, divisions and network managers, read from the Standard-N profiles and the INKAR division table. */
@Component
class HelperDirectory(private val jdbc: NamedParameterJdbcTemplate) {

    fun places(): List<HelperPlace> = jdbc.query(PLACES, MapSqlParameterSource()) { rs, _ ->
        HelperPlace(
            profileId = rs.getLong("profile_id"),
            name = rs.getString("name").orEmpty().trim(),
            city = cityName(rs.getString("city")),
            address = rs.getString("address").orEmpty().trim(),
            division = rs.getObject("division")?.let { (it as Number).toInt() },
            director = rs.getString("director").orEmpty().trim(),
            manager = rs.getString("manager").orEmpty().trim(),
            category = rs.getString("category").orEmpty(),
        )
    }

    fun people(places: List<HelperPlace>, dataTo: String?): HelperPeopleDto {
        val divisions = places.filter { it.division != null }.groupBy { it.division ?: 0 }.map { (number, list) ->
            HelperDivisionDto(number, mostCommon(list.map { it.director }), list.size)
        }.sortedBy { it.number }
        val managers = places.filter { it.manager.isNotBlank() }.groupBy { it.manager }.map { (name, list) ->
            HelperManagerDto(name, list.mapNotNull { it.division }.distinct().sorted(), list.size)
        }.sortedBy { it.name }
        return HelperPeopleDto(divisions, managers, places.size, dataTo)
    }

    fun scope(role: HelperRole, id: String?, places: List<HelperPlace>): HelperScope = when (role) {
        HelperRole.director -> HelperScope(
            HelperScopeDto(role, null, "Вся сеть", "Генеральный директор", places.size),
            null,
        )
        HelperRole.division -> {
            val number = id?.toIntOrNull() ?: notFound("Нет такого дивизиона")
            val list = places.filter { it.division == number }.ifEmpty { notFound("В дивизионе $number нет аптек") }
            HelperScope(
                HelperScopeDto(role, number.toString(), "Дивизион $number", mostCommon(list.map { it.director }), list.size),
                list.map { it.profileId }.toSet(),
            )
        }
        HelperRole.manager -> {
            val name = id?.trim().orEmpty()
            val list = places.filter { name.isNotEmpty() && it.manager == name }.ifEmpty { notFound("Нет такого менеджера аптек") }
            val divisions = list.mapNotNull { it.division }.distinct().sorted()
            val where = if (divisions.isEmpty()) "Менеджер аптек" else "Менеджер аптек · дивизион ${divisions.joinToString(", ")}"
            HelperScope(HelperScopeDto(role, name, name, where, list.size), list.map { it.profileId }.toSet())
        }
        HelperRole.pharmacy -> {
            val profile = id?.toLongOrNull() ?: notFound("Нет такой аптеки")
            val place = places.firstOrNull { it.profileId == profile } ?: notFound("Нет такой аптеки")
            val subtitle = listOf(place.city, place.address).filter { it.isNotBlank() }.joinToString(", ")
                .ifEmpty { place.name }
            HelperScope(HelperScopeDto(role, profile.toString(), "Аптека № ${place.number}", subtitle, 1), setOf(profile))
        }
    }

    private fun notFound(message: String): Nothing = throw AppException(ErrorCode.NOT_FOUND, message, HttpStatus.NOT_FOUND)

    private companion object {
        /** Standard-N keeps some cities as codes («2001»): a code is not a name. */
        fun cityName(raw: String?): String {
            val city = raw.orEmpty().trim()
            return if (city == "—" || city.all { it.isDigit() }) "" else city
        }

        fun mostCommon(values: List<String>): String =
            values.filter { it.isNotBlank() }.groupingBy { it }.eachCount().maxByOrNull { it.value }?.key.orEmpty()

        val PLACES = """
            SELECT sp.id AS profile_id,
                   COALESCE(NULLIF(ph.name, ''), sp.caption) AS name,
                   COALESCE(NULLIF(NULLIF(ph.city, '—'), ''), sp.city) AS city,
                   COALESCE(ph.addr, '') AS address,
                   dv.division, COALESCE(dv.director, '') AS director,
                   COALESCE(pm.manager, '') AS manager, COALESCE(pm.category, '') AS category
            FROM sn_profiles sp
            LEFT JOIN (
                SELECT DISTINCT ON (standardn_profile_id) id, name, city, addr, standardn_profile_id
                FROM pharmacies WHERE standardn_profile_id IS NOT NULL
                ORDER BY standardn_profile_id, id
            ) ph ON ph.standardn_profile_id = sp.id
            LEFT JOIN pharmacy_divisions dv ON dv.standardn_profile_id = sp.id
            LEFT JOIN pharmacy_managers pm ON pm.standardn_profile_id = sp.id
            WHERE EXISTS (SELECT 1 FROM sn_sales_day s WHERE s.profile_id = sp.id)
            ORDER BY sp.id
        """.trimIndent()
    }
}
