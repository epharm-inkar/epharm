package kz.epharm.dashboard.service

import java.sql.ResultSet
import java.sql.Timestamp
import kz.epharm.dashboard.dto.PromoDayDto
import kz.epharm.dashboard.dto.PromoSalesDto
import kz.epharm.mobile.earn.BonusNameKey
import kz.epharm.shared.cache.TtlCache
import kz.epharm.shared.cache.inReadWriteTransaction
import java.time.Duration
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate
import org.springframework.stereotype.Component

/**
 * 01.12.2026: sales of the promo products by receipts, for the Analytics page. Grigoriy: «какую долю бонусных товаров,
 * сколько бонусных товаров продали, на какую сумму общую» — every sale counts, not only the tips.
 *
 * Promo products = the ACTIVE promos of the admin (the bonus list of the month), matched to receipt lines by barcode
 * or by the exact product name ([BonusNameKey]: part of the stock is sold under an internal Standard-N barcode);
 * the bonus per pack comes from the promo's first tier. One scan of pos_sales gives the days and the whole period
 * (GROUPING SETS), so distinct pharmacies and pharmacists of the period are exact.
 */
@Component
class PromoSalesQuery(private val jdbc: NamedParameterJdbcTemplate) {
    /**
     * 04.12.2026: the scan unpacks every receipt line of the period (15 s on average, up to 172 s for a long period).
     * The Analytics page asks for the same period again on every open and refresh; five minutes of staleness is fine
     * for a sales report, so one scan per period serves everyone meanwhile.
     */
    private val cache = TtlCache<AnalyticsPeriod, PromoSalesDto>(Duration.ofMinutes(5))

    fun between(period: AnalyticsPeriod): PromoSalesDto =
        if (inReadWriteTransaction()) load(period) else cache.get(period) { load(period) }

    private fun load(period: AnalyticsPeriod): PromoSalesDto {
        // Inside the read-only transaction of the summary: an abandoned summary must not keep a connection either.
        jdbc.jdbcTemplate.execute(StatementLimit.PAGE)
        val params = MapSqlParameterSource()
            .addValue("since", Timestamp.from(period.since))
            .addValue("until", Timestamp.from(period.until))
        val rows = jdbc.query(SQL, params) { rs, _ -> row(rs) }
        val total = rows.firstOrNull { it.date == null } ?: Row(null, 0, 0, 0, 0.0, 0, 0, 0, 0)
        val byDay = rows.filter { it.date != null }.associateBy { it.date }
        val tipReceipts = jdbc.query(TIP_RECEIPTS, params) { rs, _ -> rs.getString("day") to rs.getLong("receipts") }.toMap()
        val activePromos = jdbc.queryForObject(
            "SELECT COUNT(*) FROM promos WHERE status = 'active'",
            MapSqlParameterSource(),
            Long::class.java,
        ) ?: 0L
        return PromoSalesDto(
            activePromos = activePromos.toInt(),
            receipts = total.receipts,
            revenue = total.revenue,
            promoReceipts = total.promoReceipts,
            packs = total.packs,
            amount = total.amount,
            bonus = total.bonus,
            pharmacies = total.pharmacies.toInt(),
            pharmacists = total.pharmacists.toInt(),
            tipReceipts = tipReceipts[null] ?: 0,
            daily = period.dates().map { date ->
                val d = byDay[date.toString()]
                PromoDayDto(
                    date = date.toString(),
                    receipts = d?.receipts ?: 0,
                    revenue = d?.revenue ?: 0,
                    promoReceipts = d?.promoReceipts ?: 0,
                    packs = d?.packs ?: 0.0,
                    amount = d?.amount ?: 0,
                    bonus = d?.bonus ?: 0,
                    tipReceipts = tipReceipts[date.toString()] ?: 0,
                )
            },
        )
    }

    private data class Row(
        val date: String?,
        val receipts: Long,
        val revenue: Long,
        val promoReceipts: Long,
        val packs: Double,
        val amount: Long,
        val bonus: Long,
        val pharmacies: Long,
        val pharmacists: Long,
    )

    private fun row(rs: ResultSet) = Row(
        date = rs.getString("day"),
        receipts = rs.getLong("receipts"),
        revenue = rs.getLong("revenue"),
        promoReceipts = rs.getLong("promo_receipts"),
        packs = rs.getDouble("packs"),
        amount = rs.getLong("amount"),
        bonus = rs.getLong("bonus"),
        pharmacies = rs.getLong("pharmacies"),
        pharmacists = rs.getLong("pharmacists"),
    )

    private companion object {
        // Receipts with at least one product offered by a tip (03.12.2026, Sasha: under the share of promo receipts,
        // «чтобы можно было корреляцию видеть»), by the day of the receipt, as the rest of this block.
        const val TIP_RECEIPTS = """
            SELECT TO_CHAR((sold_at AT TIME ZONE 'Asia/Almaty')::date, 'YYYY-MM-DD') AS day,
                   COUNT(DISTINCT sale_id) AS receipts
            FROM recommendation_events
            WHERE sold_at >= :since AND sold_at < :until AND sale_id IS NOT NULL
            GROUP BY GROUPING SETS ((TO_CHAR((sold_at AT TIME ZONE 'Asia/Almaty')::date, 'YYYY-MM-DD')), ())
        """
        val SQL = """
            WITH ${PromoProductsSql.CTE}, s AS (
                SELECT id, pharmacy_id, pharmacist_id, total_amount, items,
                       TO_CHAR((printed_at AT TIME ZONE 'Asia/Almaty')::date, 'YYYY-MM-DD') AS d
                FROM pos_sales
                WHERE printed_at >= :since AND printed_at < :until
            ), all_days AS (
                SELECT d, COUNT(*) AS receipts, COALESCE(SUM(total_amount), 0) AS revenue
                FROM s GROUP BY GROUPING SETS ((d), ())
            ), promo_days AS (
                SELECT s.d,
                       COUNT(DISTINCT s.id) AS promo_receipts,
                       COALESCE(SUM((it ->> 'qty')::numeric), 0) AS packs,
                       COALESCE(SUM((it ->> 'total')::numeric), 0) AS amount,
                       COALESCE(SUM((it ->> 'qty')::numeric * promo.bonus), 0) AS bonus,
                       COUNT(DISTINCT s.pharmacy_id) AS pharmacies,
                       COUNT(DISTINCT NULLIF(s.pharmacist_id, '')) AS pharmacists
                FROM s
                CROSS JOIN LATERAL jsonb_array_elements(s.items) it
                LEFT JOIN promo by_code ON by_code.bc = it ->> 'barcode'
                LEFT JOIN promo by_name ON by_name.bc = 'name:' || ${BonusNameKey.sql("it ->> 'name'")}
                CROSS JOIN LATERAL (SELECT COALESCE(by_code.bonus, by_name.bonus) AS bonus) promo
                WHERE promo.bonus IS NOT NULL
                GROUP BY GROUPING SETS ((s.d), ())
            )
            SELECT a.d AS day, a.receipts, a.revenue,
                   COALESCE(p.promo_receipts, 0) AS promo_receipts, COALESCE(p.packs, 0) AS packs,
                   ROUND(COALESCE(p.amount, 0)) AS amount, ROUND(COALESCE(p.bonus, 0)) AS bonus,
                   COALESCE(p.pharmacies, 0) AS pharmacies, COALESCE(p.pharmacists, 0) AS pharmacists
            FROM all_days a
            LEFT JOIN promo_days p ON p.d IS NOT DISTINCT FROM a.d
        """.trimIndent()
    }
}
