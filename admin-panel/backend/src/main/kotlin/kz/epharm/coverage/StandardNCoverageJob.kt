package kz.epharm.coverage

import java.time.Clock
import java.time.LocalDate
import kz.epharm.finance.premium.StandardNSourceException
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.beans.factory.annotation.Value
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component

/**
 * Once an hour reads who sold in Standard-N yesterday and today and recomputes the coverage of the last days. The first
 * run fills the history from [since] in weekly pieces. The central database is closed at night: such a tick is skipped
 * and the next one tries again. On together with the pharmacist directory, which uses the same read-only access.
 */
@Component
class StandardNCoverageJob(
    private val source: StandardNSalesSource,
    private val coverage: StandardNCoverageService,
    @Value("\${app.standardn-coverage.enabled:false}") private val enabled: Boolean,
    @Value("\${app.standardn-coverage.since:2026-10-21}") since: String,
) {
    private val log = LoggerFactory.getLogger(javaClass)
    private val since: LocalDate = LocalDate.parse(since.trim())

    @set:Autowired(required = false)
    var clock: Clock = Clock.system(StandardNCoverageService.ALMATY)

    @Scheduled(
        initialDelayString = "\${app.standardn-coverage.initial-delay-ms:300000}",
        fixedDelayString = "\${app.standardn-coverage.tick-ms:3600000}",
    )
    fun tick() {
        if (!enabled) return
        try {
            refresh()
        } catch (e: StandardNSourceException) {
            log.info("Standard-N coverage: Standard-N not available ({}), next tick tries again", e.message)
        } catch (e: Exception) {
            log.error("Standard-N coverage failed", e)
        }
    }

    /** Reads what is missing or still changing, then recomputes the rows those days touch. */
    fun refresh() {
        val today = LocalDate.now(clock)
        val first = coverage.firstStoredDay()
        val readFrom = if (first == null || first.isAfter(since)) since else today.minusDays(RECENT_DAYS)
        var piece = readFrom
        while (!piece.isAfter(today)) {
            val end = minOf(piece.plusDays(PIECE_DAYS - 1), today)
            coverage.storeSellers(piece, end, source.sellers(piece, end))
            piece = end.plusDays(1)
        }
        // After the first read the rows start where a whole 30-day window exists; later ticks redo yesterday and today.
        val recomputeFrom = if (readFrom == since) since.plusDays(StandardNCoverageService.WINDOW_DAYS - 1) else readFrom
        coverage.recompute(recomputeFrom, today, today)
        log.info("Standard-N coverage: read {}..{}, recomputed {}..{}", readFrom, today, recomputeFrom, today)
    }

    private companion object {
        /** Yesterday and today change during the day (late receipts, the night shift); older days are final. */
        const val RECENT_DAYS = 1L
        const val PIECE_DAYS = 7L
    }
}
