package kz.epharm.coverage

import java.time.Clock
import java.time.LocalDate
import kz.epharm.dashboard.service.AnalyticsPeriod
import org.springframework.beans.factory.annotation.Value
import org.springframework.format.annotation.DateTimeFormat
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

/** Real coverage by day for the dashboard period: pharmacies and sellers measured against Standard-N. */
@RestController
@RequestMapping("/api/admin/dashboard")
class StandardNCoverageController(
    private val coverage: StandardNCoverageService,
    @Value("\${app.analytics.window-days:90}") private val windowDays: Long,
) {
    var clock: Clock = Clock.systemUTC()

    /** `from`/`to`: Almaty days, both included; days without Standard-N data are absent. */
    @GetMapping("/standardn-coverage")
    fun between(
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
    ): List<StandardNCoverageDayDto> {
        val period = AnalyticsPeriod.of(from, to, windowDays, clock)
        return coverage.between(period.from, period.to)
    }

    /**
     * Tills of one Almaty day (default: the last finished day): how many sold in Standard-N, how many ePharm covered,
     * and the list of tills it got no receipts from (owner 11.12.2026: покрытие по кассам, чтобы было честным).
     */
    @GetMapping("/standardn-tills")
    fun tills(
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) day: LocalDate?,
    ): StandardNTillsDto = coverage.tills(day, LocalDate.now(clock.withZone(StandardNCoverageService.ALMATY)))
}
