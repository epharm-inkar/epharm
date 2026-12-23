package kz.epharm.reporting.training

import java.sql.ResultSet
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.util.UUID
import kz.epharm.auth.domain.AdminRole
import kz.epharm.auth.security.AdminPrincipal
import kz.epharm.dashboard.service.AnalyticsPeriod.Companion.ALMATY
import kz.epharm.pharmacies.ChainNames
import kz.epharm.shared.error.AppException
import kz.epharm.shared.error.ErrorCode
import org.springframework.beans.factory.annotation.Value
import org.springframework.http.HttpStatus
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Isolation
import org.springframework.transaction.annotation.Transactional

/** Reads the people of [PeopleReport]; who the admin may see is the rule of the training exports ([TrainingLearningExportReader.scope]). */
@Service
class PeopleReportReader(
    private val jdbc: NamedParameterJdbcTemplate,
    private val learning: TrainingLearningExportReader,
    @Value("\${app.public-base-url:https://epharm.inkar.kz}") private val publicBaseUrl: String,
    private val clock: Clock = Clock.systemUTC(),
) {
    private class Found(val person: ReportPerson, val real: Boolean)

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    fun read(actor: AdminPrincipal, request: PeopleReportRequest, programId: UUID?, from: LocalDate?, to: LocalDate?): PeopleReportDto {
        if (from != null && to != null && from.isAfter(to)) throw AppException(ErrorCode.VALIDATION_FAILED, "Начало периода позже конца")
        return when (request.kind) {
            PeopleReportKind.COURSE -> course(actor, request, programId ?: throw AppException(ErrorCode.VALIDATION_FAILED, "Выберите курс"), from, to)
            PeopleReportKind.USAGE -> usage(actor, request, from, to)
        }
    }

    private fun course(actor: AdminPrincipal, request: PeopleReportRequest, programId: UUID, from: LocalDate?, to: LocalDate?): PeopleReportDto {
        val scoped = learning.scope(actor, TrainingLearningFilter(null, null, programId))
        val title = jdbc.query("SELECT name FROM training_programs WHERE id=:program", mapOf("program" to programId)) { rs, _ -> rs.getString(1) }
            .firstOrNull() ?: throw AppException(ErrorCode.NOT_FOUND, "Курс не найден", HttpStatus.NOT_FOUND)
        val found = jdbc.query(COURSE_SQL.format(scoped.where), scoped.parameters) { rs, _ ->
            val startedAt = rs.instant("started_at")
            val completedAt = if (rs.getString("status") == "completed") rs.instant("completed_at") ?: rs.instant("updated_at") else null
            val group = when {
                completedAt != null -> PeopleReport.PASSED.takeIf { PeopleReport.inPeriod(completedAt, from, to) }
                startedAt != null || rs.getInt("progress_pct") > 0 -> PeopleReport.STARTED.takeIf { PeopleReport.inPeriod(startedAt, from, to) }
                else -> PeopleReport.NOT_STARTED
            }
            found(rs, group, mapOf(
                "progress" to rs.getInt("progress_pct") / 100.0,
                "lessons" to rs.getInt("lessons_done"),
                "lessonsTotal" to rs.getInt("lessons_total"),
                "started" to startedAt,
                "last" to rs.instant("last_lesson_at"),
                "completed" to completedAt,
                "score" to (rs.getObject("score") as? Number)?.toInt(),
                "due" to rs.instant("due_at"),
                "certificate" to rs.getString("certificate_number"),
                "certificateLink" to TrainingProgressExport.certificateLink(publicBaseUrl, rs.getObject("qr_token")).ifEmpty { null },
            ))
        }
        val real = found.filter { it.real }.map { it.person }
        return PeopleReport.build(request, title, real, found.size - real.size, { ids ->
            days(real.filter { it.id in ids && it.group == PeopleReport.PASSED }.map { day(it.values["completed"] as Instant) to it.id }, from, to)
        }, from, to, clock.instant())
    }

    private fun usage(actor: AdminPrincipal, request: PeopleReportRequest, from: LocalDate?, to: LocalDate?): PeopleReportDto {
        // A trainer sees the people of own events only: the whole network is not theirs to count.
        if (actor.role == AdminRole.TRAINER) throw AppException(ErrorCode.FORBIDDEN, "Отчёт недоступен этой роли", HttpStatus.FORBIDDEN)
        val scoped = learning.scope(actor, TrainingLearningFilter(null, null, null))
        val period = scoped.parameters + mapOf("from" to (from ?: FIRST_DAY).toString(), "to" to (to ?: LAST_DAY).toString())
        val visits = HashMap<String, MutableMap<LocalDate, Instant>>()
        jdbc.query(VISITS_SQL, period) { rs ->
            visits.getOrPut(rs.getString("pharmacist_id")) { HashMap() }[LocalDate.parse(rs.getString("day"))] = rs.getTimestamp("last_at").toInstant()
        }
        val found = jdbc.query(USAGE_SQL.format(scoped.where), period) { rs, _ ->
            val mine = visits[rs.getString("id")].orEmpty()
            found(rs, if (mine.isEmpty()) PeopleReport.ABSENT else PeopleReport.VISITED, mapOf(
                "visitDays" to mine.size,
                "lastVisit" to mine.values.maxOrNull(),
                "coursesStarted" to rs.getInt("courses_started"),
                "coursesPassed" to rs.getInt("courses_passed"),
                "saleDays" to rs.getInt("sale_days"),
            ))
        }
        val real = found.filter { it.real }.map { it.person }
        val report = PeopleReport.build(request, "Кто пользуется ePharm", real, found.size - real.size, { ids ->
            days(visits.filterKeys { it in ids }.flatMap { (id, days) -> days.keys.map { it to id } }, from, to)
        }, from, to, clock.instant())
        val shown = real.filter(request::covers)
        fun having(key: String) = shown.count { (it.values[key] as Int) > 0 }
        return report.copy(counts = report.counts + mapOf(
            "learned" to shown.count { it.values["coursesStarted"] as Int > 0 || it.values["coursesPassed"] as Int > 0 },
            "sold" to having("saleDays"),
        ))
    }

    private fun found(rs: ResultSet, group: String?, values: Map<String, Any?>): Found {
        val pharmacy = rs.getString("pharmacy_name").orEmpty()
        val name = rs.getString("name").trim()
        return Found(
            ReportPerson(rs.getString("id"), name, rs.getString("city").orEmpty().trim().ifEmpty { "Город не указан" },
                rs.getString("pharmacy_id").orEmpty(), pharmacy,
                ChainNames.fromPharmacyName(pharmacy) ?: rs.getString("chain_name").orEmpty().ifBlank { "Не указано" }, group, values,
                (rs.getObject("division") as? Number)?.toInt(), rs.getString("director").orEmpty().trim(), rs.getString("manager").orEmpty().trim()),
            real = pharmacy.isNotEmpty() && !rs.getBoolean("course_reviewer") && !PeopleReport.isTestName(name),
        )
    }

    /** Different people by day, with the empty days between the first and the last one, so the chart has no gaps. */
    private fun days(events: List<Pair<LocalDate, String>>, from: LocalDate?, to: LocalDate?): List<ReportDayDto> {
        if (events.isEmpty()) return emptyList()
        val byDay = events.groupBy({ it.first }, { it.second }).mapValues { (_, ids) -> ids.toSet().size }
        val today = LocalDate.now(clock.withZone(ALMATY))
        val first = maxOf(from ?: byDay.keys.min(), byDay.keys.min())
        val last = maxOf(minOf(to ?: today, today), byDay.keys.max())
        return generateSequence(first) { it.plusDays(1) }.takeWhile { !it.isAfter(last) }.map { ReportDayDto(it.toString(), byDay[it] ?: 0) }.toList()
    }

    private fun day(at: Instant): LocalDate = at.atZone(ALMATY).toLocalDate()
    private fun ResultSet.instant(name: String): Instant? = getTimestamp(name)?.toInstant()

    private companion object {
        val FIRST_DAY: LocalDate = LocalDate.of(2026, 1, 1)
        val LAST_DAY: LocalDate = LocalDate.of(2999, 1, 1)
        const val PERSON = """ph.id,ph.name,ph.course_reviewer,ph.pharmacy_id,pharmacy.name AS pharmacy_name,pharmacy.chain_name,
            COALESCE(NULLIF(trim(pharmacy.city),''),ph.city) AS city,
            dv.division,dv.director,mas.manager"""
        const val HEADS = """LEFT JOIN pharmacy_divisions dv ON dv.standardn_profile_id=pharmacy.standardn_profile_id
              LEFT JOIN pharmacy_managers mas ON mas.standardn_profile_id=pharmacy.standardn_profile_id"""

        /** One row per person: a repeat or an older version of the course does not count a person twice, the best one wins. */
        const val COURSE_SQL = """
            SELECT DISTINCT ON (ph.id) $PERSON,a.status,a.progress_pct,a.score,a.due_at,a.started_at,a.completed_at,a.updated_at,
                   lesson.done AS lessons_done,lesson.last_at AS last_lesson_at,cert.certificate_number,cert.qr_token,
                   (SELECT count(*) FROM course_lessons l WHERE l.course_id=v.online_course_id) AS lessons_total
              FROM training_assignments a JOIN pharmacists ph ON ph.id=a.pharmacist_id
              JOIN training_program_versions v ON v.id=a.program_version_id JOIN training_programs p ON p.id=v.program_id
              LEFT JOIN pharmacies pharmacy ON pharmacy.id=ph.pharmacy_id $HEADS
              LEFT JOIN LATERAL (SELECT count(DISTINCT lp.lesson_id) FILTER (WHERE lp.completed_at IS NOT NULL) AS done,max(lp.updated_at) AS last_at
                  FROM training_lesson_progress lp WHERE lp.assignment_id=a.id) lesson ON true
              LEFT JOIN LATERAL (SELECT c.certificate_number,c.qr_token FROM training_certificates c
                  WHERE c.assignment_id=a.id AND c.pharmacist_id=a.pharmacist_id AND c.status<>'revoked'
                  ORDER BY c.issued_at DESC NULLS LAST,c.id DESC LIMIT 1) cert ON true
             WHERE a.status<>'cancelled' %s
             ORDER BY ph.id,(a.status='completed') DESC,(a.started_at IS NOT NULL) DESC,a.created_at DESC,a.id"""

        /** Sign-ins, opened pages (since 22.12.2026), lessons and finished courses: each one means the person was in the cabinet that day. */
        const val VISITS_SQL = """
            SELECT e.pharmacist_id,(e.at AT TIME ZONE 'Asia/Almaty')::date::text AS day,max(e.at) AS last_at FROM (
                SELECT pharmacist_id,created_at AS at FROM mobile_refresh_tokens
                UNION ALL SELECT pharmacist_id,occurred_at FROM cabinet_events
                UNION ALL SELECT a.pharmacist_id,moment.at FROM training_lesson_progress lp JOIN training_assignments a ON a.id=lp.assignment_id
                    CROSS JOIN LATERAL (VALUES (lp.started_at),(lp.completed_at),(lp.updated_at)) moment(at)
                UNION ALL SELECT a.pharmacist_id,moment.at FROM training_assignments a
                    CROSS JOIN LATERAL (VALUES (a.started_at),(CASE WHEN a.status='completed' THEN a.completed_at END)) moment(at)
                    WHERE a.status<>'cancelled'
            ) e
            WHERE e.at>=CAST(:from AS date)::timestamp AT TIME ZONE 'Asia/Almaty' AND e.at<(CAST(:to AS date)+1)::timestamp AT TIME ZONE 'Asia/Almaty'
            GROUP BY 1,2"""
        const val USAGE_SQL = """
            SELECT $PERSON,COALESCE(course.started,0) AS courses_started,COALESCE(course.passed,0) AS courses_passed,COALESCE(sale.days,0) AS sale_days
              FROM pharmacists ph LEFT JOIN pharmacies pharmacy ON pharmacy.id=ph.pharmacy_id $HEADS
              LEFT JOIN (SELECT a.pharmacist_id,
                    count(DISTINCT v.program_id) FILTER (WHERE (a.started_at AT TIME ZONE 'Asia/Almaty')::date BETWEEN CAST(:from AS date) AND CAST(:to AS date)) AS started,
                    count(DISTINCT v.program_id) FILTER (WHERE a.status='completed'
                        AND (a.completed_at AT TIME ZONE 'Asia/Almaty')::date BETWEEN CAST(:from AS date) AND CAST(:to AS date)) AS passed
                  FROM training_assignments a JOIN training_program_versions v ON v.id=a.program_version_id
                 WHERE a.status<>'cancelled' GROUP BY 1) course ON course.pharmacist_id=ph.id
              LEFT JOIN (SELECT pharmacist_id,count(DISTINCT day) AS days FROM pharmacist_sales_daily
                 WHERE receipts>0 AND day BETWEEN CAST(:from AS date) AND CAST(:to AS date) GROUP BY 1) sale ON sale.pharmacist_id=ph.id
             WHERE ph.status<>'blocked' %s"""
    }
}
