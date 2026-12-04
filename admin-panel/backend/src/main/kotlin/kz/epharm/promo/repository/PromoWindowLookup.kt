package kz.epharm.promo.repository

import kz.epharm.promo.entity.PromoStatus
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Component
import kz.epharm.shared.cache.flushPending
import kz.epharm.shared.cache.tableVersion
import java.time.LocalDate

/** What decides whether a campaign's rules may show on a till today: status, dates and the pilot channel. */
data class PromoWindow(
    val id: String,
    val status: String,
    val pilotOnly: Boolean,
    val dateStart: LocalDate?,
    val dateEnd: LocalDate?,
) {
    /** Date bounds are inclusive and taken in the pharmacies' zone by the caller. */
    fun runsOn(today: LocalDate, pilotTill: Boolean): Boolean =
        status == PromoStatus.active.name &&
            (!pilotOnly || pilotTill) &&
            (dateStart == null || !today.isBefore(dateStart)) &&
            (dateEnd == null || !today.isAfter(dateEnd))
}

/**
 * Campaign windows for rule matching (04.12.2026). Every till scan used to load the full PromoEntity of each
 * campaign behind the active rules (2.4M queries in ten days). The windows of all campaigns (a few hundred
 * rows) are now shared by read-only callers and rebuilt as soon as a campaign changes: the version query
 * (row count and the latest `updated_at`, kept current by PromoEntity's @PreUpdate) runs on every call, and a
 * snapshot lives at most a minute so a raw SQL edit shows up too. A transaction that has already written reads the table directly.
 */
@Component
class PromoWindowLookup(
    private val jdbc: JdbcTemplate,
    private val entityManager: jakarta.persistence.EntityManager,
) {
    private class Snapshot(val version: String, val builtAt: Long, val byId: Map<String, PromoWindow>)

    @Volatile
    private var snapshot: Snapshot? = null

    /** Windows of the given campaigns; unknown ids are simply absent. */
    fun windows(ids: Collection<String>): Map<String, PromoWindow> {
        if (ids.isEmpty()) return emptyMap()
        val all = cached()
        return ids.mapNotNull { all[it] }.associateBy(PromoWindow::id)
    }

    private fun cached(): Map<String, PromoWindow> {
        entityManager.flushPending()
        val (version, clean) = jdbc.tableVersion("promos")
        if (!clean) return load()
        val now = System.nanoTime()
        snapshot?.takeIf { it.version == version && now - it.builtAt < MAX_AGE_NANOS }?.let { return it.byId }
        return load().also { snapshot = Snapshot(version, now, it) }
    }

    private fun load(): Map<String, PromoWindow> =
        jdbc.query("SELECT id, status, pilot_only, date_start, date_end FROM promos") { row, _ ->
            PromoWindow(
                row.getString("id"), row.getString("status"), row.getBoolean("pilot_only"),
                row.getObject("date_start", LocalDate::class.java), row.getObject("date_end", LocalDate::class.java),
            )
        }.associateBy(PromoWindow::id)

    private companion object {
        const val MAX_AGE_NANOS = 60_000_000_000L
    }
}
