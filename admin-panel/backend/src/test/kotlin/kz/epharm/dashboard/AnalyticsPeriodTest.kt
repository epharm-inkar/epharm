package kz.epharm.dashboard

import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import kz.epharm.dashboard.service.AnalyticsPeriod
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class AnalyticsPeriodTest {
    // 30.11.2026 20:30 UTC is already 01.12 in Almaty.
    private val clock = Clock.fixed(Instant.parse("2026-11-30T20:30:00Z"), ZoneOffset.UTC)
    private fun d(s: String) = LocalDate.parse(s)

    @Test
    fun `without ends the last default days up to today in Almaty`() {
        val p = AnalyticsPeriod.of(null, null, 30, clock)
        assertEquals(d("2026-11-02"), p.from)
        assertEquals(d("2026-12-01"), p.to)
        assertEquals(30L, p.days)
        assertEquals(Instant.parse("2026-11-01T19:00:00Z"), p.since)
        assertEquals(Instant.parse("2026-12-01T19:00:00Z"), p.until)
    }

    @Test
    fun `reversed ends are swapped and a future end stops at today`() {
        assertEquals(AnalyticsPeriod(d("2026-11-20"), d("2026-11-25")), AnalyticsPeriod.of(d("2026-11-25"), d("2026-11-20"), 30, clock))
        assertEquals(AnalyticsPeriod(d("2026-11-28"), d("2026-12-01")), AnalyticsPeriod.of(d("2026-11-28"), d("2027-01-10"), 30, clock))
        assertEquals(AnalyticsPeriod(d("2026-12-01"), d("2026-12-01")), AnalyticsPeriod.of(d("2027-01-10"), null, 30, clock))
    }

    @Test
    fun `a period longer than a year keeps its end and moves its start`() {
        val p = AnalyticsPeriod.of(d("2020-01-01"), d("2026-11-30"), 30, clock)
        assertEquals(d("2026-11-30"), p.to)
        assertEquals(AnalyticsPeriod.MAX_DAYS, p.days)
        assertEquals(366, p.dates().size)
    }
}
