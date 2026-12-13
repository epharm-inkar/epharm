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
    private val tills: StandardNTillsSource,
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
        val tillsFrom = readTills(today)
        // After the first read the rows start where a whole 30-day window exists; later ticks redo yesterday and today.
        val sellersFrom = if (readFrom == since) since.plusDays(StandardNCoverageService.WINDOW_DAYS - 1) else readFrom
        val recomputeFrom = if (tillsFrom != null && tillsFrom.isBefore(sellersFrom)) tillsFrom else sellersFrom
        coverage.recompute(recomputeFrom, today, today)
        log.info("Standard-N coverage: read {}..{}, recomputed {}..{}", readFrom, today, recomputeFrom, today)
    }

    /**
     * Reads which till and user sold each receipt: the last [TILLS_HISTORY_DAYS] days on the first run, then yesterday and
     * today.
     * A failed till read leaves pharmacies and sellers counted; it returns null and the next tick tries again.
     */
    private fun readTills(today: LocalDate): LocalDate? {
        // The per-seller match (13.12.2026) is filled from the same read: the first run after it re-reads the history too.
        val history = coverage.firstStoredTillDay() == null || coverage.firstStoredSellerReceiptDay() == null
        val from = if (history) today.minusDays(TILLS_HISTORY_DAYS) else today.minusDays(RECENT_DAYS)
        return try {
            var piece = from
            while (!piece.isAfter(today)) {
                val end = minOf(piece.plusDays(TILLS_PIECE_DAYS - 1), today)
                coverage.storeTills(piece, end, tills.tillDocs(piece, end))
                piece = end.plusDays(1)
            }
            from
        } catch (e: StandardNSourceException) {
            log.info("Standard-N tills: not read ({}), next tick tries again", e.message)
            null
        }
    }

    private companion object {
        /** Yesterday and today change during the day (late receipts, the night shift); older days are final. */
        const val RECENT_DAYS = 1L
        const val PIECE_DAYS = 7L
        /** About 40 000 receipts a day: two days per read keep each answer small. */
        const val TILLS_PIECE_DAYS = 2L
        const val TILLS_HISTORY_DAYS = 30L
    }
}
