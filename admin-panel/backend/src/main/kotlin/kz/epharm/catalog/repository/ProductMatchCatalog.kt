package kz.epharm.catalog.repository

import kz.epharm.catalog.entity.ProductEntity
import kz.epharm.shared.cache.flushPending
import kz.epharm.shared.cache.tableVersion
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Component

/**
 * The products table for matching a till's cart (04.12.2026). A scan resolved its cart with up to four product
 * queries (by barcode, iPartID, id, all by name): together 2.6M + 1.5M + 0.26M calls in ten days, the second
 * largest database load after the rules. The table is small (about two thousand rows), so read-only callers now
 * share one copy, ordered by name like `findAllByOrderByNameAsc`, rebuilt as soon as a product changes (row count
 * and the latest `updated_at`, kept current by ProductEntity's lifecycle hooks) and at least once a minute.
 *
 * The entities of the copy are shared between requests and must be treated as read-only; nothing on the matching
 * path writes to them (the repository already loads them with the read-only hint). A transaction that has already
 * written reads the table through the repository, as before, so its own uncommitted products are seen and never shared.
 */
@Component
class ProductMatchCatalog(
    private val products: ProductRepository,
    private val jdbc: JdbcTemplate,
    private val entityManager: jakarta.persistence.EntityManager,
) {
    private class Snapshot(val version: String, val builtAt: Long, val byName: List<ProductEntity>)

    @Volatile
    private var snapshot: Snapshot? = null

    /** Same rows as [ProductRepository.findAllByBarcodeIn]: an exact main or extra barcode. */
    fun byBarcodes(codes: Collection<String>): List<ProductEntity> {
        if (codes.isEmpty()) return emptyList()
        val all = current() ?: return products.findAllByBarcodeIn(codes)
        val wanted = codes.toSet()
        return all.filter { p -> p.barcode in wanted || p.barcodes.any { it in wanted } }
    }

    fun byIds(ids: Collection<String>): List<ProductEntity> {
        if (ids.isEmpty()) return emptyList()
        val all = current() ?: return products.findMatchProductsByIds(ids)
        val wanted = ids.toSet()
        return all.filter { it.id in wanted }
    }

    /** Ordered by name, as [ProductRepository.findMatchProductsByMnns]. */
    fun byMnns(mnns: Collection<String>): List<ProductEntity> {
        if (mnns.isEmpty()) return emptyList()
        val all = current() ?: return products.findMatchProductsByMnns(mnns)
        val wanted = mnns.toSet()
        return all.filter { it.mnn in wanted }
    }

    fun byIpartIds(ids: Collection<String>): List<ProductEntity> {
        if (ids.isEmpty()) return emptyList()
        val all = current() ?: return products.findAllByIpartIdIn(ids)
        val wanted = ids.toSet()
        return all.filter { it.ipartId in wanted }
    }

    fun allByName(): List<ProductEntity> = current() ?: products.findAllByOrderByNameAsc()

    /** Null: read the table directly (this transaction has already written and may hold uncommitted products). */
    private fun current(): List<ProductEntity>? {
        entityManager.flushPending()
        val (version, clean) = jdbc.tableVersion("products")
        if (!clean) return null
        val now = System.nanoTime()
        snapshot?.takeIf { it.version == version && now - it.builtAt < MAX_AGE_NANOS }?.let { return it.byName }
        return products.findAllByOrderByNameAsc().also { snapshot = Snapshot(version, now, it) }
    }

    private companion object {
        const val MAX_AGE_NANOS = 60_000_000_000L
    }
}
