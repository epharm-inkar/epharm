package kz.epharm.publicapi

import java.sql.Timestamp
import java.time.Clock
import java.time.LocalDate
import kz.epharm.dashboard.dto.SubstitutionPharmacyDto
import kz.epharm.dashboard.service.AnalyticsPeriod
import kz.epharm.dashboard.service.PharmacyPlaces
import kz.epharm.dashboard.service.StatementLimit
import kz.epharm.shared.error.AppException
import kz.epharm.shared.error.ErrorCode
import org.springframework.beans.factory.annotation.Value
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Transactional

enum class DailyGroup { pharmacy, pharmacist }

/** One day of one pharmacy (or of one pharmacist in one pharmacy): the shape a BI tool draws a chart from. */
data class PublicSalesDayRowDto(
    val date: String,
    val pharmacyId: String,
    val pharmacyName: String,
    val city: String?,
    val division: Int?,
    /** Only with `by=pharmacist`; null for receipts whose seller is unknown. */
    val pharmacistId: String?,
    val pharmacistName: String?,
    val receipts: Int,
    val amount: Long,
    /** With `by=pharmacist` only the promo of receipts with a known seller: the receipts of the others are not read by line. */
    val promoAmount: Long,
    val tipSold: Int,
    val tipAmount: Long,
)

data class PublicSalesDailyDto(
    val from: String,
    val to: String,
    val groupBy: DailyGroup,
    val rows: List<PublicSalesDayRowDto>,
)

/** Sales by day for the API, from the same sums by day as the admin reports (never from the receipts). */
@Component
class PublicSalesDaily(
    private val jdbc: NamedParameterJdbcTemplate,
    @Value("\${app.analytics.window-days:90}") private val windowDays: Long,
    private val clock: Clock = Clock.systemUTC(),
) {

    @Transactional(readOnly = true)
    fun between(from: LocalDate?, to: LocalDate?, by: DailyGroup): PublicSalesDailyDto {
        val period = AnalyticsPeriod.of(from, to, windowDays, clock)
        if (by == DailyGroup.pharmacist && period.days > MAX_PHARMACIST_DAYS) {
            throw AppException(
                ErrorCode.VALIDATION_FAILED,
                "По фармацевтам по дням не больше $MAX_PHARMACIST_DAYS дней за запрос: разбейте период",
            )
        }
        jdbc.jdbcTemplate.execute(StatementLimit.PAGE)
        val params = MapSqlParameterSource()
            .addValue("since", Timestamp.from(period.since))
            .addValue("until", Timestamp.from(period.until))
            .addValue("firstDay", period.from.toString())
            .addValue("lastDay", period.to.toString())
        val rows = jdbc.query(if (by == DailyGroup.pharmacy) BY_PHARMACY else BY_PHARMACIST, params) { rs, _ ->
            Raw(
                date = rs.getString("day"),
                pharmacyId = rs.getString("pharmacy_id"),
                pharmacistId = rs.getString("pharmacist_id"),
                receipts = rs.getInt("receipts"),
                amount = rs.getLong("amount"),
                promoAmount = rs.getLong("promo_amount"),
                tipSold = rs.getInt("tip_sold"),
                tipAmount = rs.getLong("tip_amount"),
            )
        }
        val pharmacies = PharmacyPlaces.pharmacies(jdbc, rows.map { it.pharmacyId }.filter { it.isNotBlank() }.toSet())
            .associateBy { it.id }
        val sellers = PharmacyPlaces.sellers(jdbc, rows.mapNotNull { it.pharmacistId?.ifBlank { null } }.toSet())
            .associate { it.id to it.name }
        return PublicSalesDailyDto(
            from = period.from.toString(),
            to = period.to.toString(),
            groupBy = by,
            rows = rows.map { it.toDto(pharmacies[it.pharmacyId], sellers, by) },
        )
    }

    private data class Raw(
        val date: String,
        val pharmacyId: String,
        val pharmacistId: String?,
        val receipts: Int,
        val amount: Long,
        val promoAmount: Long,
        val tipSold: Int,
        val tipAmount: Long,
    ) {
        fun toDto(pharmacy: SubstitutionPharmacyDto?, sellers: Map<String, String>, by: DailyGroup): PublicSalesDayRowDto {
            val seller = pharmacistId?.ifBlank { null }
            return PublicSalesDayRowDto(
                date = date,
                pharmacyId = pharmacyId,
                pharmacyName = pharmacy?.name ?: PublicSalesSummary.UNKNOWN,
                city = pharmacy?.city?.ifBlank { null },
                division = pharmacy?.division,
                pharmacistId = if (by == DailyGroup.pharmacist) seller else null,
                pharmacistName = if (by == DailyGroup.pharmacist) {
                    seller?.let { sellers[it] ?: it } ?: PublicSalesSummary.UNKNOWN
                } else {
                    null
                },
                receipts = receipts,
                amount = amount,
                promoAmount = promoAmount,
                tipSold = tipSold,
                tipAmount = tipAmount,
            )
        }
    }

    private companion object {
        const val MAX_PHARMACIST_DAYS = 93L

        /** An accepted offer at its offer price, by the Almaty day it was shown: the rule of the Analytics page. */
        const val TIPS = """
            SELECT (e.shown_at AT TIME ZONE 'Asia/Almaty')::date AS day,
                   COALESCE(NULLIF(e.pharmacist_id, ''), s.pharmacist_id, '') AS pharmacist_id,
                   COALESCE(e.pharmacy_id, '') AS pharmacy_id,
                   COUNT(*) AS tip_sold, COALESCE(SUM(e.expected_amount), 0) AS tip_amount
            FROM recommendation_shows e
            LEFT JOIN pos_sales s ON s.id = e.sale_id
            WHERE e.shown_at >= :since AND e.shown_at < :until AND (e.outcome = 'accepted' OR e.sold_at IS NOT NULL)
            GROUP BY 1, 2, 3
        """

        val BY_PHARMACY = """
            WITH tips AS ($TIPS),
            sales AS (
                SELECT day, pharmacy_id, SUM(receipts) AS receipts, SUM(amount) AS amount
                FROM pharmacist_sales_daily
                WHERE day BETWEEN CAST(:firstDay AS date) AND CAST(:lastDay AS date)
                GROUP BY 1, 2
            ), promo AS (
                SELECT day, pharmacy_id, SUM(amount) AS amount
                FROM promo_sales_daily
                WHERE day BETWEEN CAST(:firstDay AS date) AND CAST(:lastDay AS date)
                GROUP BY 1, 2
            ), tip AS (
                SELECT day, pharmacy_id, SUM(tip_sold) AS tip_sold, SUM(tip_amount) AS tip_amount FROM tips GROUP BY 1, 2
            ), keys AS (
                SELECT day, pharmacy_id FROM sales UNION SELECT day, pharmacy_id FROM promo
                UNION SELECT day, pharmacy_id FROM tip
            )
            SELECT TO_CHAR(k.day, 'YYYY-MM-DD') AS day, k.pharmacy_id, NULL AS pharmacist_id,
                   COALESCE(s.receipts, 0) AS receipts, COALESCE(s.amount, 0) AS amount,
                   ROUND(COALESCE(p.amount, 0)) AS promo_amount,
                   COALESCE(t.tip_sold, 0) AS tip_sold, COALESCE(t.tip_amount, 0) AS tip_amount
            FROM keys k
            LEFT JOIN sales s ON s.day = k.day AND s.pharmacy_id = k.pharmacy_id
            LEFT JOIN promo p ON p.day = k.day AND p.pharmacy_id = k.pharmacy_id
            LEFT JOIN tip t ON t.day = k.day AND t.pharmacy_id = k.pharmacy_id
            ORDER BY k.day, k.pharmacy_id
        """

        val BY_PHARMACIST = """
            WITH tips AS ($TIPS),
            sales AS (
                SELECT day, pharmacist_id, pharmacy_id, SUM(receipts) AS receipts, SUM(amount) AS amount,
                       SUM(promo_amount) AS promo_amount
                FROM pharmacist_sales_daily
                WHERE day BETWEEN CAST(:firstDay AS date) AND CAST(:lastDay AS date)
                GROUP BY 1, 2, 3
            ), keys AS (
                SELECT day, pharmacist_id, pharmacy_id FROM sales UNION SELECT day, pharmacist_id, pharmacy_id FROM tips
            )
            SELECT TO_CHAR(k.day, 'YYYY-MM-DD') AS day, k.pharmacy_id, k.pharmacist_id,
                   COALESCE(s.receipts, 0) AS receipts, COALESCE(s.amount, 0) AS amount,
                   ROUND(COALESCE(s.promo_amount, 0)) AS promo_amount,
                   COALESCE(t.tip_sold, 0) AS tip_sold, COALESCE(t.tip_amount, 0) AS tip_amount
            FROM keys k
            LEFT JOIN sales s ON s.day = k.day AND s.pharmacist_id = k.pharmacist_id AND s.pharmacy_id = k.pharmacy_id
            LEFT JOIN tips t ON t.day = k.day AND t.pharmacist_id = k.pharmacist_id AND t.pharmacy_id = k.pharmacy_id
            ORDER BY k.day, k.pharmacy_id, k.pharmacist_id
        """
    }
}
