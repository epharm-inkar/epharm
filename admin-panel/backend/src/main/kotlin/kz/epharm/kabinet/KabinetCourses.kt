package kz.epharm.kabinet

import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import kz.epharm.dashboard.service.AnalyticsPeriod.Companion.ALMATY
import kz.epharm.helper.HelperPlace
import kz.epharm.helper.HelperScope
import kz.epharm.reporting.training.PeopleReport
import kz.epharm.shared.error.AppException
import kz.epharm.shared.error.ErrorCode
import org.springframework.http.HttpStatus
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Component

/** One person and one course, the best of their assignments. */
data class KabinetLearner(
    val personId: String,
    val programId: String,
    val program: String,
    val person: String,
    val profileId: Long,
    val passed: Boolean,
    val started: Boolean,
    val progress: Int,
    val dueOn: LocalDate?,
    val passedOn: LocalDate? = null,
)

/** Courses by pharmacy: who passed and who did not. The same people as in the course report of the admin (PeopleReportReader). */
@Component
class KabinetCourses(private val jdbc: JdbcTemplate) {
    var clock: Clock = Clock.systemUTC()

    @Volatile private var kept: Pair<Instant, List<KabinetLearner>>? = null

    fun learners(): List<KabinetLearner> {
        val now = clock.instant()
        kept?.let { (at, rows) -> if (Duration.between(at, now) < KEEP) return rows }
        val rows = jdbc.query(SQL) { rs, _ ->
            KabinetLearner(
                personId = rs.getString("person_id"),
                programId = rs.getString("program_id"),
                program = rs.getString("program"),
                person = KabinetStaff.shownName(rs.getString("person")),
                profileId = rs.getLong("profile_id"),
                passed = rs.getBoolean("passed"),
                started = rs.getBoolean("started"),
                progress = rs.getInt("progress_pct"),
                dueOn = rs.getTimestamp("due_at")?.toInstant()?.atZone(ALMATY)?.toLocalDate(),
                passedOn = rs.getTimestamp("passed_at")?.toInstant()?.atZone(ALMATY)?.toLocalDate(),
            )
        }.filterNot { PeopleReport.isTestName(it.person) }
        kept = now to rows
        return rows
    }

    fun forget() {
        kept = null
    }

    fun list(scope: HelperScope): List<KabinetCourseDto> = courses(learners(), scope)

    fun report(scope: HelperScope, programId: String?, places: Map<Long, HelperPlace>): KabinetCourseReportDto {
        val all = list(scope)
        val course = all.firstOrNull { it.id == programId } ?: all.firstOrNull().takeIf { programId == null }
            ?: throw AppException(ErrorCode.NOT_FOUND, "Курсов у этих аптек пока нет", HttpStatus.NOT_FOUND)
        val people = learners().filter { it.programId == course.id && scope.contains(it.profileId) }.map {
            val place = places[it.profileId]
            KabinetLearnerDto(
                it.person, it.profileId, place?.city.orEmpty(), place?.address.orEmpty(), place?.manager.orEmpty(),
                state(it), if (it.passed) 100 else it.progress.coerceIn(0, 100), it.passedOn?.toString(),
            )
        }.sortedWith(compareBy({ ORDER.indexOf(it.state) }, { it.profileId }, { it.name }))
        return KabinetCourseReportDto(course, people)
    }

    companion object {
        private val KEEP: Duration = Duration.ofMinutes(2)
        private val ORDER = listOf("none", "started", "passed")

        fun state(row: KabinetLearner): String = if (row.passed) "passed" else if (row.started) "started" else "none"

        /** The courses of these pharmacies; the one most of the network was assigned goes first: it is «the course» of the page. */
        fun courses(rows: List<KabinetLearner>, scope: HelperScope): List<KabinetCourseDto> {
            val weight = rows.groupingBy { it.programId }.eachCount()
            return rows.filter { scope.contains(it.profileId) }.groupBy { it.programId }.map { (id, list) ->
                KabinetCourseDto(
                    id, list.first().program, list.size, list.count { it.passed }, list.count { it.started && !it.passed },
                    // Everyone has their own deadline: the one most people have is shown.
                    list.mapNotNull { it.dueOn }.groupingBy { it }.eachCount().maxByOrNull { it.value }?.key?.toString(),
                )
            }.sortedWith(compareByDescending<KabinetCourseDto> { weight[it.id] ?: 0 }.thenBy { it.name })
        }

        private const val SQL = """
            SELECT DISTINCT ON (p.id, ph.id) p.id::text AS program_id, p.name AS program, ph.id AS person_id, ph.name AS person,
                   pharmacy.standardn_profile_id AS profile_id, a.status = 'completed' AS passed,
                   (a.started_at IS NOT NULL OR a.progress_pct > 0) AS started, a.progress_pct, a.due_at,
                   CASE WHEN a.status = 'completed' THEN COALESCE(a.completed_at, a.updated_at) END AS passed_at
              FROM training_assignments a
              JOIN pharmacists ph ON ph.id = a.pharmacist_id AND ph.status = 'active' AND NOT ph.course_reviewer
              JOIN pharmacies pharmacy ON pharmacy.id = ph.pharmacy_id AND pharmacy.standardn_profile_id IS NOT NULL
              JOIN training_program_versions v ON v.id = a.program_version_id
              JOIN training_programs p ON p.id = v.program_id AND p.archived_at IS NULL
             WHERE a.status <> 'cancelled'
             ORDER BY p.id, ph.id, (a.status = 'completed') DESC, (a.started_at IS NOT NULL) DESC, a.created_at DESC, a.id"""
    }
}
