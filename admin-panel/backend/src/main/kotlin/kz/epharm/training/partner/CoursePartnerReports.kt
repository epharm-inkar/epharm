package kz.epharm.training.partner

import java.sql.ResultSet
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import kz.epharm.dashboard.service.AnalyticsPeriod.Companion.ALMATY
import kz.epharm.lms.dto.CourseDto
import kz.epharm.lms.service.CourseService
import kz.epharm.reporting.training.PeopleReport
import kz.epharm.reporting.xlsx.ReportSheet
import kz.epharm.reporting.xlsx.ReportWorkbook
import kz.epharm.shared.error.AppException
import kz.epharm.shared.error.ErrorCode
import org.springframework.http.HttpStatus
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Component
import kotlin.math.roundToInt

/** One pharmacist of the course, the best of their assignments. No name leaves this file. */
data class PartnerLearner(
    val assignmentId: UUID,
    val city: String,
    val pharmacyId: String,
    val pharmacy: String,
    val startedAt: Instant?,
    val began: Boolean,
    val passedAt: Instant?,
    val score: Int?,
    val certificate: Boolean,
)

data class PartnerLesson(val id: String, val title: String, val kind: String)

data class PartnerLessonStep(val assignmentId: UUID, val lessonId: String, val finished: Boolean, val score: Int?, val attempts: Int)

/**
 * How a course goes, for its owner (INK-942): the same people as in «Отчёты» of the admin (PeopleReportReader), counted by day,
 * city, pharmacy and lesson. Names, phones and IIN of pharmacists are never given to another company.
 */
@Component
class CoursePartnerReports(private val jdbc: JdbcTemplate, private val courses: CourseService) {
    var clock: Clock = Clock.systemUTC()

    /** Every open page asks once a minute: the course is counted once for all of them. */
    private val kept = ConcurrentHashMap<UUID, CoursePartnerReportDto>()

    fun report(course: CoursePartnerCourseDto): CoursePartnerReportDto = kept.compute(course.programId) { _, last ->
        if (last != null && Duration.between(last.generatedAt, clock.instant()) < KEEP) last else count(course)
    }!!

    /** The course as the pharmacist's phone shows it; money and the counters of the catalogue stay with HQ. */
    fun content(course: CoursePartnerCourseDto): CourseDto {
        val id = courseId(course.programId) ?: throw AppException(ErrorCode.NOT_FOUND, "В курсе пока нет уроков", HttpStatus.NOT_FOUND)
        return courses.get(id).copy(enrolled = 0, completed = 0, bonus = 0)
    }

    private fun count(course: CoursePartnerCourseDto): CoursePartnerReportDto {
        val people = jdbc.query(PEOPLE_SQL, { rs, _ -> learner(rs) }, course.programId).filterNotNull()
        val lessons = courseId(course.programId)?.let { id ->
            jdbc.query("SELECT id, title, kind FROM course_lessons WHERE course_id = ? ORDER BY order_no, created_at",
                { rs, _ -> PartnerLesson(rs.getString("id"), rs.getString("title"), rs.getString("kind")) }, id)
        }.orEmpty()
        val steps = jdbc.query(STEPS_SQL, { rs, _ ->
            PartnerLessonStep(rs.getObject("assignment_id", UUID::class.java), rs.getString("lesson_id"), rs.getTimestamp("completed_at") != null,
                (rs.getObject("quiz_score") as? Number)?.toInt(), rs.getInt("quiz_attempts"))
        }, course.programId)
        return build(course, people, lessons, steps, clock.instant())
    }

    private fun courseId(programId: UUID): String? = jdbc.query(
        """SELECT v.online_course_id FROM training_programs p JOIN training_program_versions v ON v.program_id = p.id AND v.version_no = p.current_version
            WHERE p.id = ?""",
        { rs, _ -> rs.getString(1) }, programId,
    ).firstOrNull()

    /** Test cards and people without a pharmacy are left out, as in the reports of the admin. */
    private fun learner(rs: ResultSet): PartnerLearner? {
        val pharmacy = rs.getString("pharmacy").orEmpty()
        if (pharmacy.isBlank() || rs.getBoolean("course_reviewer") || PeopleReport.isTestName(rs.getString("name").trim())) return null
        val startedAt = rs.getTimestamp("started_at")?.toInstant()
        val passedAt = if (rs.getString("status") == "completed") (rs.getTimestamp("completed_at") ?: rs.getTimestamp("updated_at")).toInstant() else null
        return PartnerLearner(
            assignmentId = rs.getObject("assignment_id", UUID::class.java),
            city = rs.getString("city").orEmpty().trim().ifEmpty { "Город не указан" },
            pharmacyId = rs.getString("pharmacy_id"),
            pharmacy = pharmacy,
            startedAt = startedAt,
            began = startedAt != null || passedAt != null || rs.getInt("progress_pct") > 0,
            passedAt = passedAt,
            score = (rs.getObject("score") as? Number)?.toInt(),
            certificate = rs.getBoolean("certificate"),
        )
    }

    companion object {
        private val KEEP: Duration = Duration.ofSeconds(45)
        private const val WEEK = 7L

        fun build(
            course: CoursePartnerCourseDto,
            people: List<PartnerLearner>,
            lessons: List<PartnerLesson>,
            steps: List<PartnerLessonStep>,
            now: Instant,
        ): CoursePartnerReportDto {
            val weekFrom = day(now).minusDays(WEEK - 1)
            val known = people.map { it.assignmentId }.toSet()
            val byLesson = steps.filter { it.assignmentId in known }.groupBy { it.lessonId }
            return CoursePartnerReportDto(
                programId = course.programId,
                title = course.title,
                generatedAt = now,
                counts = counts(people),
                passedWeek = people.count { it.passedAt != null && !day(it.passedAt).isBefore(weekFrom) },
                startedWeek = people.count { it.startedAt != null && !day(it.startedAt).isBefore(weekFrom) },
                certificates = people.count { it.certificate },
                averageScore = average(people.filter { it.passedAt != null }.mapNotNull { it.score })?.roundToInt(),
                days = days(people, now),
                cities = people.groupBy { it.city }.map { (city, own) -> CoursePartnerPlaceDto(city, city, counts(own)) }.sortedWith(ORDER),
                pharmacies = people.groupBy { it.pharmacyId }.values.map { own ->
                    CoursePartnerPlaceDto(own.first().pharmacy, own.first().city, counts(own))
                }.sortedWith(ORDER),
                lessons = lessons.map { lesson ->
                    val own = byLesson[lesson.id].orEmpty()
                    CoursePartnerLessonDto(
                        lesson.id, lesson.title, lesson.kind, own.size, own.count { it.finished },
                        average(own.mapNotNull { it.score })?.roundToInt(),
                        average(own.map { it.attempts }.filter { it > 0 })?.let { (it * 10).roundToInt() / 10.0 },
                    )
                },
            )
        }

        fun render(report: CoursePartnerReportDto): ByteArray {
            fun share(part: Int, whole: Int) = if (whole == 0) "" else "${(part * 100.0 / whole).roundToInt()}%"
            fun CoursePartnerCounts.cells() = listOf(assigned, started, passed, share(passed, assigned))
            val heads = listOf("Назначено", "Начали", "Прошли", "Доля прошедших")
            return ReportWorkbook.render(listOf(
                ReportSheet("Итоги", listOf("Показатель", "Значение"), listOf(
                    listOf("Курс", report.title),
                    listOf("Данные на", TIME.format(report.generatedAt.atZone(ALMATY))),
                    listOf("Назначено фармацевтам", report.counts.assigned),
                    listOf("Начали", report.counts.started),
                    listOf("Прошли", report.counts.passed),
                    listOf("Доля прошедших", share(report.counts.passed, report.counts.assigned)),
                    listOf("Прошли за 7 дней", report.passedWeek),
                    listOf("Сертификатов выдано", report.certificates),
                    listOf("Средний балл", report.averageScore),
                )),
                ReportSheet("По дням", listOf("Дата", "Начали", "Прошли"), report.days.map { listOf(it.date, it.started, it.passed) }),
                ReportSheet("По городам", listOf("Город") + heads, report.cities.map { listOf(it.name) + it.counts.cells() }),
                ReportSheet("По аптекам", listOf("Аптека", "Город") + heads, report.pharmacies.map { listOf(it.name, it.city) + it.counts.cells() }),
                ReportSheet("По урокам", listOf("Урок", "Открыли", "Прошли урок", "Средний балл", "Попыток в среднем"),
                    report.lessons.map { listOf(it.title, it.opened, it.finished, it.averageScore, it.averageAttempts) }),
            ))
        }

        private val TIME = java.time.format.DateTimeFormatter.ofPattern("dd.MM.yyyy HH:mm")
        private val ORDER = compareByDescending<CoursePartnerPlaceDto> { it.counts.passed }.thenByDescending { it.counts.assigned }.thenBy { it.name }

        private fun counts(people: List<PartnerLearner>) =
            CoursePartnerCounts(people.size, people.count { it.began }, people.count { it.passedAt != null })

        private fun average(values: List<Int>): Double? = if (values.isEmpty()) null else values.average()

        private fun day(at: Instant): LocalDate = at.atZone(ALMATY).toLocalDate()

        /** From the first event to today, with the empty days, so the chart has no gaps. */
        private fun days(people: List<PartnerLearner>, now: Instant): List<CoursePartnerDayDto> {
            val started = people.mapNotNull { it.startedAt }.groupingBy(::day).eachCount()
            val passed = people.mapNotNull { it.passedAt }.groupingBy(::day).eachCount()
            val first = (started.keys + passed.keys).minOrNull() ?: return emptyList()
            val today = day(now)
            return generateSequence(first) { it.plusDays(1) }.takeWhile { !it.isAfter(today) }
                .map { CoursePartnerDayDto(it.toString(), started[it] ?: 0, passed[it] ?: 0) }.toList()
        }

        /** One row per person: a repeat or an older version of the course does not count a person twice, the best one wins. */
        private const val PEOPLE_SQL = """
            SELECT DISTINCT ON (ph.id) a.id AS assignment_id, ph.name, ph.course_reviewer, ph.pharmacy_id, pharmacy.name AS pharmacy,
                   COALESCE(NULLIF(trim(pharmacy.city), ''), ph.city) AS city, a.status, a.progress_pct, a.score,
                   a.started_at, a.completed_at, a.updated_at,
                   EXISTS (SELECT 1 FROM training_certificates c WHERE c.assignment_id = a.id AND c.status <> 'revoked') AS certificate
              FROM training_assignments a
              JOIN training_program_versions v ON v.id = a.program_version_id AND v.program_id = ?
              JOIN pharmacists ph ON ph.id = a.pharmacist_id
              LEFT JOIN pharmacies pharmacy ON pharmacy.id = ph.pharmacy_id
             WHERE a.status <> 'cancelled'
             ORDER BY ph.id, (a.status = 'completed') DESC, (a.started_at IS NOT NULL) DESC, a.created_at DESC, a.id"""

        private const val STEPS_SQL = """
            SELECT lp.assignment_id, lp.lesson_id, lp.completed_at, lp.quiz_score, lp.quiz_attempts
              FROM training_lesson_progress lp
              JOIN training_assignments a ON a.id = lp.assignment_id
              JOIN training_program_versions v ON v.id = a.program_version_id
             WHERE v.program_id = ?"""
    }
}
