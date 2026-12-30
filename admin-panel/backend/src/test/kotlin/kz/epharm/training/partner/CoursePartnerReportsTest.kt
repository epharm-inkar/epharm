package kz.epharm.training.partner

import java.io.ByteArrayInputStream
import java.time.Instant
import java.util.UUID
import org.apache.poi.xssf.usermodel.XSSFWorkbook
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class CoursePartnerReportsTest {
    private val course = CoursePartnerCourseDto(UUID.randomUUID(), "Пример курса")
    private val now = Instant.parse("2026-12-30T06:00:00Z")

    private fun learner(city: String, pharmacy: String, started: String? = null, passed: String? = null, score: Int? = null, certificate: Boolean = false) =
        PartnerLearner(UUID.randomUUID(), city, pharmacy, "Аптека $pharmacy", started?.let(Instant::parse), started != null || passed != null,
            passed?.let(Instant::parse), score, certificate)

    private val people = listOf(
        learner("Астана", "1", "2026-12-20T05:00:00Z", "2026-12-21T05:00:00Z", 90, true),
        // 23:30 of the 28th by UTC is already the 29th in Almaty.
        learner("Астана", "1", "2026-12-28T23:30:00Z", "2026-12-28T23:40:00Z", 81),
        learner("Астана", "2", "2026-12-24T05:00:00Z"),
        learner("Алматы", "3"),
    )

    @Test
    fun `counts people by city, pharmacy and day of Almaty`() {
        val report = CoursePartnerReports.build(course, people, emptyList(), emptyList(), now)
        assertEquals(CoursePartnerCounts(4, 3, 2), report.counts)
        assertEquals(listOf("Астана" to 2, "Алматы" to 0), report.cities.map { it.name to it.counts.passed })
        assertEquals(CoursePartnerCounts(2, 2, 2), report.pharmacies.first().counts)
        assertEquals(1, report.passedWeek)
        assertEquals(2, report.startedWeek)
        assertEquals(1, report.certificates)
        assertEquals(86, report.averageScore)
        // The 20th to the 30th without gaps.
        assertEquals(11, report.days.size)
        assertEquals(CoursePartnerDayDto("2026-12-29", 1, 1), report.days.single { it.date == "2026-12-29" })
    }

    @Test
    fun `lessons keep their order and ignore steps of people outside of the report`() {
        val lessons = listOf(PartnerLesson("a", "Введение", "text"), PartnerLesson("b", "Тест", "test"))
        val steps = listOf(
            PartnerLessonStep(people[0].assignmentId, "a", true, null, 0),
            PartnerLessonStep(people[0].assignmentId, "b", true, 90, 1),
            PartnerLessonStep(people[1].assignmentId, "b", true, 81, 2),
            PartnerLessonStep(people[2].assignmentId, "a", false, null, 0),
            PartnerLessonStep(UUID.randomUUID(), "a", true, null, 0),
        )
        val (text, test) = CoursePartnerReports.build(course, people, lessons, steps, now).lessons
        assertEquals(listOf(2, 1), listOf(text.opened, text.finished))
        assertNull(text.averageScore)
        assertNull(text.averageAttempts)
        assertEquals(86, test.averageScore)
        assertEquals(1.5, test.averageAttempts)
    }

    @Test
    fun `a course nobody was assigned gives an empty report and a file`() {
        val report = CoursePartnerReports.build(course, emptyList(), emptyList(), emptyList(), now)
        assertEquals(CoursePartnerCounts(0, 0, 0), report.counts)
        assertTrue(report.days.isEmpty())
        assertNull(report.averageScore)
        XSSFWorkbook(ByteArrayInputStream(CoursePartnerReports.render(report))).use { assertEquals(5, it.numberOfSheets) }
    }
}
