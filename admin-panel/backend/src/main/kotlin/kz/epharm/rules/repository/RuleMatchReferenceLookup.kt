package kz.epharm.rules.repository

import jakarta.persistence.EntityManager
import jakarta.persistence.FlushModeType
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Repository
import org.springframework.transaction.annotation.Transactional
import kz.epharm.shared.cache.inReadWriteTransaction

interface RuleMatchReferenceLookup {
    fun findActiveMatchReferences(): List<RuleMatchReference>
}

/**
 * Scalar rows become immutable values directly, without per-rule projection proxies.
 *
 * Every till scan matches the cart against all active rules. Parsing ~3k JSON triggers on each scan was the
 * heaviest application query on the production database (04.12.2026: 2.8M calls, 4.5 ms each). Read-only
 * callers now share one snapshot that is rebuilt as soon as the rules change: a cheap version query
 * (row count and the latest `updated_at`, kept current by RuleEntity's @PreUpdate) runs on every call, and a
 * snapshot never lives longer than [MAX_AGE_NANOS] so a raw SQL edit that leaves `updated_at` alone shows
 * up within a minute. A read/write transaction may see its own uncommitted rules: it reads the table
 * directly and never fills or reads the shared snapshot.
 */
@Repository
class RuleMatchReferenceLookupImpl(
    private val jdbc: JdbcTemplate,
    private val entityManager: EntityManager,
) : RuleMatchReferenceLookup {
    private class Snapshot(val version: String, val builtAt: Long, val rows: List<RuleMatchReference>)

    @Volatile
    private var snapshot: Snapshot? = null

    @Transactional(readOnly = true)
    override fun findActiveMatchReferences(): List<RuleMatchReference> {
        // Preserve the prior JPA query's visibility of pending writes in a read/write transaction.
        if (entityManager.isJoinedToTransaction && entityManager.flushMode == FlushModeType.AUTO) entityManager.flush()
        if (inReadWriteTransaction()) return load()
        val version = jdbc.queryForObject(VERSION_SQL, String::class.java).orEmpty()
        val now = System.nanoTime()
        snapshot?.takeIf { it.version == version && now - it.builtAt < MAX_AGE_NANOS }?.let { return it.rows }
        return load().also { snapshot = Snapshot(version, now, it) }
    }

    private fun load(): List<RuleMatchReference> = jdbc.query("""
            SELECT r.id, r.trigger->>'kind' AS kind,
                   CASE WHEN jsonb_typeof(r.trigger->'value') = 'string' THEN r.trigger->>'value' END AS value,
                   CASE WHEN r.trigger->>'kind' = 'product_any' AND jsonb_typeof(r.trigger->'value') = 'array'
                        THEN CAST(r.trigger->'value' AS text) END AS "productAnyJson",
                   r.recommend, r.promo_id AS "promoId",
                   COALESCE(r.trigger->'conditions', '[]'::jsonb) <> '[]'::jsonb AS "hasConditions"
              FROM rules r WHERE r.status = 'active' ORDER BY r.updated_at DESC
        """.trimIndent()) { row, _ ->
        RuleMatchReference(
            row.getString("id"), row.getString("kind"), row.getString("value"),
            row.getString("productAnyJson"), row.getString("recommend"), row.getString("promoId"),
            row.getBoolean("hasConditions"),
        )
    }

    private companion object {
        const val VERSION_SQL = "SELECT count(*) || ':' || COALESCE(max(updated_at)::text, '') FROM rules"
        const val MAX_AGE_NANOS = 60_000_000_000L
    }
}
