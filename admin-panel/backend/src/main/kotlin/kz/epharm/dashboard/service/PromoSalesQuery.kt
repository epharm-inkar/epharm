package kz.epharm.dashboard.service

import java.sql.Date
import java.sql.Timestamp
import java.time.Duration
import kz.epharm.dashboard.dto.PromoDayDto
import kz.epharm.dashboard.dto.PromoPendingDto
import kz.epharm.dashboard.dto.PromoSalesDto
import kz.epharm.shared.cache.TtlCache
import kz.epharm.shared.cache.inReadWriteTransaction
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate
import org.springframework.stereotype.Component

/** The promo block of Analytics: the sales when every day of the period is computed, else how many days are. */
data class PromoSalesResult(val sales: PromoSalesDto?, val pending: PromoPendingDto?)

/**
 * 01.12.2026: sales of the promo products by receipts, for the Analytics page. Grigoriy: «какую долю бонусных товаров,
 * сколько бонусных товаров продали, на какую сумму общую» — every sale counts, not only the tips.
 *
 * Promo products = the ACTIVE promos of the admin (the bonus list of the month), matched to receipt lines by barcode
 * or by the exact product name; the bonus per pack comes from the promo's first tier.
 *
 * 17.12.2026: the block reads the daily sums of [PharmacistSalesDaily] (pharmacist_sales_daily, promo_sales_daily,
 * promo_receipts_daily) instead of unpacking every receipt line of the period: 0.9 s instead of 17 s for 30 days on
 * prod, where 17 s ran over the 15 s page limit and the whole summary failed («Не удалось загрузить сводку»). The
 * figures matched the old scan within 0.05 % (receipts that reached the server after the day was last computed). Refunds
 * are left out, as in the reports by pharmacist and by promo product. Until every day of the period is computed for
 * the current promo list (after a promo changes, or right after the release), the block says how many days are ready.
 */
@Component
class PromoSalesQuery(
    private val jdbc: NamedParameterJdbcTemplate,
    private val daily: PharmacistSalesDaily,
) {
    /** The page refreshes every 15 s: one read per period and promo list serves everyone for a minute. */
    private val cache = TtlCache<Pair<AnalyticsPeriod, String>, PromoSalesResult>(Duration.ofMinutes(1))

    fun between(period: AnalyticsPeriod): PromoSalesResult {
        val key = daily.promoKey()
        return if (inReadWriteTransaction()) load(period, key) else cache.get(period to key) { load(period, key) }
    }

    private fun load(period: AnalyticsPeriod, key: String): PromoSalesResult {
        jdbc.jdbcTemplate.execute(StatementLimit.PAGE)
        val params = MapSqlParameterSource()
            .addValue("from", Date.valueOf(period.from))
            .addValue("to", Date.valueOf(period.to))
            .addValue("since", Timestamp.from(period.since))
            .addValue("until", Timestamp.from(period.until))
            .addValue("key", key)
        val ready = jdbc.queryForObject(READY_DAYS, params, Long::class.java) ?: 0L
        if (ready < period.days) return PromoSalesResult(null, PromoPendingDto(ready.toInt(), period.days.toInt()))

        val byDay = jdbc.query(BY_DAY, params) { rs, _ ->
            rs.getString("day") to PromoDayDto(
                date = rs.getString("day"),
                receipts = rs.getLong("receipts"),
                revenue = rs.getLong("revenue"),
                promoReceipts = rs.getLong("promo_receipts"),
                packs = rs.getDouble("packs"),
                amount = rs.getLong("amount"),
                bonus = rs.getLong("bonus"),
            )
        }.toMap()
        val people = jdbc.queryForObject(PEOPLE, params) { rs, _ -> rs.getLong("pharmacies") to rs.getLong("pharmacists") }
            ?: (0L to 0L)
        val tipReceipts = jdbc.query(TIP_RECEIPTS, params) { rs, _ -> rs.getString("day") to rs.getLong("receipts") }.toMap()
        val activePromos = jdbc.queryForObject(
            "SELECT COUNT(*) FROM promos WHERE status = 'active'",
            MapSqlParameterSource(),
            Long::class.java,
        ) ?: 0L
        val days = period.dates().map { date ->
            val day = date.toString()
            (byDay[day] ?: PromoDayDto(day, 0, 0, 0, 0.0, 0, 0)).copy(tipReceipts = tipReceipts[day] ?: 0)
        }
        return PromoSalesResult(
            PromoSalesDto(
                activePromos = activePromos.toInt(),
                receipts = days.sumOf { it.receipts },
                revenue = days.sumOf { it.revenue },
                promoReceipts = days.sumOf { it.promoReceipts },
                packs = days.sumOf { it.packs },
                amount = days.sumOf { it.amount },
                bonus = days.sumOf { it.bonus },
                pharmacies = people.first.toInt(),
                pharmacists = people.second.toInt(),
                tipReceipts = tipReceipts[null] ?: 0,
                daily = days,
            ),
            null,
        )
    }

    private companion object {
        /** Days of the period computed for the current promo list, promo receipts included. */
        const val READY_DAYS = """
            SELECT COUNT(*) FROM pharmacist_sales_days
            WHERE day BETWEEN :from AND :to AND promo_key = :key AND promo_products AND promo_receipts
        """

        /** Each day: every receipt (sellers known or not), then the promo lines and the receipts holding them. */
        const val BY_DAY = """
            WITH all_days AS (
                SELECT day, SUM(receipts) AS receipts, SUM(amount) AS revenue
                FROM pharmacist_sales_daily WHERE day BETWEEN :from AND :to GROUP BY day
            ), promo_days AS (
                SELECT d.day, SUM(d.packs) AS packs, SUM(d.amount) AS amount,
                       SUM(d.packs * COALESCE((p.tiers -> 0 ->> 'bonus')::numeric, 0)) AS bonus
                FROM promo_sales_daily d
                LEFT JOIN promos p ON p.id = d.promo_id
                WHERE d.day BETWEEN :from AND :to GROUP BY d.day
            )
            SELECT TO_CHAR(COALESCE(a.day, p.day, r.day), 'YYYY-MM-DD') AS day,
                   COALESCE(a.receipts, 0) AS receipts, COALESCE(a.revenue, 0) AS revenue,
                   COALESCE(r.promo_receipts, 0) AS promo_receipts, COALESCE(p.packs, 0) AS packs,
                   ROUND(COALESCE(p.amount, 0)) AS amount, ROUND(COALESCE(p.bonus, 0)) AS bonus
            FROM all_days a
            FULL JOIN promo_days p ON p.day = a.day
            FULL JOIN (SELECT day, promo_receipts FROM promo_receipts_daily WHERE day BETWEEN :from AND :to) r
                ON r.day = COALESCE(a.day, p.day)
        """

        /** Distinct over the whole period: a pharmacy or a pharmacist that sold promo products on any day. */
        const val PEOPLE = """
            SELECT (SELECT COUNT(DISTINCT NULLIF(pharmacy_id, '')) FROM promo_sales_daily
                    WHERE day BETWEEN :from AND :to) AS pharmacies,
                   (SELECT COUNT(DISTINCT pharmacist_id) FROM pharmacist_sales_daily
                    WHERE day BETWEEN :from AND :to AND pharmacist_id <> '' AND (promo_packs <> 0 OR promo_amount <> 0))
                       AS pharmacists
        """

        // Receipts with at least one product offered by a tip (03.12.2026, Sasha: under the share of promo receipts,
        // «чтобы можно было корреляцию видеть»), by the day of the receipt, as the rest of this block.
        const val TIP_RECEIPTS = """
            SELECT TO_CHAR((sold_at AT TIME ZONE 'Asia/Almaty')::date, 'YYYY-MM-DD') AS day,
                   COUNT(DISTINCT sale_id) AS receipts
            FROM recommendation_shows
            WHERE sold_at >= :since AND sold_at < :until AND sale_id IS NOT NULL
            GROUP BY GROUPING SETS ((TO_CHAR((sold_at AT TIME ZONE 'Asia/Almaty')::date, 'YYYY-MM-DD')), ())
        """
    }
}
