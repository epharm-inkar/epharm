package kz.epharm.helper

import java.sql.Date
import java.time.LocalDate
import kz.epharm.dashboard.service.AnalyticsPeriod
import kz.epharm.dashboard.service.PromoProductsSql
import kz.epharm.mobile.earn.BonusNameKey
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate
import org.springframework.stereotype.Component

/** Figures of one pharmacy and one day: the period being looked at ([now]) or the one right before it. */
data class HelperDayRow(val day: LocalDate, val profileId: Long, val receipts: Long, val amountTiyn: Long)

data class HelperProductRow(
    val productId: Int,
    val name: String,
    val manufacturer: String,
    val nowTiyn: Long,
    val beforeTiyn: Long,
    val nowQtyMilli: Long,
)

/**
 * Reads the whole Standard-N sales held by `SnSalesJob` (`sn_sales_day`: one row per day and pharmacy, parallel arrays of
 * products). Every figure is sales minus returns. Only these queries touch the arrays; the rest of the assistant works in memory.
 */
@Component
class HelperSales(private val jdbc: NamedParameterJdbcTemplate) {

    /**
     * The last closed day, null before the first read. Today's day is read while the pharmacies still trade; counting it
     * set half a day against a whole one and painted the whole network red (owner, 16.12.2026: «везде просадка»).
     * Until a first day closes the last read day is used.
     */
    fun lastDay(): LocalDate? =
        jdbc.query(
            "SELECT coalesce(max(day) FILTER (WHERE final), max(day)) d FROM sn_sales_days",
            MapSqlParameterSource(),
        ) { rs, _ -> rs.getDate("d")?.toLocalDate() }
            .firstOrNull()

    fun heldDays(from: LocalDate, to: LocalDate): Int =
        jdbc.queryForObject(
            "SELECT count(*) FROM sn_sales_days WHERE day BETWEEN :from AND :to",
            range(from, to),
            Int::class.java,
        ) ?: 0

    fun days(from: LocalDate, to: LocalDate, profiles: Set<Long>?): List<HelperDayRow> {
        if (profiles != null && profiles.isEmpty()) return emptyList()
        val sql = "SELECT day, profile_id, receipts, amount_tiyn FROM sn_sales_day WHERE day BETWEEN :from AND :to" +
            (if (profiles == null) "" else " AND profile_id IN (:ids)")
        return jdbc.query(sql, range(from, to).withIds(profiles)) { rs, _ ->
            HelperDayRow(rs.getDate("day").toLocalDate(), rs.getLong("profile_id"), rs.getLong("receipts"), rs.getLong("amount_tiyn"))
        }
    }

    /** Every product of the view with its sales in [now] and in [before]; the caller picks the movers. */
    fun products(now: AnalyticsPeriod, before: AnalyticsPeriod, profiles: Set<Long>?): List<HelperProductRow> {
        if (profiles != null && profiles.isEmpty()) return emptyList()
        jdbc.jdbcTemplate.execute(SLOW)
        val sql = """
            WITH x AS (
                SELECT u.p,
                       COALESCE(sum(u.a) FILTER (WHERE s.day >= :nowFrom), 0) AS now_t,
                       COALESCE(sum(u.a) FILTER (WHERE s.day < :nowFrom), 0) AS before_t,
                       COALESCE(sum(u.q) FILTER (WHERE s.day >= :nowFrom), 0) AS now_q
                FROM sn_sales_day s
                CROSS JOIN LATERAL unnest(s.product_ids, s.sum_tiyn, s.qty_milli) AS u(p, a, q)
                WHERE s.day BETWEEN :from AND :to ${if (profiles == null) "" else "AND s.profile_id IN (:ids)"}
                GROUP BY u.p
            )
            SELECT x.p, x.now_t, x.before_t, x.now_q, COALESCE(pr.name, '') AS name, COALESCE(pr.manufacturer, '') AS manufacturer
            FROM x LEFT JOIN sn_products pr ON pr.id = x.p
            WHERE x.now_t <> 0 OR x.before_t <> 0
        """.trimIndent()
        val params = range(before.from, now.to).addValue("nowFrom", Date.valueOf(now.from)).withIds(profiles)
        return jdbc.query(sql, params) { rs, _ ->
            HelperProductRow(
                productId = rs.getInt("p"),
                name = rs.getString("name"),
                manufacturer = rs.getString("manufacturer"),
                nowTiyn = rs.getLong("now_t"),
                beforeTiyn = rs.getLong("before_t"),
                nowQtyMilli = rs.getLong("now_q"),
            )
        }
    }

    /** Promo sales of each pharmacy of the view in [now] and in [before], tiyn: profile to (now, before). */
    fun promoByPharmacy(
        now: AnalyticsPeriod,
        before: AnalyticsPeriod,
        profiles: Set<Long>?,
        promo: Set<Int>,
    ): Map<Long, Pair<Long, Long>> {
        if (promo.isEmpty() || (profiles != null && profiles.isEmpty())) return emptyMap()
        jdbc.jdbcTemplate.execute(SLOW)
        val sql = """
            SELECT s.profile_id,
                   COALESCE(sum(x.a) FILTER (WHERE s.day >= :nowFrom), 0) AS now_t,
                   COALESCE(sum(x.a) FILTER (WHERE s.day < :nowFrom), 0) AS before_t
            FROM sn_sales_day s
            CROSS JOIN LATERAL (
                SELECT COALESCE(sum(u.a), 0) AS a FROM unnest(s.product_ids, s.sum_tiyn) AS u(p, a)
                WHERE u.p = ANY(CAST(:promo AS int[]))
            ) x
            WHERE s.day BETWEEN :from AND :to ${if (profiles == null) "" else "AND s.profile_id IN (:ids)"}
            GROUP BY s.profile_id
        """.trimIndent()
        val params = range(before.from, now.to)
            .addValue("nowFrom", Date.valueOf(now.from))
            .addValue("promo", promo.sorted().joinToString(",", "{", "}"))
            .withIds(profiles)
        return jdbc.query(sql, params) { rs, _ ->
            rs.getLong("profile_id") to (rs.getLong("now_t") to rs.getLong("before_t"))
        }.toMap()
    }

    /**
     * Standard-N products that are promo products of the admin panel: matched as on the tills, by the name key, and by any
     * barcode once the products carry their barcodes (INK-527).
     */
    fun promoProducts(): Set<Int> {
        val barcodes = hasBarcodes()
        val sql = """
            WITH ${PromoProductsSql.CTE}
            SELECT pr.id FROM sn_products pr
            WHERE 'name:' || ${BonusNameKey.sql("pr.name")} IN (SELECT bc FROM promo)
            ${if (barcodes) "OR pr.barcodes && ARRAY(SELECT bc FROM promo)" else ""}
        """.trimIndent()
        return jdbc.query(sql, MapSqlParameterSource()) { rs, _ -> rs.getInt("id") }.toSet()
    }

    private fun hasBarcodes(): Boolean =
        (
            jdbc.queryForObject(
                "SELECT count(*) FROM information_schema.columns WHERE table_name = 'sn_products' AND column_name = 'barcodes'",
                MapSqlParameterSource(),
                Int::class.java,
            ) ?: 0
            ) > 0

    private fun range(from: LocalDate, to: LocalDate) =
        MapSqlParameterSource("from", Date.valueOf(from)).addValue("to", Date.valueOf(to))

    private fun MapSqlParameterSource.withIds(profiles: Set<Long>?): MapSqlParameterSource =
        if (profiles == null) this else addValue("ids", profiles)

    private companion object {
        /** Unpacking eight weeks of the whole network takes more than a page gets. */
        const val SLOW = "SET LOCAL statement_timeout = '90s'"
    }
}
