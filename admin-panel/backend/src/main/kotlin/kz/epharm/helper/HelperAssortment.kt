package kz.epharm.helper

import java.sql.Date
import java.time.LocalDate
import org.springframework.jdbc.core.RowCallbackHandler
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate
import org.springframework.stereotype.Component

/** A product most of the network sells every month: how many pharmacies sell it and what one of them takes for it. */
data class HelperCoreProduct(val productId: Int, val name: String, val manufacturer: String, val sellers: Int, val medianTiyn: Long)

/**
 * The core assortment of the last four weeks: products sold by at least [HelperAssortment.CORE_SHARE] of the pharmacies that
 * traded on most days, and for each such pharmacy what it sold of them (all four weeks, and the last week).
 */
data class HelperCore(
    val from: LocalDate,
    val to: LocalDate,
    val assessed: Set<Long>,
    val products: Map<Int, HelperCoreProduct>,
    /** profile → product → (tiyn of four weeks, tiyn of the last week). */
    val sold: Map<Long, Map<Int, Pair<Long, Long>>>,
)

/** One pharmacy's gaps: core products it never sold in four weeks, and those it sold and stopped selling a week ago. */
data class HelperPharmacyGaps(val missing: List<Int>, val stopped: List<Int>)

@Component
class HelperAssortment(private val jdbc: NamedParameterJdbcTemplate) {

    /** Runs inside the caller's transaction (the statement time limit is local to it). */
    fun core(to: LocalDate): HelperCore {
        val from = to.minusDays(WINDOW_DAYS - 1)
        val recentFrom = to.minusDays(RECENT_DAYS - 1)
        jdbc.jdbcTemplate.execute("SET LOCAL statement_timeout = '120s'")
        val params = MapSqlParameterSource("from", Date.valueOf(from))
            .addValue("to", Date.valueOf(to))
            .addValue("recentFrom", Date.valueOf(recentFrom))
            .addValue("minDays", MIN_TRADING_DAYS)
            .addValue("share", CORE_SHARE)
        val products = mutableMapOf<Int, HelperCoreProduct>()
        val sold = mutableMapOf<Long, MutableMap<Int, Pair<Long, Long>>>()
        val assessed = jdbc.query(ACTIVE, params) { rs, _ -> rs.getLong("profile_id") }.toSet()
        jdbc.query(
            CORE,
            params,
            RowCallbackHandler { rs ->
                val product = rs.getInt("p")
                products.getOrPut(product) {
                    HelperCoreProduct(
                        product, rs.getString("name").orEmpty(), rs.getString("manufacturer").orEmpty(),
                        rs.getInt("sellers"), rs.getLong("median_t"),
                    )
                }
                sold.getOrPut(rs.getLong("profile_id")) { mutableMapOf() }[product] = rs.getLong("a") to rs.getLong("recent")
            },
        )
        return HelperCore(from, to, assessed, products, sold)
    }

    companion object {
        const val WINDOW_DAYS = 28L
        const val RECENT_DAYS = 7L

        /** A pharmacy that traded on fewer days (new, closed, renovated) is not judged and does not set the norm. */
        const val MIN_TRADING_DAYS = 20

        /** Sold by 70% of the pharmacies: a customer expects it anywhere. */
        const val CORE_SHARE = 0.7

        /** A product stopped when the pharmacy sold at least this many weeks of the network median before the last week. */
        const val STOPPED_WEEKS = 2.0

        /** Gaps of one pharmacy; pure, so the rule is tested without a database. */
        fun gaps(core: HelperCore, profile: Long): HelperPharmacyGaps? {
            if (profile !in core.assessed) return null
            val sold = core.sold[profile].orEmpty()
            val missing = core.products.keys.filter { it !in sold }
            val stopped = sold.filter { (product, figures) ->
                val (all, recent) = figures
                val weekly = (core.products[product]?.medianTiyn ?: 0) / (WINDOW_DAYS / RECENT_DAYS).toDouble()
                recent <= 0 && weekly > 0 && all >= STOPPED_WEEKS * weekly
            }.keys.toList()
            return HelperPharmacyGaps(missing, stopped)
        }

        private val ACTIVE = """
            SELECT profile_id FROM sn_sales_day
            WHERE day BETWEEN :from AND :to AND amount_tiyn > 0
            GROUP BY profile_id HAVING count(*) >= :minDays
        """.trimIndent()

        /** Bags and services are sold everywhere and say nothing about the assortment. */
        private val CORE = """
            WITH active AS ($ACTIVE),
            pp AS (
                SELECT s.profile_id, u.p, sum(u.a) AS a, COALESCE(sum(u.a) FILTER (WHERE s.day >= :recentFrom), 0) AS recent
                FROM sn_sales_day s
                JOIN active ac ON ac.profile_id = s.profile_id
                CROSS JOIN LATERAL unnest(s.product_ids, s.sum_tiyn) AS u(p, a)
                WHERE s.day BETWEEN :from AND :to
                GROUP BY s.profile_id, u.p
            ),
            core AS (
                SELECT pp.p, count(*) AS sellers, percentile_cont(0.5) WITHIN GROUP (ORDER BY pp.a) AS median_t
                FROM pp
                JOIN sn_products pr ON pr.id = pp.p
                WHERE pp.a > 0 AND pr.name !~* '^\s*(пакет|услуга|доставка)'
                GROUP BY pp.p
                HAVING count(*) >= :share * (SELECT count(*) FROM active)
            )
            SELECT pp.profile_id, pp.p, pp.a::bigint AS a, pp.recent::bigint AS recent,
                   core.sellers, core.median_t::bigint AS median_t, pr.name, pr.manufacturer
            FROM pp
            JOIN core ON core.p = pp.p
            JOIN sn_products pr ON pr.id = pp.p
            WHERE pp.a > 0
        """.trimIndent()
    }
}
