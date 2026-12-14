package kz.epharm.snsales

import java.time.Clock
import java.time.LocalDate
import java.time.ZoneId
import kz.epharm.finance.premium.StandardNSourceException
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.beans.factory.annotation.Value
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component

/**
 * Keeps the whole Standard-N sales of the last [keepDays] days (INK-527, owner 14.12.2026: «раз в день подтягивать…
 * за последние три месяца»). Each tick does at most one day, so the central database (Eldar: a heavy query can lay it
 * down) gets one read of about 20 s every [app.standardn-sales.tick-ms]:
 * 1) a day not yet final, oldest first: yesterday is read in the morning and once more the day after (late receipts);
 * 2) otherwise one missing day of the history, newest first, until [keepDays] are held.
 * Today is never read (it is not over). The dictionaries of products and pharmacies are refreshed with the first day
 * read after midnight. The central database is closed at night: such a tick is skipped and the next one tries again.
 */
@Component
class SnSalesJob(
    private val feed: StandardNSalesFeed,
    private val store: SnSalesStore,
    @Value("\${app.standardn-sales.enabled:false}") private val enabled: Boolean,
    @Value("\${app.standardn-sales.keep-days:92}") private val keepDays: Int,
) {
    private val log = LoggerFactory.getLogger(javaClass)

    @set:Autowired(required = false)
    var clock: Clock = Clock.system(ALMATY)

    @Volatile
    private var dictionariesOn: LocalDate? = null

    @Scheduled(
        initialDelayString = "\${app.standardn-sales.initial-delay-ms:420000}",
        fixedDelayString = "\${app.standardn-sales.tick-ms:300000}",
    )
    fun tick() {
        if (!enabled) return
        try {
            step()
        } catch (e: StandardNSourceException) {
            log.info("Standard-N sales: Standard-N not available ({}), next tick tries again", e.message)
        } catch (e: Exception) {
            log.error("Standard-N sales failed", e)
        }
    }

    /** Reads one day if any is due; returns it, or null when everything is held. */
    fun step(): LocalDate? {
        val today = LocalDate.now(clock)
        val first = today.minusDays(keepDays.toLong())
        store.purgeBefore(first)
        val day = SnSalesPlan.next(today, first, store.days()) ?: return null
        if (dictionariesOn != today) {
            store.syncProfiles(feed.profiles())
            store.syncProducts(feed.products())
            dictionariesOn = today
        }
        read(day, final = day.isBefore(today.minusDays(1)))
        return day
    }

    fun read(day: LocalDate, final: Boolean) {
        val started = System.nanoTime()
        val lines = feed.lines(day)
        val sellers = SnDayPack.sellers(feed.sellers(day))
        val products = store.productIds(lines.mapNotNull { it.wareUuid }.toSet())
        val suppliers = store.supplierIds(lines.map { it.supplier }.toSet())
        val rows = SnDayPack.profiles(
            lines,
            sellers,
            productId = { products[it] ?: SnDayPack.NO_PRODUCT },
            supplierId = { suppliers.getValue(it) },
        )
        store.storeDay(day, rows, sellers, final, clock.instant())
        log.info(
            "Standard-N sales {}: {} pharmacies, {} groups, {} receipts, final {}, {} ms",
            day, rows.size, lines.size, sellers.sumOf { it.receipts }, final, (System.nanoTime() - started) / 1_000_000,
        )
    }

    companion object {
        val ALMATY: ZoneId = ZoneId.of("Asia/Almaty")
    }
}

/** Which day the job reads next; pure, so the order is tested without a database. */
object SnSalesPlan {
    fun next(today: LocalDate, first: LocalDate, held: Map<LocalDate, Boolean>): LocalDate? {
        val yesterday = today.minusDays(1)
        if (yesterday.isBefore(first)) return null
        // A day is final once it is read after the next day was over: a day read as «yesterday» is read once more.
        held.filter { (day, final) -> !final && !day.isBefore(first) && day.isBefore(yesterday) }
            .keys.minOrNull()
            ?.let { return it }
        if (yesterday !in held) return yesterday
        var day = yesterday.minusDays(1)
        while (!day.isBefore(first)) {
            if (day !in held) return day
            day = day.minusDays(1)
        }
        return null
    }
}
