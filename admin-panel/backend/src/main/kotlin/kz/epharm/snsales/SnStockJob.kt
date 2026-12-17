package kz.epharm.snsales

import java.sql.Timestamp
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.LocalTime
import kz.epharm.finance.premium.StandardNSourceException
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.beans.factory.annotation.Value
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component
import org.springframework.stereotype.Repository
import org.springframework.transaction.annotation.Transactional

/** The stock of one profile, packed like a day of sales: parallel arrays sorted by product. */
data class SnProfileStock(val profileId: Long, val productIds: IntArray, val qtyMilli: LongArray)

/**
 * Keeps the current stock of every pharmacy (INK-542: «он вообще есть в аптеках или нет»). A tick every
 * [app.standardn-stock.tick-ms] reads the whole WAREBASE_G once the snapshot is older than [maxAgeHours], and only in the
 * day hours: the central database is closed at night and one read takes about 40 s, so it is read three or four times a day.
 */
@Component
class SnStockJob(
    private val feed: StandardNSalesFeed,
    private val sales: SnSalesStore,
    private val store: SnStockStore,
    @Value("\${app.standardn-stock.enabled:false}") private val enabled: Boolean,
    @Value("\${app.standardn-stock.max-age-hours:6}") private val maxAgeHours: Long,
    @Value("\${app.standardn-stock.from-hour:7}") private val fromHour: Int,
    @Value("\${app.standardn-stock.to-hour:21}") private val toHour: Int,
) {
    private val log = LoggerFactory.getLogger(javaClass)

    @set:Autowired(required = false)
    var clock: Clock = Clock.system(SnSalesJob.ALMATY)

    @Scheduled(
        initialDelayString = "\${app.standardn-stock.initial-delay-ms:900000}",
        fixedDelayString = "\${app.standardn-stock.tick-ms:1800000}",
    )
    fun tick() {
        if (!enabled) return
        try {
            if (due()) read()
        } catch (e: StandardNSourceException) {
            log.info("Standard-N stock: Standard-N not available ({}), next tick tries again", e.message)
        } catch (e: Exception) {
            log.error("Standard-N stock failed", e)
        }
    }

    fun due(): Boolean {
        val hour = LocalTime.now(clock).hour
        if (hour < fromHour || hour >= toHour) return false
        val last = store.readAt() ?: return true
        return Duration.between(last, clock.instant()) >= Duration.ofHours(maxAgeHours)
    }

    fun read(): Int {
        val started = System.nanoTime()
        val snapshot = feed.stock()
        val products = sales.productIds(snapshot.wares.toSet())
        val rows = pack(snapshot) { products[it] }
        store.replace(rows, clock.instant())
        log.info(
            "Standard-N stock: {} profiles, {} products, {} pairs, {} ms",
            rows.size, products.size, snapshot.size, (System.nanoTime() - started) / 1_000_000,
        )
        return rows.size
    }

    companion object {
        /** Groups by profile and product (a product may come under two WARES ids of one name), sorted by product. */
        fun pack(snapshot: SnStockSnapshot, productId: (String) -> Int?): List<SnProfileStock> {
            val ids = IntArray(snapshot.wares.size) { productId(snapshot.wares[it]) ?: -1 }
            val byProfile = HashMap<Long, java.util.TreeMap<Int, Long>>()
            for (i in 0 until snapshot.size) {
                val id = ids[snapshot.ware[i]]
                if (id < 0) continue
                val products = byProfile.getOrPut(snapshot.profiles[i]) { java.util.TreeMap() }
                products.merge(id, snapshot.qtyMilli[i], Long::plus)
            }
            return byProfile.map { (profile, products) ->
                SnProfileStock(profile, products.keys.toIntArray(), products.values.toLongArray())
            }.sortedBy { it.profileId }
        }
    }
}

@Repository
class SnStockStore(private val jdbc: NamedParameterJdbcTemplate) {

    /** When the snapshot held was read, null before the first read. */
    fun readAt(): Instant? =
        jdbc.query("SELECT max(read_at) t FROM sn_stock", MapSqlParameterSource()) { rs, _ ->
            rs.getTimestamp("t")?.toInstant()
        }.firstOrNull()

    /** Replaces the whole snapshot in one transaction: a reader sees the old one or the new one, never half. */
    @Transactional
    fun replace(rows: List<SnProfileStock>, readAt: Instant) {
        if (rows.isEmpty()) return
        jdbc.update("DELETE FROM sn_stock", MapSqlParameterSource())
        rows.chunked(BATCH).forEach { chunk ->
            jdbc.batchUpdate(
                """
                INSERT INTO sn_stock (profile_id, product_ids, qty_milli, read_at)
                VALUES (:profile, CAST(:products AS integer[]), CAST(:qty AS bigint[]), :readAt)
                """,
                chunk.map {
                    MapSqlParameterSource()
                        .addValue("profile", it.profileId)
                        .addValue("products", it.productIds.joinToString(",", "{", "}"))
                        .addValue("qty", it.qtyMilli.joinToString(",", "{", "}"))
                        .addValue("readAt", Timestamp.from(readAt))
                }.toTypedArray(),
            )
        }
    }

    private companion object {
        const val BATCH = 100
    }
}
