package kz.epharm.shared.cache

import org.springframework.transaction.support.TransactionSynchronizationManager
import java.time.Duration
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CompletionException

/**
 * A small result cache for heavy read-only reports (04.12.2026): one value per key for [ttl], and one load at a time per
 * key, so a page opened by several people (or refreshed while it loads) runs the query once instead of piling up
 * identical 15-second scans of pos_sales. A failed load is not cached. Entries past [ttl] are dropped on the next write;
 * at most [maxEntries] keys are kept.
 */
class TtlCache<K : Any, V : Any>(
    private val ttl: Duration,
    private val maxEntries: Int = 64,
    private val nanoTime: () -> Long = System::nanoTime,
) {
    private class Entry<V>(val future: CompletableFuture<V>, val createdAt: Long)

    private val entries = ConcurrentHashMap<K, Entry<V>>()

    fun get(key: K, load: () -> V): V {
        val now = nanoTime()
        val mine = CompletableFuture<V>()
        val entry = entries.compute(key) { _, current ->
            val fresh = current != null && now - current.createdAt < ttl.toNanos() &&
                !current.future.isCompletedExceptionally
            if (fresh) current else Entry(mine, now)
        }!!
        if (entry.future === mine) {
            prune(now)
            try {
                mine.complete(load())
            } catch (e: Throwable) {
                entries.remove(key, entry)
                mine.completeExceptionally(e)
                throw e
            }
        }
        return try {
            entry.future.join()
        } catch (e: CompletionException) {
            throw e.cause ?: e
        }
    }

    fun clear() = entries.clear()

    private fun prune(now: Long) {
        entries.entries.removeIf { now - it.value.createdAt >= ttl.toNanos() && it.value.future.isDone }
        if (entries.size > maxEntries) {
            entries.entries.sortedBy { it.value.createdAt }.take(entries.size - maxEntries)
                .forEach { entries.remove(it.key, it.value) }
        }
    }
}

/**
 * A read/write transaction may hold uncommitted rows: it must read the tables itself and never fill a shared cache
 * (it may roll back). Read-only transactions and calls outside a transaction may use one.
 */
fun inReadWriteTransaction(): Boolean =
    TransactionSynchronizationManager.isActualTransactionActive() &&
        !TransactionSynchronizationManager.isCurrentTransactionReadOnly()

/**
 * Version of a small table (row count and the latest `updated_at`) and whether the current transaction has written
 * nothing yet (04.12.2026). A transaction without a write sees exactly the committed data, so it may use and fill a
 * shared snapshot even when it is read/write: the till's recommendation request matches the cart before it writes its
 * events. Once the transaction has written (it may hold uncommitted rows of this table), callers must read the table.
 */
fun org.springframework.jdbc.core.JdbcTemplate.tableVersion(table: String): Pair<String, Boolean> =
    queryForObject(
        "SELECT count(*) || ':' || COALESCE(max(updated_at)::text, ''), pg_current_xact_id_if_assigned() IS NULL FROM $table",
    ) { rs, _ -> rs.getString(1).orEmpty() to rs.getBoolean(2) }!!

/** Pending JPA changes of a read/write transaction are written first, as an automatic flush before a query would. */
fun jakarta.persistence.EntityManager.flushPending() {
    if (isJoinedToTransaction && flushMode == jakarta.persistence.FlushModeType.AUTO) flush()
}
