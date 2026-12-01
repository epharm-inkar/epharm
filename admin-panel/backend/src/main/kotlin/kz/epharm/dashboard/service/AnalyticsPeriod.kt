package kz.epharm.dashboard.service

import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.temporal.ChronoUnit

/**
 * The period of the Analytics page: whole days of Almaty time, both ends included (01.12.2026, owner: «я для всего
 * хотел бы выбирать промежуток»). Every block of the page (totals, charts, tops, journal) reads the same period, so
 * one figure never differs between two places on the page.
 */
data class AnalyticsPeriod(val from: LocalDate, val to: LocalDate) {
    val since: Instant get() = from.atStartOfDay(ALMATY).toInstant()
    val until: Instant get() = to.plusDays(1).atStartOfDay(ALMATY).toInstant()
    val days: Long get() = ChronoUnit.DAYS.between(from, to) + 1

    /** Every day of the period in order, also the days without a single tip, so a chart has no gaps. */
    fun dates(): List<LocalDate> = (0 until days).map { from.plusDays(it) }

    companion object {
        val ALMATY: ZoneId = ZoneId.of("Asia/Almaty")

        /** Longest period the page asks for: a year, the age of the system. */
        const val MAX_DAYS = 366L

        /**
         * Missing ends fall back to the last [defaultDays] days up to today; reversed ends are swapped; the period
         * never starts in the future and never runs longer than [MAX_DAYS] (the start moves up to fit).
         */
        fun of(from: LocalDate?, to: LocalDate?, defaultDays: Long, clock: Clock = Clock.systemUTC()): AnalyticsPeriod {
            val today = LocalDate.now(clock.withZone(ALMATY))
            var end = minOf(to ?: today, today)
            var start = minOf(from ?: end.minusDays(defaultDays.coerceIn(1, MAX_DAYS) - 1), today)
            if (start.isAfter(end)) start = end.also { end = start }
            if (ChronoUnit.DAYS.between(start, end) + 1 > MAX_DAYS) start = end.minusDays(MAX_DAYS - 1)
            return AnalyticsPeriod(start, end)
        }
    }
}
