package kz.epharm.dashboard.service

import kz.epharm.dashboard.dto.SubstitutionPharmacyDto
import kz.epharm.dashboard.dto.SubstitutionSellerDto
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate

/**
 * The city, division, division head and network manager (МАС) of each pharmacy, and the names of pharmacists: one rule for the reports that
 * add their figures up by place («Замены по подсказкам», «Эффективность продаж», the public API).
 */
object PharmacyPlaces {
    fun pharmacies(jdbc: NamedParameterJdbcTemplate, ids: Set<String>): List<SubstitutionPharmacyDto> {
        if (ids.isEmpty()) return emptyList()
        return jdbc.query(PHARMACIES, MapSqlParameterSource("ids", ids)) { rs, _ ->
            SubstitutionPharmacyDto(
                id = rs.getString("id"),
                name = rs.getString("name"),
                city = rs.getString("city").orEmpty(),
                division = rs.getObject("division")?.let { (it as Number).toInt() },
                director = rs.getString("director"),
                manager = rs.getString("manager"),
            )
        }
    }

    fun sellers(jdbc: NamedParameterJdbcTemplate, ids: Set<String>): List<SubstitutionSellerDto> {
        if (ids.isEmpty()) return emptyList()
        return jdbc.query(
            "SELECT id, name FROM pharmacists WHERE id IN (:ids) ORDER BY name, id",
            MapSqlParameterSource("ids", ids),
        ) { rs, _ -> SubstitutionSellerDto(rs.getString("id"), rs.getString("name")) }
    }

    private const val PHARMACIES = """
        SELECT p.id, p.name, CASE WHEN p.city = '—' THEN '' ELSE p.city END AS city,
               d.division, COALESCE(d.director, '') AS director, COALESCE(m.manager, '') AS manager
        FROM pharmacies p
        LEFT JOIN pharmacy_divisions d ON d.standardn_profile_id = p.standardn_profile_id
        LEFT JOIN pharmacy_managers m ON m.standardn_profile_id = p.standardn_profile_id
        WHERE p.id IN (:ids)
        ORDER BY p.name, p.id
    """
}
