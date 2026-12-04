package kz.epharm.dashboard.service

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.sql.Timestamp
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import kz.epharm.dashboard.dto.PharmacistEventCountsDto
import kz.epharm.dashboard.dto.PharmacistEventDto
import kz.epharm.dashboard.dto.PharmacistEventItemDto
import kz.epharm.dashboard.dto.PharmacistEventsDto
import org.springframework.beans.factory.annotation.Value
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Transactional

/** What the list behind a row shows: everything, or one kind of it. */
enum class PharmacistEventKind { all, shown, accepted, sales, promo }

/**
 * Everything behind one row of the report by pharmacist: each tip shown and each receipt of the period (Sasha,
 * 03.12.2026: «раскрыть фармацевта и посмотреть каждый показ рекомендации/продажу»). The rules are those of
 * [PharmacistReportQuery], so the counts equal the row; refunds are listed and named, but not counted as sales.
 */
@Component
class PharmacistEventsQuery(
    private val jdbc: NamedParameterJdbcTemplate,
    private val objectMapper: ObjectMapper,
    @Value("\${app.analytics.window-days:90}") private val windowDays: Long,
    private val clock: Clock = Clock.systemUTC(),
) {

    @Transactional(readOnly = true)
    fun page(
        pharmacistId: String,
        from: LocalDate?,
        to: LocalDate?,
        kind: PharmacistEventKind,
        page: Int,
        size: Int,
    ): PharmacistEventsDto {
        jdbc.jdbcTemplate.execute(StatementLimit.PAGE)
        val period = AnalyticsPeriod.of(from, to, windowDays, clock)
        val pageSize = size.coerceIn(1, MAX_PAGE_SIZE)
        // A blank id would be every receipt without a seller: hundreds of thousands, and no row opens them.
        val feed = if (pharmacistId.isBlank()) emptyList() else feed(pharmacistId, period)
        val chosen = feed.filter { it.isOf(kind) }
        val lastPage = ((chosen.size - 1).coerceAtLeast(0)) / pageSize
        val safePage = page.coerceIn(0, lastPage)
        val visible = chosen.drop(safePage * pageSize).take(pageSize)
        val tips = tips(visible.filter { it.isTip }.map { it.id })
        val sales = sales(visible.filter { !it.isTip }.map { it.id })
        return PharmacistEventsDto(
            counts = PharmacistEventCountsDto(
                all = feed.size,
                shown = feed.count { it.isOf(PharmacistEventKind.shown) },
                accepted = feed.count { it.isOf(PharmacistEventKind.accepted) },
                sales = feed.count { it.isOf(PharmacistEventKind.sales) },
                promo = feed.count { it.isOf(PharmacistEventKind.promo) },
            ),
            page = safePage,
            pageSize = pageSize,
            total = chosen.size,
            entries = visible.mapNotNull { if (it.isTip) tips[it.id] else sales[it.id] },
        )
    }

    private data class FeedRow(val isTip: Boolean, val id: String, val at: Instant, val accepted: Boolean, val refund: Boolean, val promo: Boolean) {
        fun isOf(kind: PharmacistEventKind) = when (kind) {
            PharmacistEventKind.all -> true
            PharmacistEventKind.shown -> isTip
            PharmacistEventKind.accepted -> isTip && accepted
            PharmacistEventKind.sales -> !isTip && !refund
            PharmacistEventKind.promo -> !isTip && !refund && promo
        }
    }

    private fun feed(pharmacistId: String, period: AnalyticsPeriod): List<FeedRow> {
        val params = MapSqlParameterSource()
            .addValue("id", pharmacistId)
            .addValue("since", Timestamp.from(period.since))
            .addValue("until", Timestamp.from(period.until))
        return jdbc.query(FEED, params) { rs, _ ->
            FeedRow(
                isTip = rs.getBoolean("is_tip"),
                id = rs.getString("id"),
                at = rs.getTimestamp("at").toInstant(),
                accepted = rs.getBoolean("accepted"),
                refund = rs.getBoolean("refund"),
                promo = rs.getBoolean("promo"),
            )
        }
    }

    private fun tips(ids: List<String>): Map<String, PharmacistEventDto> {
        if (ids.isEmpty()) return emptyMap()
        return jdbc.query(TIPS, MapSqlParameterSource("ids", ids)) { rs, _ ->
            PharmacistEventDto(
                type = "tip",
                id = rs.getString("id"),
                at = rs.getTimestamp("at").toInstant(),
                pharmacyName = rs.getString("pharmacy_name"),
                amount = rs.getLong("expected_amount"),
                title = rs.getString("title"),
                triggerName = rs.getString("trigger_name"),
                accepted = rs.getBoolean("accepted"),
                secondsToSale = rs.getObject("seconds_to_sale")?.let { (it as Number).toInt() }?.takeIf { it >= 0 },
            )
        }.associateBy { it.id }
    }

    private fun sales(ids: List<String>): Map<String, PharmacistEventDto> {
        if (ids.isEmpty()) return emptyMap()
        return jdbc.query(SALES, MapSqlParameterSource("ids", ids)) { rs, _ ->
            PharmacistEventDto(
                type = "sale",
                id = rs.getString("id"),
                at = rs.getTimestamp("printed_at").toInstant(),
                pharmacyName = rs.getString("pharmacy_name"),
                amount = rs.getLong("total_amount"),
                refund = rs.getBoolean("refund"),
                items = objectMapper.readTree(rs.getString("lines")).map(::item),
                tips = objectMapper.readTree(rs.getString("tips")).map { it.asText() },
            )
        }.associateBy { it.id }
    }

    private fun item(line: JsonNode) = PharmacistEventItemDto(
        name = line.path("name").asText(""),
        qty = line.path("qty").asDouble(0.0),
        total = line.path("total").asLong(0),
        promo = line.path("promo").asBoolean(false),
    )

    private companion object {
        const val MAX_PAGE_SIZE = 100

        val FEED = """
            WITH ${PromoProductsSql.CTE}
            SELECT * FROM (
                SELECT TRUE AS is_tip, e.id, COALESCE(e.displayed_at, e.shown_at) AS at,
                       e.sold_at IS NOT NULL AS accepted, FALSE AS refund, FALSE AS promo
                FROM recommendation_events e
                LEFT JOIN pos_sales s ON s.id = e.sale_id
                WHERE e.shown_at >= :since AND e.shown_at < :until
                  AND (e.pharmacist_id = :id OR (e.pharmacist_id = '' AND s.pharmacist_id = :id))
                UNION ALL
                SELECT FALSE, s.id, s.printed_at, FALSE, NOT (${PromoProductsSql.notRefund("s")}),
                       EXISTS (SELECT 1 FROM jsonb_array_elements(s.items) it
                               WHERE ${PromoProductsSql.isPromo("it ->> 'barcode'", "it ->> 'name'")})
                FROM pos_sales s
                WHERE s.pharmacist_id = :id AND s.pharmacist_id <> ''
                  AND s.printed_at >= :since AND s.printed_at < :until
            ) feed
            ORDER BY at DESC, is_tip, id
        """.trimIndent()

        const val TIPS = """
            SELECT e.id, COALESCE(e.displayed_at, e.shown_at) AS at, e.expected_amount, e.sold_at IS NOT NULL AS accepted,
                   e.seconds_to_sale, COALESCE(NULLIF(e.recommend_name, ''), r.name, e.recommend_sku) AS title,
                   COALESCE(NULLIF(e.trigger_name, ''), t.name) AS trigger_name, COALESCE(p.name, '') AS pharmacy_name
            FROM recommendation_events e
            LEFT JOIN products r ON r.id = e.recommend_sku
            LEFT JOIN products t ON t.id = e.trigger_sku
            LEFT JOIN pharmacies p ON p.id = e.pharmacy_id
            WHERE e.id IN (:ids)
        """

        val SALES = """
            WITH ${PromoProductsSql.CTE}
            SELECT s.id, s.printed_at, s.total_amount, NOT (${PromoProductsSql.notRefund("s")}) AS refund,
                   COALESCE(p.name, '') AS pharmacy_name,
                   COALESCE((SELECT jsonb_agg(jsonb_build_object(
                                'name', it ->> 'name', 'qty', it -> 'qty', 'total', it -> 'total',
                                'promo', COALESCE(${PromoProductsSql.isPromo("it ->> 'barcode'", "it ->> 'name'")}, FALSE)
                            ) ORDER BY line) FROM jsonb_array_elements(s.items) WITH ORDINALITY AS i(it, line)),
                            '[]'::jsonb)::text AS lines,
                   COALESCE(closed.tips, '[]'::jsonb)::text AS tips
            FROM pos_sales s
            LEFT JOIN (
                SELECT e.sale_id, jsonb_agg(DISTINCT COALESCE(NULLIF(e.recommend_name, ''), e.recommend_sku)) AS tips
                FROM recommendation_events e
                WHERE e.sold_at IS NOT NULL AND e.sale_id IN (:ids)
                GROUP BY 1
            ) closed ON closed.sale_id = s.id
            LEFT JOIN pharmacies p ON p.id = s.pharmacy_id
            WHERE s.id IN (:ids)
        """.trimIndent()
    }
}
