package kz.epharm.dashboard.service

import java.sql.Timestamp
import java.time.Clock
import java.time.LocalDate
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
        val all = jdbc.query(
            SQL,
            MapSqlParameterSource()
                .addValue("since", Timestamp.from(period.since))
                .addValue("until", Timestamp.from(period.until)),
        ) { rs, _ ->
            SubstitutionSellerDto(
                id = rs.getString("pharmacist_id"),
                name = rs.getString("name"),
                pharmacy = rs.getString("pharmacy"),
                city = rs.getString("city"),
                shown = rs.getInt("shown"),
                done = rs.getInt("done"),
                amount = rs.getLong("amount"),
            )
        }
        val (unknown, known) = all.partition { it.id.isBlank() }
        return SubstitutionSellersDto(
            shown = all.sumOf { it.shown },
            done = all.sumOf { it.done },
            amount = all.sumOf { it.amount },
            unknownShown = unknown.sumOf { it.shown },
            unknownDone = unknown.sumOf { it.done },
            rows = known,
        )
    }

    private companion object {
        const val SQL = """
            WITH tips AS (
                SELECT COALESCE(NULLIF(e.pharmacist_id, ''), s.pharmacist_id, '') AS pharmacist_id,
                       e.pharmacy_id, e.session_id, e.recommend_sku,
                       BOOL_OR(e.sold_at IS NOT NULL) AS done,
                       MAX(CASE WHEN e.sold_at IS NOT NULL THEN e.expected_amount ELSE 0 END) AS amount
                FROM recommendation_events e
                LEFT JOIN pos_sales s ON s.id = e.sale_id
                WHERE e.kind = 'substitution' AND e.shown_at >= :since AND e.shown_at < :until
                GROUP BY 1, 2, 3, 4
            ), by_pharmacy AS (
                SELECT pharmacist_id, pharmacy_id, COUNT(*) AS shown, COUNT(*) FILTER (WHERE done) AS done,
                       SUM(amount) AS amount
                FROM tips
                GROUP BY 1, 2
            ), totals AS (
                SELECT pharmacist_id, SUM(shown) AS shown, SUM(done) AS done, SUM(amount) AS amount,
                       (ARRAY_AGG(pharmacy_id ORDER BY shown DESC, pharmacy_id))[1] AS pharmacy_id
                FROM by_pharmacy
                GROUP BY 1
            )
            SELECT t.pharmacist_id, COALESCE(ph.name, t.pharmacist_id) AS name, COALESCE(p.name, '') AS pharmacy,
                   COALESCE(p.city, '') AS city, t.shown, t.done, t.amount
            FROM totals t
            LEFT JOIN pharmacists ph ON ph.id = t.pharmacist_id
            LEFT JOIN pharmacies p ON p.id = t.pharmacy_id
            ORDER BY t.done DESC, t.shown, name
        """
    }
}
