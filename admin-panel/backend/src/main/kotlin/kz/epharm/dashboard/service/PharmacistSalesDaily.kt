package kz.epharm.dashboard.service

import java.sql.Timestamp
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.util.concurrent.ConcurrentHashMap
import kz.epharm.mobile.earn.BonusNameKey
import org.slf4j.LoggerFactory
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Transactional

/**
 * Limits for the statements of the analytics: a page gives up after 15 seconds (the report after 60), but its query went on
 * and kept a connection. 03.12.2026 that emptied the pool and the tills got 502. For the current transaction only.
 */
object StatementLimit {
    const val PAGE = "SET LOCAL statement_timeout = '15s'"
    const val JOB = "SET LOCAL statement_timeout = '30s'"
}

/**
 * The sums of one day for the report by pharmacist and for the report by promo product ([PromoProductsReportQuery]):
 * computed from the receipts of that day, both replaced as a whole in one transaction.
 */
@Component
class PharmacistSalesDaily(
    private val jdbc: NamedParameterJdbcTemplate,
    private val clock: Clock = Clock.systemUTC(),
) {
    /**
     * The promo products of the admin panel now: another list means other promo sums, so every day is computed anew.
     * The promo of each code is in the key too: a code moved to another promo moves its sales.
     */
    @Transactional(readOnly = true)
    fun promoKey(): String {
        jdbc.jdbcTemplate.execute(StatementLimit.PAGE)
        return jdbc.jdbcTemplate.queryForObject(
            "WITH ${PromoProductsSql.CTE} SELECT COALESCE(md5(string_agg(bc || '=' || promo_id, '|' ORDER BY bc)), '') FROM promo",
            String::class.java,
        ) ?: ""
    }

    /** The day that needs computing most, or null when all of them are fresh. */
    @Transactional(readOnly = true)
    fun nextDay(promoKey: String, skip: Set<LocalDate>): LocalDate? {
        val now = clock.instant()
        val today = now.atZone(AnalyticsPeriod.ALMATY).toLocalDate()
        val done = jdbc.query(
            "SELECT day, promo_key, computed_at, promo_products, promo_receipts FROM pharmacist_sales_days",
        ) { rs, _ ->
            rs.getObject("day", LocalDate::class.java) to Computed(
                rs.getString("promo_key"),
                rs.getTimestamp("computed_at").toInstant(),
                rs.getBoolean("promo_products") && rs.getBoolean("promo_receipts"),
            )
        }.toMap()
        // Newest first: the days people look at are ready first.
        return (0 until AnalyticsPeriod.MAX_DAYS).asSequence().map { today.minusDays(it) }
            .filter { it !in skip }
            .firstOrNull { day ->
                val state = done[day]
                state == null || state.promoKey != promoKey || !state.promoProducts ||
                    isOld(day, today, state.at, now)
            }
    }

    /** Receipts reach the server late: today and yesterday change all day, the last weeks once a day. */
    private fun isOld(day: LocalDate, today: LocalDate, computedAt: Instant, now: Instant): Boolean {
        val age = Duration.between(computedAt, now)
        return when {
            day == today -> age >= Duration.ofMinutes(10)
            day == today.minusDays(1) -> age >= Duration.ofHours(1)
            day >= today.minusDays(LATE_DAYS) -> age >= Duration.ofHours(24)
            else -> false
        }
    }

    @Transactional
    fun compute(day: LocalDate, promoKey: String) {
        jdbc.jdbcTemplate.execute(StatementLimit.JOB)
        val period = AnalyticsPeriod(day, day)
        val params = MapSqlParameterSource()
            .addValue("day", day.toString())
            .addValue("since", Timestamp.from(period.since))
            .addValue("until", Timestamp.from(period.until))
            .addValue("promoKey", promoKey)
            .addValue("now", Timestamp.from(clock.instant()))
        jdbc.update("DELETE FROM pharmacist_sales_daily WHERE day = CAST(:day AS date)", params)
        jdbc.update(INSERT, params)
        jdbc.update("DELETE FROM promo_sales_daily WHERE day = CAST(:day AS date)", params)
        jdbc.update(INSERT_PROMO, params)
        jdbc.update("DELETE FROM promo_receipts_daily WHERE day = CAST(:day AS date)", params)
        jdbc.update(INSERT_PROMO_RECEIPTS, params)
        jdbc.update(
            """
            INSERT INTO pharmacist_sales_days (day, promo_key, computed_at, promo_products, promo_receipts)
            VALUES (CAST(:day AS date), :promoKey, :now, TRUE, TRUE)
            ON CONFLICT (day) DO UPDATE SET promo_key = EXCLUDED.promo_key, computed_at = EXCLUDED.computed_at,
                                            promo_products = TRUE, promo_receipts = TRUE
            """.trimIndent(),
            params,
        )
    }

    private data class Computed(val promoKey: String, val at: Instant, val promoProducts: Boolean)

    private companion object {
        const val LATE_DAYS = 35L

        // Promo or not is decided once per product, not per line. Receipts without a seller are only counted, so their
        // lines stay unread; a receipt without lines is still a receipt.
        val INSERT = """
            INSERT INTO pharmacist_sales_daily (day, pharmacist_id, pharmacy_id, reported_name, receipts, amount, packs,
                                                promo_packs, promo_amount)
            WITH ${PromoProductsSql.CTE}, lines AS MATERIALIZED (
                SELECT s.pharmacist_id, s.pharmacy_id, s.pharmacist_name, s.total_amount, COALESCE(i.line, 1) AS line,
                       COALESCE(i.it ->> 'barcode', '') AS barcode, COALESCE(i.it ->> 'name', '') AS name,
                       COALESCE((i.it ->> 'qty')::numeric, 0) AS qty, COALESCE((i.it ->> 'total')::numeric, 0) AS total
                FROM pos_sales s
                LEFT JOIN LATERAL jsonb_array_elements(
                    CASE WHEN s.pharmacist_id = '' THEN '[]'::jsonb ELSE s.items END
                ) WITH ORDINALITY AS i(it, line) ON TRUE
                WHERE s.printed_at >= :since AND s.printed_at < :until AND ${PromoProductsSql.notRefund("s")}
            ), promo_products AS (
                SELECT p.barcode, p.name FROM (SELECT DISTINCT barcode, name FROM lines) p
                WHERE ${PromoProductsSql.isPromo("p.barcode", "p.name")}
            )
            SELECT CAST(:day AS date), l.pharmacist_id, l.pharmacy_id, MAX(NULLIF(l.pharmacist_name, '')) AS reported_name,
                   COUNT(*) FILTER (WHERE l.line = 1) AS receipts,
                   COALESCE(SUM(l.total_amount) FILTER (WHERE l.line = 1), 0) AS amount,
                   SUM(l.qty) AS packs,
                   COALESCE(SUM(l.qty) FILTER (WHERE pp.name IS NOT NULL), 0) AS promo_packs,
                   COALESCE(SUM(l.total) FILTER (WHERE pp.name IS NOT NULL), 0) AS promo_amount
            FROM lines l
            LEFT JOIN promo_products pp ON pp.barcode = l.barcode AND pp.name = l.name
            GROUP BY l.pharmacist_id, l.pharmacy_id
            HAVING COUNT(*) FILTER (WHERE l.line = 1) > 0
        """.trimIndent()

        // Every receipt of the day, a seller known or not: the promo report counts what the pharmacies sold. A line is
        // matched by its barcode first, then by the exact product name, as in the promo block of Analytics.
        val INSERT_PROMO = """
            INSERT INTO promo_sales_daily (day, promo_id, pharmacy_id, receipts, packs, amount)
            WITH ${PromoProductsSql.CTE}, lines AS MATERIALIZED (
                SELECT s.id, COALESCE(s.pharmacy_id, '') AS pharmacy_id,
                       COALESCE(it ->> 'barcode', '') AS barcode, COALESCE(it ->> 'name', '') AS name,
                       COALESCE((it ->> 'qty')::numeric, 0) AS qty, COALESCE((it ->> 'total')::numeric, 0) AS total
                FROM pos_sales s
                CROSS JOIN LATERAL jsonb_array_elements(s.items) it
                WHERE s.printed_at >= :since AND s.printed_at < :until AND ${PromoProductsSql.notRefund("s")}
            ), products AS (
                SELECT p.barcode, p.name, COALESCE(by_code.promo_id, by_name.promo_id) AS promo_id
                FROM (SELECT DISTINCT barcode, name FROM lines) p
                LEFT JOIN promo by_code ON by_code.bc = p.barcode
                LEFT JOIN promo by_name ON by_name.bc = 'name:' || ${BonusNameKey.sql("p.name")}
            )
            SELECT CAST(:day AS date), pp.promo_id, l.pharmacy_id, COUNT(DISTINCT l.id), SUM(l.qty), SUM(l.total)
            FROM lines l
            JOIN products pp ON pp.barcode = l.barcode AND pp.name = l.name
            WHERE pp.promo_id IS NOT NULL
            GROUP BY pp.promo_id, l.pharmacy_id
        """.trimIndent()

        // 17.12.2026: receipts with at least one promo product, for the share of promo receipts on Analytics. A receipt
        // counts once however many promos it holds, so it cannot come from promo_sales_daily.
        val INSERT_PROMO_RECEIPTS = """
            INSERT INTO promo_receipts_daily (day, promo_receipts)
            WITH ${PromoProductsSql.CTE}, lines AS MATERIALIZED (
                SELECT s.id, COALESCE(it ->> 'barcode', '') AS barcode, COALESCE(it ->> 'name', '') AS name
                FROM pos_sales s
                CROSS JOIN LATERAL jsonb_array_elements(s.items) it
                WHERE s.printed_at >= :since AND s.printed_at < :until AND ${PromoProductsSql.notRefund("s")}
            ), products AS (
                SELECT p.barcode, p.name FROM (SELECT DISTINCT barcode, name FROM lines) p
                WHERE ${PromoProductsSql.isPromo("p.barcode", "p.name")}
            )
            SELECT CAST(:day AS date), COUNT(DISTINCT l.id)
            FROM lines l
            JOIN products pp ON pp.barcode = l.barcode AND pp.name = l.name
        """.trimIndent()
    }
}

/** One day per run, one connection at a time: other scheduled jobs share the thread and the tills share the pool. */
@Component
class PharmacistSalesDailyJob(private val daily: PharmacistSalesDaily, private val clock: Clock = Clock.systemUTC()) {
    private val log = LoggerFactory.getLogger(javaClass)
    private val failed = ConcurrentHashMap<LocalDate, Instant>()

    @Scheduled(
        fixedDelayString = "\${app.analytics.pharmacist-sales-delay-ms:5000}",
        initialDelayString = "\${app.analytics.pharmacist-sales-initial-delay-ms:60000}",
    )
    fun run() {
        try {
            val now = clock.instant()
            failed.values.removeIf { Duration.between(it, now) >= RETRY_AFTER }
            val key = daily.promoKey()
            val day = daily.nextDay(key, failed.keys.toSet()) ?: return
            try {
                daily.compute(day, key)
            } catch (ex: Exception) {
                // A day that does not fit the limit must not be tried every five seconds.
                failed[day] = now
                log.warn("Pharmacist sales of {} were not computed, next try in an hour: {}", day, ex.message)
            }
        } catch (ex: Exception) {
            log.warn("Pharmacist sales by day: {}", ex.message)
        }
    }

    private companion object {
        val RETRY_AFTER: Duration = Duration.ofHours(1)
    }
}
