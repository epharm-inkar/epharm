package kz.epharm.mobile.usage

import java.time.Clock
import java.time.temporal.ChronoUnit
import java.sql.Timestamp
import kz.epharm.dashboard.service.AnalyticsPeriod
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Transactional

/** One batch from an open cabinet tab. Every field comes from the browser, so [CabinetEvents.record] trusts none. */
data class CabinetEventsRequest(
    val visit: String = "",
    val source: String = "",
    val device: String = "",
    val events: List<CabinetEventDto> = emptyList(),
)

data class CabinetEventDto(val name: String = "", val target: String = "")

/** Writes what a pharmacist opened in the cabinet (INK-681). A bad batch is dropped quietly: it is only a counter. */
@Component
class CabinetEvents(
    private val jdbc: NamedParameterJdbcTemplate,
    @Value("\${app.analytics.cabinet-keep-days:180}") private val keepDays: Long,
    private val clock: Clock = Clock.systemUTC(),
) {
    private val log = LoggerFactory.getLogger(javaClass)

    /** Returns the number of rows written. */
    @Transactional
    fun record(pharmacistId: String, batch: CabinetEventsRequest): Int {
        if (batch.source !in SOURCES || batch.device !in DEVICES || !VISIT.matches(batch.visit)) return 0
        val events = batch.events.filter { it.name in NAMES }.take(MAX_BATCH)
        if (events.isEmpty()) return 0
        val today = clock.instant().atZone(AnalyticsPeriod.ALMATY).toLocalDate().atStartOfDay(AnalyticsPeriod.ALMATY)
        val written = jdbc.queryForObject(
            "SELECT COUNT(*) FROM cabinet_events WHERE pharmacist_id = :id AND occurred_at >= :today",
            MapSqlParameterSource("id", pharmacistId).addValue("today", Timestamp.from(today.toInstant())),
            Int::class.java,
        ) ?: 0
        val allowed = events.take((MAX_PER_DAY - written).coerceAtLeast(0))
        if (allowed.isEmpty()) return 0
        val now = Timestamp.from(clock.instant())
        return jdbc.batchUpdate(
            INSERT_SQL,
            allowed.map { event ->
                MapSqlParameterSource("id", pharmacistId)
                    .addValue("visit", batch.visit)
                    .addValue("name", event.name)
                    .addValue("target", clean(event.target))
                    .addValue("source", batch.source)
                    .addValue("device", batch.device)
                    .addValue("now", now)
            }.toTypedArray(),
        ).sum()
    }

    @Scheduled(cron = "\${app.analytics.cabinet-cleanup-cron:0 40 3 * * *}", zone = "Asia/Almaty")
    fun removeOld() {
        try {
            val before = clock.instant().minus(keepDays, ChronoUnit.DAYS)
            val removed = jdbc.update(
                "DELETE FROM cabinet_events WHERE occurred_at < :before",
                MapSqlParameterSource("before", Timestamp.from(before)),
            )
            if (removed > 0) log.info("Cabinet events: {} old rows removed", removed)
        } catch (error: RuntimeException) {
            log.warn("Cabinet events cleanup failed, next night retries: {}", error.message)
        }
    }

    companion object {
        const val MAX_BATCH = 30

        /** A busy day is about a hundred screens; more is a loop in a broken page or a script. */
        const val MAX_PER_DAY = 1_000
        private const val MAX_TARGET = 120
        private val NAMES = setOf("open", "section", "course", "lesson", "product", "error")
        private val SOURCES = setOf("till", "app", "browser")
        private val DEVICES = setOf("phone", "desktop")
        private val VISIT = Regex("[a-z0-9]{1,16}")
        private val CONTROL = Regex("\\p{Cntrl}+")
        private val LONG_NUMBER = Regex("\\d{10,}")

        /** Control characters break the insert (NUL) or the page; an IIN or a phone in an error text is not kept. */
        private fun clean(target: String) =
            target.replace(CONTROL, " ").replace(LONG_NUMBER, "#").trim().take(MAX_TARGET)

        private const val INSERT_SQL = """
            INSERT INTO cabinet_events (pharmacist_id, visit, name, target, source, device, occurred_at)
            SELECT p.id, :visit, :name, :target, :source, :device, :now FROM pharmacists p WHERE p.id = :id
        """
    }
}
