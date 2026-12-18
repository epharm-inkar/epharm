package kz.epharm.dashboard.service

import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.util.concurrent.ConcurrentHashMap
import kz.epharm.dashboard.dto.PromoDayDto
import kz.epharm.dashboard.dto.PromoSalesDto
import kz.epharm.mobile.earn.BonusNameKey
import kz.epharm.shared.cache.inReadWriteTransaction
import org.slf4j.LoggerFactory
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Transactional

/**
 * 01.12.2026: sales of the promo products by receipts, for the Analytics page. Grigoriy: «какую долю бонусных товаров,
 * сколько бонусных товаров продали, на какую сумму общую» — every sale counts, not only the tips.
 *
 * Promo products = the ACTIVE promos of the admin (the bonus list of the month), matched to receipt lines by barcode
 * or by the exact product name ([BonusNameKey]: part of the stock is sold under an internal Standard-N barcode);
 * the bonus per pack comes from the promo's first tier.
 *
 * 17.12.2026: one scan of every receipt line of a period took 15 s on average, as long as the page's statement limit, so
 * the first open after a restart timed out (4 times on 17.12). Now each day is scanned on its own (well under a second)
 * and kept: today for 5 minutes, yesterday for an hour, the late-receipt weeks for a day, older days until the promo
 * list changes. A period adds its days up; pharmacies and pharmacists of a period stay exact as a union of the days'
 * id sets. [PromoSalesWarmup] fills the recent days after a start, so the page does not wait for them.
 */
@Component
class PromoSalesQuery(
    private val jdbc: NamedParameterJdbcTemplate,
    private val clock: Clock = Clock.systemUTC(),
) {
    internal data class Day(
        val receipts: Long,
        val revenue: Long,
        val promoReceipts: Long,
        val packs: Double,
        val amount: Double,
        val bonus: Double,
        val pharmacies: Set<String>,
        val pharmacists: Set<String>,
        val tipReceipts: Long,
    )

    private class Kept(val day: Day, val promoKey: String, val at: Instant)

    private val days = ConcurrentHashMap<LocalDate, Kept>()

    fun between(period: AnalyticsPeriod): PromoSalesDto {
        // Inside the read-only transaction of the summary: an abandoned summary must not keep a connection either.
        jdbc.jdbcTemplate.execute(StatementLimit.PAGE)
        return assemble(period, daysOf(period, shared = !inReadWriteTransaction()))
    }

    /** The recent days for the warm-up job, under the job's longer limit; the page then finds them ready. */
    @Transactional(readOnly = true)
    fun warm(lastDays: Long) {
        jdbc.jdbcTemplate.execute(StatementLimit.JOB)
        val today = LocalDate.now(clock.withZone(AnalyticsPeriod.ALMATY))
        daysOf(AnalyticsPeriod(today.minusDays(lastDays - 1), today), shared = true, chunkDays = 1)
    }

    /**
     * Every day of [period]: kept ones that are still fresh, the rest scanned a week per statement (each well under the
     * limit) and kept when [shared]. A read/write transaction may see uncommitted receipts: it neither uses nor fills
     * the kept days.
     */
    private fun daysOf(period: AnalyticsPeriod, shared: Boolean, chunkDays: Int = CHUNK_DAYS): Map<LocalDate, Day> {
        val key = promoKey()
        val now = clock.instant()
        val today = LocalDate.now(clock.withZone(AnalyticsPeriod.ALMATY))
        val result = HashMap<LocalDate, Day>()
        val missing = ArrayList<LocalDate>()
        for (date in period.dates()) {
            val kept = if (shared) days[date] else null
            if (kept != null && kept.promoKey == key && isFresh(date, today, kept.at, now)) result[date] = kept.day
            else missing += date
        }
        for (chunk in missing.asReversed().chunked(chunkDays).map { it.asReversed() }) {
            val loaded = scan(AnalyticsPeriod(chunk.first(), chunk.last()))
            for (date in chunk) {
                val day = loaded[date] ?: EMPTY
                result[date] = day
                if (shared) days[date] = Kept(day, key, now)
            }
        }
        return result
    }

    /** Receipts reach the server late: today and yesterday change all day, the last weeks once a day. */
    private fun isFresh(day: LocalDate, today: LocalDate, at: Instant, now: Instant): Boolean {
        val age = Duration.between(at, now)
        return when {
            day >= today -> age < Duration.ofMinutes(5)
            day == today.minusDays(1) -> age < Duration.ofHours(1)
            day >= today.minusDays(LATE_DAYS) -> age < Duration.ofHours(24)
            else -> true
        }
    }

    /** Another promo list, or another code of a promo, or another bonus: other promo sums for every day. */
    private fun promoKey(): String = jdbc.jdbcTemplate.queryForObject(
        "WITH ${PromoProductsSql.CTE} SELECT COALESCE(md5(string_agg(bc || '=' || promo_id || '=' || bonus, '|' ORDER BY bc)), '') FROM promo",
        String::class.java,
    ) ?: ""

    /** The days of [range] with at least one receipt (a day of the range without one is [EMPTY]). */
    private fun scan(range: AnalyticsPeriod): Map<LocalDate, Day> {
        val params = MapSqlParameterSource()
            .addValue("since", Timestamp.from(range.since))
            .addValue("until", Timestamp.from(range.until))
        val tips = jdbc.query(TIP_RECEIPTS, params) { rs, _ ->
            LocalDate.parse(rs.getString("day")) to rs.getLong("receipts")
        }.toMap()
        val sales = jdbc.query(SQL, params) { rs, _ -> LocalDate.parse(rs.getString("day")) to row(rs) }.toMap()
        return (sales.keys + tips.keys).associateWith { date ->
            (sales[date] ?: EMPTY).copy(tipReceipts = tips[date] ?: 0)
        }
    }

    private fun assemble(period: AnalyticsPeriod, byDay: Map<LocalDate, Day>): PromoSalesDto {
        val all = period.dates().map { byDay[it] ?: EMPTY }
        val activePromos = jdbc.queryForObject(
            "SELECT COUNT(*) FROM promos WHERE status = 'active'",
            MapSqlParameterSource(),
            Long::class.java,
        ) ?: 0L
        return PromoSalesDto(
            activePromos = activePromos.toInt(),
            receipts = all.sumOf { it.receipts },
            revenue = all.sumOf { it.revenue },
            promoReceipts = all.sumOf { it.promoReceipts },
            packs = all.sumOf { it.packs },
            amount = Math.round(all.sumOf { it.amount }),
            bonus = Math.round(all.sumOf { it.bonus }),
            pharmacies = all.flatMapTo(HashSet()) { it.pharmacies }.size,
            pharmacists = all.flatMapTo(HashSet()) { it.pharmacists }.size,
            tipReceipts = all.sumOf { it.tipReceipts },
            daily = period.dates().map { date ->
                val d = byDay[date] ?: EMPTY
                PromoDayDto(
                    date = date.toString(),
                    receipts = d.receipts,
                    revenue = d.revenue,
                    promoReceipts = d.promoReceipts,
                    packs = d.packs,
                    amount = Math.round(d.amount),
                    bonus = Math.round(d.bonus),
                    tipReceipts = d.tipReceipts,
                )
            },
        )
    }

    private fun row(rs: ResultSet) = Day(
        receipts = rs.getLong("receipts"),
        revenue = rs.getLong("revenue"),
        promoReceipts = rs.getLong("promo_receipts"),
        packs = rs.getDouble("packs"),
        amount = rs.getDouble("amount"),
        bonus = rs.getDouble("bonus"),
        pharmacies = ids(rs, "pharmacies"),
        pharmacists = ids(rs, "pharmacists"),
        tipReceipts = 0,
    )

    private fun ids(rs: ResultSet, column: String): Set<String> =
        (rs.getArray(column)?.array as? Array<*>)?.mapNotNullTo(HashSet()) { it?.toString() } ?: emptySet()

    internal companion object {
        const val LATE_DAYS = 35L
        const val CHUNK_DAYS = 7
        val EMPTY = Day(0, 0, 0, 0.0, 0.0, 0.0, emptySet(), emptySet(), 0)

        // Receipts with at least one product offered by a tip (03.12.2026, Sasha: under the share of promo receipts,
        // «чтобы можно было корреляцию видеть»), by the day of the receipt, as the rest of this block.
        const val TIP_RECEIPTS = """
            SELECT TO_CHAR((sold_at AT TIME ZONE 'Asia/Almaty')::date, 'YYYY-MM-DD') AS day,
                   COUNT(DISTINCT sale_id) AS receipts
            FROM recommendation_shows
            WHERE sold_at >= :since AND sold_at < :until AND sale_id IS NOT NULL
            GROUP BY 1
        """
        val SQL = """
            WITH ${PromoProductsSql.CTE}, s AS (
                SELECT id, pharmacy_id, pharmacist_id, total_amount, items,
                       TO_CHAR((printed_at AT TIME ZONE 'Asia/Almaty')::date, 'YYYY-MM-DD') AS d
                FROM pos_sales
                WHERE printed_at >= :since AND printed_at < :until
            ), all_days AS (
                SELECT d, COUNT(*) AS receipts, COALESCE(SUM(total_amount), 0) AS revenue FROM s GROUP BY d
            ), promo_days AS (
                SELECT s.d,
                       COUNT(DISTINCT s.id) AS promo_receipts,
                       COALESCE(SUM((it ->> 'qty')::numeric), 0) AS packs,
                       COALESCE(SUM((it ->> 'total')::numeric), 0) AS amount,
                       COALESCE(SUM((it ->> 'qty')::numeric * promo.bonus), 0) AS bonus,
                       ARRAY_AGG(DISTINCT s.pharmacy_id::text) FILTER (WHERE s.pharmacy_id IS NOT NULL) AS pharmacies,
                       ARRAY_AGG(DISTINCT s.pharmacist_id::text) FILTER (WHERE NULLIF(s.pharmacist_id, '') IS NOT NULL)
                           AS pharmacists
                FROM s
                CROSS JOIN LATERAL jsonb_array_elements(s.items) it
                LEFT JOIN promo by_code ON by_code.bc = it ->> 'barcode'
                LEFT JOIN promo by_name ON by_name.bc = 'name:' || ${BonusNameKey.sql("it ->> 'name'")}
                CROSS JOIN LATERAL (SELECT COALESCE(by_code.bonus, by_name.bonus) AS bonus) promo
                WHERE promo.bonus IS NOT NULL
                GROUP BY s.d
            )
            SELECT a.d AS day, a.receipts, a.revenue,
                   COALESCE(p.promo_receipts, 0) AS promo_receipts, COALESCE(p.packs, 0) AS packs,
                   COALESCE(p.amount, 0) AS amount, COALESCE(p.bonus, 0) AS bonus,
                   COALESCE(p.pharmacies, ARRAY[]::text[]) AS pharmacies,
                   COALESCE(p.pharmacists, ARRAY[]::text[]) AS pharmacists
            FROM all_days a
            LEFT JOIN promo_days p ON p.d = a.d
        """.trimIndent()
    }
}

/**
 * Fills the recent days of [PromoSalesQuery] after a start and keeps them fresh, so the first Analytics open after a
 * release does not wait for (or time out on) the scan. Runs on the shared scheduler thread, one statement at a time.
 */
@Component
class PromoSalesWarmup(private val query: PromoSalesQuery) {
    private val log = LoggerFactory.getLogger(javaClass)

    @Scheduled(
        fixedDelayString = "\${app.analytics.promo-warmup-delay-ms:240000}",
        initialDelayString = "\${app.analytics.promo-warmup-initial-delay-ms:30000}",
    )
    fun run() {
        try {
            query.warm(WARM_DAYS)
        } catch (ex: Exception) {
            log.warn("Promo sales warm-up: {}", ex.message)
        }
    }

    private companion object {
        // The page opens on the last 30 days; the late-receipt weeks around them come along.
        const val WARM_DAYS = 35L
    }
}
