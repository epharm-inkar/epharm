package kz.epharm.dashboard.service

import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Clock
import java.time.LocalDate
import kotlin.math.roundToLong
import kz.epharm.dashboard.dto.PromoOfferStatDto
import kz.epharm.dashboard.dto.PromoProductRowDto
import kz.epharm.dashboard.dto.PromoProductsReportDto
import org.springframework.beans.factory.annotation.Value
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Transactional

/**
 * 05.12.2026, Sasha: «отчёт по промо товарам: какие промо товары хорошо идут, какие нет; при нажатии раскрывался список,
 * какие замены и допродажи по этому промотовару есть».
 *
 * Rows are the ACTIVE promos, also those that sold nothing (they are the «не идут»). Sales come from the sums by day
 * ([PharmacistSalesDaily] writes promo_sales_daily), never from the receipts, so any period is cheap. The same number of
 * days before the period gives the trend. A tip is counted as on the Analytics page: one offer per rule and receipt
 * in progress (session), done when the offered product is in the same receipt (`sold_at`).
 */
@Component
class PromoProductsReportQuery(
    private val jdbc: NamedParameterJdbcTemplate,
    @Value("\${app.analytics.window-days:90}") private val windowDays: Long,
    private val clock: Clock = Clock.systemUTC(),
) {

    @Transactional(readOnly = true)
    fun between(from: LocalDate?, to: LocalDate?): PromoProductsReportDto {
        jdbc.jdbcTemplate.execute(StatementLimit.PAGE)
        val period = AnalyticsPeriod.of(from, to, windowDays, clock)
        val prev = AnalyticsPeriod(period.from.minusDays(period.days), period.from.minusDays(1))
        val sales = sales(period)
        val prevSales = sales(prev)
        val offers = jdbc.query(OFFERS, params(period)) { rs, _ -> offer(rs) }.groupBy({ it.first }, { it.second })
        val rows = jdbc.query(PROMOS, MapSqlParameterSource()) { rs, _ ->
            val id = rs.getString("id")
            val sold = sales[id] ?: Sales()
            val before = prevSales[id] ?: Sales()
            val own = offers[id].orEmpty().sortedWith(OFFER_ORDER)
            PromoProductRowDto(
                id = id,
                title = rs.getString("title"),
                productName = rs.getString("product_name").orEmpty(),
                brand = rs.getString("brand").orEmpty(),
                image = rs.getString("image")?.takeIf { it.isNotBlank() },
                bonus = rs.getLong("bonus"),
                receipts = sold.receipts,
                packs = sold.packs,
                amount = sold.amount.roundToLong(),
                pharmacies = sold.pharmacies,
                prevPacks = before.packs,
                prevAmount = before.amount.roundToLong(),
                shown = own.sumOf { it.shown },
                done = own.sumOf { it.done },
                doneAmount = own.sumOf { it.amount },
                offers = own,
            )
        }
        return PromoProductsReportDto(
            from = period.from.toString(),
            to = period.to.toString(),
            prevFrom = prev.from.toString(),
            prevTo = prev.to.toString(),
            missingDays = missingDays(period),
            prevMissingDays = missingDays(prev),
            rows = rows.sortedWith(
                compareByDescending<PromoProductRowDto> { it.amount }.thenByDescending { it.packs }
                    .thenBy { it.title }.thenBy { it.id },
            ),
        )
    }

    private data class Sales(val receipts: Int = 0, val packs: Double = 0.0, val amount: Double = 0.0, val pharmacies: Int = 0)

    private fun params(period: AnalyticsPeriod) = MapSqlParameterSource()
        .addValue("since", Timestamp.from(period.since))
        .addValue("until", Timestamp.from(period.until))
        .addValue("firstDay", period.from.toString())
        .addValue("lastDay", period.to.toString())

    private fun sales(period: AnalyticsPeriod): Map<String, Sales> =
        jdbc.query(SALES, params(period)) { rs, _ ->
            rs.getString("promo_id") to Sales(
                receipts = rs.getInt("receipts"),
                packs = rs.getDouble("packs"),
                amount = rs.getDouble("amount"),
                pharmacies = rs.getInt("pharmacies"),
            )
        }.toMap()

    private fun offer(rs: ResultSet): Pair<String, PromoOfferStatDto> = rs.getString("promo_id") to PromoOfferStatDto(
        ruleId = rs.getString("id"),
        kind = rs.getString("type"),
        trigger = rs.getString("trigger_text").orEmpty(),
        status = rs.getString("status"),
        shown = rs.getInt("shown"),
        done = rs.getInt("done"),
        amount = rs.getLong("amount"),
    )

    /** Days of the period whose promo sums are not computed yet: the page says so instead of showing less in silence. */
    private fun missingDays(period: AnalyticsPeriod): Int {
        val ready = jdbc.queryForObject(
            "SELECT COUNT(*) FROM pharmacist_sales_days WHERE promo_products " +
                "AND day BETWEEN CAST(:firstDay AS date) AND CAST(:lastDay AS date)",
            params(period),
            Int::class.java,
        ) ?: 0
        return (period.days.toInt() - ready).coerceAtLeast(0)
    }

    private companion object {
        /** Substitutions first, then cross-sells; the busiest pair on top; equal ones by name. */
        val OFFER_ORDER = compareBy<PromoOfferStatDto> { if (it.kind == "substitution") 0 else 1 }
            .thenByDescending { it.done }.thenByDescending { it.shown }.thenBy { it.trigger }.thenBy { it.ruleId }

        val PROMOS = """
            SELECT id, title, CASE WHEN lower(btrim(product_name)) = lower(btrim(title)) THEN '' ELSE product_name END
                       AS product_name,
                   brand, COALESCE(NULLIF(override_image, ''), product_image) AS image,
                   COALESCE((tiers -> 0 ->> 'bonus')::numeric, 0)::bigint AS bonus
            FROM promos
            WHERE status = 'active'
        """.trimIndent()

        const val SALES = """
            SELECT promo_id, SUM(receipts) AS receipts, SUM(packs) AS packs, SUM(amount) AS amount,
                   COUNT(DISTINCT NULLIF(pharmacy_id, '')) AS pharmacies
            FROM promo_sales_daily
            WHERE day BETWEEN CAST(:firstDay AS date) AND CAST(:lastDay AS date)
            GROUP BY promo_id
        """

        // The trigger in words: the product's name, else the label of the ACC group with its extra conditions, else
        // the name the till reported, else the raw key. Retired pairs stay only when they worked in the period.
        val OFFERS = """
            WITH tips AS (
                SELECT e.rule_id, e.session_id, BOOL_OR(e.sold_at IS NOT NULL) AS done,
                       MAX(CASE WHEN e.sold_at IS NOT NULL THEN e.expected_amount ELSE 0 END) AS amount,
                       MAX(NULLIF(e.trigger_name, '')) AS trigger_name
                FROM recommendation_shows e
                WHERE e.shown_at >= :since AND e.shown_at < :until
                  AND e.rule_id IN (SELECT id FROM rules WHERE promo_id IS NOT NULL)
                GROUP BY e.rule_id, e.session_id
            ), per_rule AS (
                SELECT rule_id, COUNT(*) AS shown, COUNT(*) FILTER (WHERE done) AS done, SUM(amount) AS amount,
                       MAX(trigger_name) AS trigger_name
                FROM tips GROUP BY rule_id
            )
            SELECT r.id, r.promo_id, r.type, r.status,
                   COALESCE(NULLIF(pr.name, ''),
                            NULLIF(concat_ws(' · ', NULLIF(r.trigger ->> 'label', ''),
                                (SELECT string_agg(COALESCE(NULLIF(c ->> 'label', ''), c ->> 'value'), ' · ')
                                 FROM jsonb_array_elements(COALESCE(r.trigger -> 'conditions', '[]'::jsonb)) c)), ''),
                            t.trigger_name, r.trigger ->> 'value') AS trigger_text,
                   COALESCE(t.shown, 0) AS shown, COALESCE(t.done, 0) AS done, COALESCE(t.amount, 0) AS amount
            FROM rules r
            JOIN promos p ON p.id = r.promo_id AND p.status = 'active'
            LEFT JOIN per_rule t ON t.rule_id = r.id
            LEFT JOIN products pr ON r.trigger ->> 'kind' = 'product' AND pr.id = r.trigger ->> 'value'
            WHERE r.retired_at IS NULL OR t.rule_id IS NOT NULL
        """.trimIndent()
    }
}
