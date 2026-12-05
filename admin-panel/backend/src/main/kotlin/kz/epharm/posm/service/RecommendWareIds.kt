package kz.epharm.posm.service

import kz.epharm.catalog.entity.ProductEntity
import org.slf4j.LoggerFactory
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Component
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.concurrent.ConcurrentHashMap

/**
 * Standard-N product ids (WARE_ID) of a catalogue product, from the active «Каталог АСС» snapshot (owner, 05.12.2026).
 * The till sums its own stock lots by these ids and shows only the offers that are in stock in this pharmacy.
 * A product without a match gets an empty list; the till then falls back to the manufacturer barcode.
 */
@Component
class RecommendWareIds(
    private val jdbc: JdbcTemplate,
    private val clock: Clock = Clock.systemUTC(),
) {
    private data class Entry(val wareIds: List<String>, val at: Instant)

    private val log = LoggerFactory.getLogger(RecommendWareIds::class.java)
    private val cache = ConcurrentHashMap<String, Entry>()

    fun forProducts(products: Collection<ProductEntity>): Map<String, List<String>> {
        val now = clock.instant()
        val result = HashMap<String, List<String>>()
        val missing = products.distinctBy { it.id }.filter { product ->
            val hit = cache[product.id]?.takeIf { Duration.between(it.at, now) < TTL }
            if (hit != null) result[product.id] = hit.wareIds
            hit == null
        }
        if (missing.isEmpty()) return result
        val barcodes = missing.associate { it.id to it.scanBarcodes() }
        val byBarcode = try {
            load(barcodes.values.flatten().distinct())
        } catch (error: Exception) {
            // The offer still goes to the till: without ids it is checked by barcode there.
            log.warn("WARE_ID lookup failed: {}", error.message)
            return result + missing.associate { it.id to emptyList() }
        }
        for (product in missing) {
            val ids = barcodes[product.id].orEmpty().flatMap { byBarcode[it].orEmpty() }.distinct().sorted().take(MAX_IDS)
            cache[product.id] = Entry(ids, now)
            result[product.id] = ids
        }
        if (cache.size > MAX_CACHE) cache.entries.removeIf { Duration.between(it.value.at, now) >= TTL }
        return result
    }

    private fun load(barcodes: List<String>): Map<String, List<String>> {
        if (barcodes.isEmpty()) return emptyMap()
        val rows = jdbc.query(
            """
            SELECT b.barcode, b.ware_id
              FROM acc_catalog_barcodes b
              JOIN acc_catalog_state s ON s.active_snapshot_id = b.snapshot_id AND s.singleton = 1
             WHERE b.barcode = ANY (string_to_array(?, ','))
            """.trimIndent(),
            { rs, _ -> rs.getString("barcode") to rs.getString("ware_id").trim().uppercase() },
            // Normalized barcodes are digits only, so a comma-joined list is unambiguous.
            barcodes.filter { code -> code.isNotEmpty() && code.all(Char::isLetterOrDigit) }.joinToString(","),
        )
        return rows.groupBy({ it.first }, { it.second })
    }

    companion object {
        private val TTL: Duration = Duration.ofMinutes(10)
        private const val MAX_IDS = 8
        private const val MAX_CACHE = 20_000
    }
}
