package kz.epharm.dashboard.service

import java.sql.Timestamp
import java.time.Clock
import java.time.LocalDate
import kz.epharm.dashboard.dto.SalesCellDto
import kz.epharm.dashboard.dto.SalesDayDto
import kz.epharm.dashboard.dto.SalesFiguresDto
import kz.epharm.dashboard.dto.SalesReportDto
import org.springframework.beans.factory.annotation.Value
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Transactional

/**
 * «Эффективность продаж» (Sasha, 14.12.2026): all sales, sales of the promo products and promo sold by an ePharm tip, for
 * the chosen days and for as many days right before them, so every pharmacist, pharmacy, city and division gets its growth.
 *
 * Sales and promo come from the sums by day ([PharmacistSalesDaily]), never from the receipts. A receipt without a known
 * seller has no promo lines there, so its pharmacy gets the rest of its promo sales from `promo_sales_daily` (every
 * receipt of the pharmacy). Promo products are the active promos of today in both periods: the comparison is of the same
 * products. Tips sold are counted as on the Analytics page: an accepted offer at the offer price, by the day it was shown.
 */
@Component
class SalesReportQuery(
    private val jdbc: NamedParameterJdbcTemplate,
    @Value("\${app.analytics.window-days:90}") private val windowDays: Long,
    private val network: SalesNetworkQuery,
    private val clock: Clock = Clock.systemUTC(),
) {

    @Transactional(readOnly = true)
    fun between(from: LocalDate?, to: LocalDate?): SalesReportDto {
        jdbc.jdbcTemplate.execute(StatementLimit.PAGE)
        val period = AnalyticsPeriod.of(from, to, windowDays, clock)
        val previous = previousOf(period)
        val now = figures(period)
        val before = figures(previous)
        val cells = (now.keys + before.keys).map { key ->
            SalesCellDto(
                sellerId = key.first,
                pharmacyId = key.second,
                now = now[key] ?: SalesFiguresDto(),
                before = before[key] ?: SalesFiguresDto(),
            )
        }.sortedWith(compareBy({ it.pharmacyId }, { it.sellerId }))
        return SalesReportDto(
            from = period.from.toString(),
            to = period.to.toString(),
            previousFrom = previous.from.toString(),
            previousTo = previous.to.toString(),
            missingDays = missingDays(period),
            previousMissingDays = missingDays(previous),
            cells = cells,
            daily = daily(period),
            sellers = PharmacyPlaces.sellers(jdbc, cells.map { it.sellerId }.filter { it.isNotBlank() }.toSet()),
            pharmacies = PharmacyPlaces.pharmacies(jdbc, cells.map { it.pharmacyId }.filter { it.isNotBlank() }.toSet()),
            network = network.network(period),
            coverage = network.coverage(period),
        )
    }

    /** The figures of one period by (pharmacist, pharmacy); a blank pharmacist is the unknown seller. */
    private fun figures(period: AnalyticsPeriod): Map<Pair<String, String>, SalesFiguresDto> {
        val params = params(period)
        val sales = jdbc.query(SALES, params) { rs, _ ->
            (rs.getString("pharmacist_id") to rs.getString("pharmacy_id")) to SalesFiguresDto(
                receipts = rs.getInt("receipts"),
                amount = rs.getLong("amount"),
                promoAmount = rs.getLong("promo_amount"),
            )
        }.toMap()
        val tips = jdbc.query(TIPS, params) { rs, _ ->
            (rs.getString("pharmacist_id") to rs.getString("pharmacy_id")) to SalesFiguresDto(
                tipSold = rs.getInt("sold"),
                tipAmount = rs.getLong("amount"),
            )
        }.toMap()
        val pharmacyPromo = jdbc.query(PHARMACY_PROMO, params) { rs, _ ->
            rs.getString("pharmacy_id") to rs.getLong("amount")
        }.toMap()
        val merged = (sales.keys + tips.keys).associateWith { key ->
            (sales[key] ?: SalesFiguresDto()) + (tips[key] ?: SalesFiguresDto())
        }
        return withUnknownSellerPromo(merged, pharmacyPromo)
    }

    /** The promo of a pharmacy its known sellers do not explain belongs to its receipts without a seller. */
    private fun withUnknownSellerPromo(
        cells: Map<Pair<String, String>, SalesFiguresDto>,
        pharmacyPromo: Map<String, Long>,
    ): Map<Pair<String, String>, SalesFiguresDto> {
        val known = cells.filterKeys { it.first.isNotBlank() }.entries
            .groupBy({ it.key.second }, { it.value.promoAmount })
            .mapValues { it.value.sum() }
        val extra = pharmacyPromo.mapNotNull { (pharmacyId, total) ->
            val rest = total - (known[pharmacyId] ?: 0)
            if (rest > 0) ("" to pharmacyId) to rest else null
        }.toMap()
        return (cells.keys + extra.keys).associateWith { key ->
            val cell = cells[key] ?: SalesFiguresDto()
            cell.copy(promoAmount = cell.promoAmount + (extra[key] ?: 0))
        }
    }

    private fun daily(period: AnalyticsPeriod): List<SalesDayDto> {
        val params = params(period)
        val sales = jdbc.query(DAILY_SALES, params) { rs, _ ->
            rs.getString("day") to (rs.getInt("receipts") to rs.getLong("amount"))
        }.toMap()
        val promo = jdbc.query(DAILY_PROMO, params) { rs, _ -> rs.getString("day") to rs.getLong("amount") }.toMap()
        val tips = jdbc.query(DAILY_TIPS, params) { rs, _ -> rs.getString("day") to rs.getLong("amount") }.toMap()
        return period.dates().map { date ->
            val day = date.toString()
            SalesDayDto(
                date = day,
                receipts = sales[day]?.first ?: 0,
                amount = sales[day]?.second ?: 0,
                promoAmount = promo[day] ?: 0,
                tipAmount = tips[day] ?: 0,
            )
        }
    }

    private fun missingDays(period: AnalyticsPeriod): Int {
        val ready = jdbc.queryForObject(
            """
            SELECT COUNT(*) FROM pharmacist_sales_days
            WHERE promo_products AND day BETWEEN CAST(:firstDay AS date) AND CAST(:lastDay AS date)
            """.trimIndent(),
            params(period),
            Int::class.java,
        ) ?: 0
        return (period.days.toInt() - ready).coerceAtLeast(0)
    }

    private fun params(period: AnalyticsPeriod) = MapSqlParameterSource()
        .addValue("since", Timestamp.from(period.since))
        .addValue("until", Timestamp.from(period.until))
        .addValue("firstDay", period.from.toString())
        .addValue("lastDay", period.to.toString())

    companion object {
        /** As many days as the chosen ones, right before them: 1–14 December is compared with 17–30 November. */
        fun previousOf(period: AnalyticsPeriod) =
            AnalyticsPeriod(period.from.minusDays(period.days), period.from.minusDays(1))

        private const val SALES = """
            SELECT pharmacist_id, pharmacy_id, SUM(receipts) AS receipts, SUM(amount) AS amount,
                   ROUND(SUM(promo_amount)) AS promo_amount
            FROM pharmacist_sales_daily
            WHERE day BETWEEN CAST(:firstDay AS date) AND CAST(:lastDay AS date)
            GROUP BY 1, 2
        """

        private const val PHARMACY_PROMO = """
            SELECT pharmacy_id, ROUND(SUM(amount)) AS amount
            FROM promo_sales_daily
            WHERE day BETWEEN CAST(:firstDay AS date) AND CAST(:lastDay AS date)
            GROUP BY 1
        """

        /** The rule of the Analytics page: an accepted offer (by the till or by the receipt) at its offer price. */
        private const val TIPS = """
            SELECT COALESCE(NULLIF(e.pharmacist_id, ''), s.pharmacist_id, '') AS pharmacist_id,
                   COALESCE(e.pharmacy_id, '') AS pharmacy_id,
                   COUNT(*) AS sold, COALESCE(SUM(e.expected_amount), 0) AS amount
            FROM recommendation_shows e
            LEFT JOIN pos_sales s ON s.id = e.sale_id
            WHERE e.shown_at >= :since AND e.shown_at < :until
              AND (e.outcome = 'accepted' OR e.sold_at IS NOT NULL)
            GROUP BY 1, 2
        """

        private const val DAILY_SALES = """
            SELECT TO_CHAR(day, 'YYYY-MM-DD') AS day, SUM(receipts) AS receipts, SUM(amount) AS amount
            FROM pharmacist_sales_daily
            WHERE day BETWEEN CAST(:firstDay AS date) AND CAST(:lastDay AS date)
            GROUP BY 1
        """

        private const val DAILY_PROMO = """
            SELECT TO_CHAR(day, 'YYYY-MM-DD') AS day, ROUND(SUM(amount)) AS amount
            FROM promo_sales_daily
            WHERE day BETWEEN CAST(:firstDay AS date) AND CAST(:lastDay AS date)
            GROUP BY 1
        """

        private const val DAILY_TIPS = """
            SELECT TO_CHAR((shown_at AT TIME ZONE 'Asia/Almaty')::date, 'YYYY-MM-DD') AS day,
                   COALESCE(SUM(expected_amount), 0) AS amount
            FROM recommendation_shows
            WHERE shown_at >= :since AND shown_at < :until AND (outcome = 'accepted' OR sold_at IS NOT NULL)
            GROUP BY 1
        """
    }
}
