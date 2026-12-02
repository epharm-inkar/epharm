package kz.epharm.dashboard.service

import java.sql.Date
import java.sql.Timestamp
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import kz.epharm.dashboard.dto.TillPresenceDayDto
import kz.epharm.dashboard.dto.TillPresenceDto
import kz.epharm.posm.service.DevicePresenceService
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Transactional

/**
 * 02.12.2026, owner: «сколько касс выходили в онлайн… я хочу видеть покрытие». A day counts a till that contacted the
 * server at least once; a freshly issued key is not a contact (its last_seen_at equals registered_at).
 */
@Component
class TillPresenceQuery(
    private val jdbc: NamedParameterJdbcTemplate,
    private val devicePresence: DevicePresenceService,
    @Value("\${app.analytics.window-days:90}") private val windowDays: Long,
    private val clock: Clock = Clock.systemUTC(),
) {

    /**
     * Writes down the tills seen since the start of the current Almaty day; safe to repeat. Returns the new rows.
     * The default must not read [clock]: Kotlin computes defaults on the Spring proxy, where fields are null.
     */
    @Transactional
    fun recordToday(now: Instant? = null): Int {
        val today = (now ?: clock.instant()).atZone(AnalyticsPeriod.ALMATY).toLocalDate()
        return jdbc.update(
            RECORD_SQL,
            MapSqlParameterSource()
                .addValue("day", Date.valueOf(today))
                .addValue("since", Timestamp.from(today.atStartOfDay(AnalyticsPeriod.ALMATY).toInstant())),
        )
    }

    @Transactional(readOnly = true)
    fun between(from: LocalDate?, to: LocalDate?): TillPresenceDto {
        val period = AnalyticsPeriod.of(from, to, windowDays, clock)
        val daily = jdbc.query(
            DAILY_SQL,
            MapSqlParameterSource()
                .addValue("from", Date.valueOf(period.from))
                .addValue("to", Date.valueOf(period.to)),
        ) { rs, _ ->
            TillPresenceDayDto(
                date = rs.getString("day"),
                tills = rs.getInt("tills"),
                pharmacies = rs.getInt("pharmacies"),
                activePharmacies = rs.getInt("active_pharmacies"),
                exact = rs.getBoolean("exact"),
            )
        }
        val online = devicePresence.connected(clock.instant())
        val active = jdbc.queryForObject(
            "SELECT COUNT(*) FROM pharmacies WHERE active",
            MapSqlParameterSource(),
            Long::class.java,
        ) ?: 0L
        return TillPresenceDto(
            onlineNow = online.size,
            pharmaciesNow = online.mapNotNull { it.pharmacyId }.distinct().size,
            activePharmacies = active.toInt(),
            daily = daily,
        )
    }

    private companion object {
        /** A key issued a moment ago carries last_seen_at = registered_at without any contact from a till. */
        const val RECORD_SQL = """
            INSERT INTO till_presence_daily (day, till_id, pharmacy_id)
            SELECT :day, d.id, d.pharmacy_id
            FROM fulfillment_devices d
            JOIN pharmacies p ON p.id = d.pharmacy_id AND p.active
            WHERE d.active AND d.last_seen_at >= :since
              AND d.last_seen_at > d.registered_at + interval '5 seconds'
            ON CONFLICT (day, till_id) DO NOTHING
        """

        const val DAILY_SQL = """
            WITH counted AS (
                SELECT day, COUNT(*) AS tills, COUNT(DISTINCT pharmacy_id) AS pharmacies
                FROM till_presence_daily
                WHERE day BETWEEN :from AND :to
                GROUP BY day
            ), days AS (
                SELECT day, tills, pharmacies, true AS exact FROM counted
                UNION ALL
                SELECT h.day, h.tills, h.pharmacies, false
                FROM till_presence_history h
                WHERE h.day BETWEEN :from AND :to AND NOT EXISTS (SELECT 1 FROM counted c WHERE c.day = h.day)
            )
            SELECT days.day::text AS day, days.tills, days.pharmacies, days.exact,
                   (SELECT COUNT(*) FROM pharmacies p
                    WHERE p.active
                      AND p.created_at < (CAST(days.day + 1 AS timestamp) AT TIME ZONE 'Asia/Almaty')
                   ) AS active_pharmacies
            FROM days
            ORDER BY days.day
        """
    }
}

/** Keeps today's rows fresh; the last run before midnight closes the day. */
@Component
class TillPresenceJob(private val tills: TillPresenceQuery) {
    private val log = LoggerFactory.getLogger(javaClass)

    @Scheduled(
        fixedDelayString = "\${app.analytics.till-presence-delay-ms:300000}",
        initialDelayString = "\${app.analytics.till-presence-initial-delay-ms:30000}",
    )
    fun record() {
        try {
            val added = tills.recordToday()
            if (added > 0) log.info("Till presence: {} tills added to today", added)
        } catch (ex: Exception) {
            log.warn("Till presence was not recorded, the next run repeats it: {}", ex.message)
        }
    }
}
