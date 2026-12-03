package kz.epharm.dashboard.service

import java.sql.Timestamp
import java.time.Clock
import java.time.LocalDate
import kz.epharm.dashboard.dto.SubstitutionCellDto
import kz.epharm.dashboard.dto.SubstitutionPharmacyDto
import kz.epharm.dashboard.dto.SubstitutionSellerDto
import kz.epharm.dashboard.dto.SubstitutionSellersDto
import org.springframework.beans.factory.annotation.Value
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Transactional

/**
 * 03.12.2026, owner: «кто больше и какое количество замен сделали, какие фармацевты лучше использовали замены».
 * A substitution is done when the offered product is in the same receipt (`sold_at`, RecommendationAttributionService).
 * A tip without a seller takes the seller of the receipt that closed it.
 * Later that day: the same by pharmacy, city and division, so the query returns cells instead of ready rows.
 */
@Component
class SubstitutionSellersQuery(
    private val jdbc: NamedParameterJdbcTemplate,
    @Value("\${app.analytics.window-days:90}") private val windowDays: Long,
    private val clock: Clock = Clock.systemUTC(),
) {

    @Transactional(readOnly = true)
    fun between(from: LocalDate?, to: LocalDate?): SubstitutionSellersDto {
        val period = AnalyticsPeriod.of(from, to, windowDays, clock)
        val params = MapSqlParameterSource()
            .addValue("since", Timestamp.from(period.since))
            .addValue("until", Timestamp.from(period.until))
        val cells = jdbc.query(CELLS, params) { rs, _ ->
            SubstitutionCellDto(
                sellerId = rs.getString("pharmacist_id"),
                pharmacyId = rs.getString("pharmacy_id"),
                shown = rs.getInt("shown"),
                done = rs.getInt("done"),
                amount = rs.getLong("amount"),
            )
        }
        return SubstitutionSellersDto(
            shown = cells.sumOf { it.shown },
            done = cells.sumOf { it.done },
            amount = cells.sumOf { it.amount },
            cells = cells,
            sellers = sellers(cells.map { it.sellerId }.filter { it.isNotBlank() }.toSet()),
            pharmacies = pharmacies(cells.map { it.pharmacyId }.toSet()),
        )
    }

    private fun sellers(ids: Set<String>): List<SubstitutionSellerDto> {
        if (ids.isEmpty()) return emptyList()
        return jdbc.query(
            "SELECT id, name FROM pharmacists WHERE id IN (:ids) ORDER BY name, id",
            MapSqlParameterSource("ids", ids),
        ) { rs, _ -> SubstitutionSellerDto(rs.getString("id"), rs.getString("name")) }
    }

    private fun pharmacies(ids: Set<String>): List<SubstitutionPharmacyDto> {
        if (ids.isEmpty()) return emptyList()
        return jdbc.query(PHARMACIES, MapSqlParameterSource("ids", ids)) { rs, _ ->
            SubstitutionPharmacyDto(
                id = rs.getString("id"),
                name = rs.getString("name"),
                city = rs.getString("city"),
                division = rs.getObject("division")?.let { (it as Number).toInt() },
                director = rs.getString("director"),
            )
        }
    }

    private companion object {
        const val CELLS = """
            WITH tips AS (
                SELECT COALESCE(NULLIF(e.pharmacist_id, ''), s.pharmacist_id, '') AS pharmacist_id,
                       e.pharmacy_id, e.session_id, e.recommend_sku,
                       BOOL_OR(e.sold_at IS NOT NULL) AS done,
                       MAX(CASE WHEN e.sold_at IS NOT NULL THEN e.expected_amount ELSE 0 END) AS amount
                FROM recommendation_events e
                LEFT JOIN pos_sales s ON s.id = e.sale_id
                WHERE e.kind = 'substitution' AND e.shown_at >= :since AND e.shown_at < :until
                GROUP BY 1, 2, 3, 4
            )
            SELECT pharmacist_id, pharmacy_id, COUNT(*) AS shown, COUNT(*) FILTER (WHERE done) AS done,
                   SUM(amount) AS amount
            FROM tips
            GROUP BY 1, 2
            ORDER BY 1, 2
        """
        const val PHARMACIES = """
            SELECT p.id, p.name, CASE WHEN p.city = '—' THEN '' ELSE p.city END AS city,
                   d.division, COALESCE(d.director, '') AS director
            FROM pharmacies p
            LEFT JOIN pharmacy_divisions d ON d.standardn_profile_id = p.standardn_profile_id
            WHERE p.id IN (:ids)
            ORDER BY p.name, p.id
        """
    }
}
