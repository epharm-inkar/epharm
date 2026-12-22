package kz.epharm.dashboard.service

import java.sql.Timestamp
import java.time.Clock
import java.time.LocalDate
import kz.epharm.dashboard.dto.CabinetUsageDayDto
import kz.epharm.dashboard.dto.CabinetUsageDto
import kz.epharm.dashboard.dto.CabinetUsageErrorDto
import kz.epharm.dashboard.dto.CabinetUsageShareDto
import org.springframework.beans.factory.annotation.Value
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Transactional

/** Reads cabinet_events for «Аналитика»: who came, from where, which sections they open, what broke (INK-681). */
@Component
class CabinetUsageQuery(
    private val jdbc: NamedParameterJdbcTemplate,
    @Value("\${app.analytics.window-days:90}") private val windowDays: Long,
    private val clock: Clock = Clock.systemUTC(),
) {
    @Transactional(readOnly = true)
    fun between(from: LocalDate?, to: LocalDate?): CabinetUsageDto {
        val period = AnalyticsPeriod.of(from, to, windowDays, clock)
        val params = MapSqlParameterSource()
            .addValue("since", Timestamp.from(period.since))
            .addValue("until", Timestamp.from(period.until))
        val counted = jdbc.query(DAILY_SQL, params) { rs, _ ->
            CabinetUsageDayDto(rs.getString("day"), rs.getInt("people"), rs.getInt("visits"))
        }.associateBy { it.date }
        // The counter started on 22.12.2026: the days before it are unknown, not empty.
        val firstCounted = jdbc.queryForObject(FIRST_DAY_SQL, params, String::class.java)?.let(LocalDate::parse)
        val daily = period.dates()
            .filter { firstCounted != null && !it.isBefore(firstCounted) }
            .map { counted[it.toString()] ?: CabinetUsageDayDto(it.toString(), 0, 0) }
        val totals = jdbc.queryForMap(TOTALS_SQL, params)
        return CabinetUsageDto(
            people = (totals["people"] as Number).toInt(),
            visits = (totals["visits"] as Number).toInt(),
            activePharmacists = (totals["active"] as Number).toInt(),
            daily = daily,
            sections = shares("target", "AND name = 'section' AND target <> ''", params),
            sources = shares("source", "", params),
            devices = shares("device", "", params),
            errors = jdbc.query(ERRORS_SQL, params) { rs, _ ->
                CabinetUsageErrorDto(
                    text = rs.getString("target"),
                    count = rs.getInt("times"),
                    people = rs.getInt("people"),
                    lastAt = rs.getTimestamp("last_at").toInstant().toString(),
                )
            },
        )
    }

    /** [column] and [filter] are constants of this class, never input. */
    private fun shares(column: String, filter: String, params: MapSqlParameterSource): List<CabinetUsageShareDto> =
        jdbc.query(
            """
            SELECT $column AS key, COUNT(DISTINCT pharmacist_id) AS people
            FROM cabinet_events
            WHERE occurred_at >= :since AND occurred_at < :until $filter
            GROUP BY $column ORDER BY people DESC, key LIMIT 12
            """,
            params,
        ) { rs, _ -> CabinetUsageShareDto(rs.getString("key"), rs.getInt("people")) }

    private companion object {
        const val DAILY_SQL = """
            SELECT (occurred_at AT TIME ZONE 'Asia/Almaty')::date::text AS day,
                   COUNT(DISTINCT pharmacist_id) AS people, COUNT(DISTINCT (pharmacist_id, visit)) AS visits
            FROM cabinet_events
            WHERE occurred_at >= :since AND occurred_at < :until
            GROUP BY 1 ORDER BY 1
        """
        const val FIRST_DAY_SQL = "SELECT (MIN(occurred_at) AT TIME ZONE 'Asia/Almaty')::date::text FROM cabinet_events"
        const val TOTALS_SQL = """
            SELECT COUNT(DISTINCT pharmacist_id) AS people, COUNT(DISTINCT (pharmacist_id, visit)) AS visits,
                   (SELECT COUNT(*) FROM pharmacists WHERE status = 'active') AS active
            FROM cabinet_events
            WHERE occurred_at >= :since AND occurred_at < :until
        """
        const val ERRORS_SQL = """
            SELECT target, COUNT(*) AS times, COUNT(DISTINCT pharmacist_id) AS people, MAX(occurred_at) AS last_at
            FROM cabinet_events
            WHERE occurred_at >= :since AND occurred_at < :until AND name = 'error'
            GROUP BY target ORDER BY times DESC, last_at DESC LIMIT 10
        """
    }
}
