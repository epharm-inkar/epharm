package kz.epharm.receipts.central

import java.time.Clock
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZonedDateTime
import java.util.concurrent.ConcurrentHashMap
import kz.epharm.finance.premium.StandardNSourceException
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.beans.factory.annotation.Value
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component

/**
 * Every morning moves the receipts the tills lost on the previous [days] days from the central Standard-N database
 * (replaces the hand-run import of 02-08.12.2026). Off unless `STANDARDN_CENTRAL_IMPORT_ENABLED=true`. The central
 * database is closed at night, so the job tries from [start] until [deadline] (Asia/Almaty) on every tick until a day is
 * done. The import is idempotent: a restart that repeats a day inserts nothing twice.
 */
@Component
class LostReceiptJob(
    private val importer: LostReceiptImporter,
    @Value("\${app.standardn-central-import.enabled:false}") private val enabled: Boolean,
    @Value("\${app.standardn-central-import.start:07:00}") start: String,
    @Value("\${app.standardn-central-import.deadline:12:00}") deadline: String,
    @Value("\${app.standardn-central-import.days:2}") private val days: Int,
    @Value("\${app.standardn-central-import.force-profiles:}") forceProfiles: String,
    @Value("\${app.standardn-central-import.all-tills:false}") private val allTills: Boolean,
) {
    private val log = LoggerFactory.getLogger(javaClass)
    private val start: LocalTime = LocalTime.parse(start.trim())
    private val deadline: LocalTime = LocalTime.parse(deadline.trim())
    private val forced: Set<Long> = parseProfiles(forceProfiles)
    private val done: MutableSet<LocalDate> = ConcurrentHashMap.newKeySet()

    @set:Autowired(required = false)
    var clock: Clock = Clock.system(LostReceiptImporter.ALMATY)

    @Scheduled(
        initialDelayString = "\${app.standardn-central-import.initial-delay-ms:120000}",
        fixedDelayString = "\${app.standardn-central-import.tick-ms:900000}",
    )
    fun tick() {
        if (!enabled) return
        val now = ZonedDateTime.now(clock).withZoneSameInstant(LostReceiptImporter.ALMATY)
        if (now.toLocalTime() < start || now.toLocalTime() >= deadline) return
        val today = now.toLocalDate()
        done.removeIf { it < today.minusDays(days.toLong() + 7) }
        for (back in days downTo 1) {
            val day = today.minusDays(back.toLong())
            if (day in done) continue
            try {
                val r = importer.import(day, forced, allTills = allTills)
                done += day
                log.info(
                    "Central receipts {}: read {}, arrived {}, till without ePharm {}, inserted {}, with seller {}, tenge {}, skipped {}",
                    r.day, r.read, r.arrived, r.tillWithoutEpharm, r.inserted, r.withSeller, r.tenge, r.skipped,
                )
            } catch (e: StandardNSourceException) {
                log.info("Central receipts {}: Standard-N not available ({}), next tick tries again", day, e.message)
                return
            } catch (e: Exception) {
                log.error("Central receipts {} failed", day, e)
                return
            }
        }
    }

    companion object {
        fun parseProfiles(raw: String): Set<Long> = raw.split(',').mapNotNull { it.trim().toLongOrNull() }.toSet()
    }
}
