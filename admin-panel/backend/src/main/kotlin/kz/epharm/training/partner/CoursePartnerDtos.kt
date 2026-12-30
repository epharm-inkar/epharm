package kz.epharm.training.partner

import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import java.time.Instant
import java.util.UUID

/** What HQ sees and sends about the accesses of course owners. */
data class CoursePartnerDto(
    val id: UUID,
    val company: String,
    val login: String,
    val programIds: List<UUID>,
    val createdAt: Instant,
    val lastSeenAt: Instant?,
)

/** The password is shown once, right after it is made: only its hash is kept. */
data class CoursePartnerPasswordDto(val partner: CoursePartnerDto, val password: String)

data class CreateCoursePartnerRequest(
    @field:NotBlank(message = "Напишите компанию")
    @field:Size(max = 160)
    val company: String = "",
    @field:Pattern(regexp = "^\\s*[A-Za-z0-9][A-Za-z0-9._-]{2,63}\\s*$", message = "Логин: от 3 латинских букв, цифр, точек или дефисов")
    val login: String = "",
    val programId: UUID,
)

data class CoursePartnerLoginRequest(
    @field:Size(max = 64) val login: String = "",
    // BCrypt refuses more than 72 bytes.
    @field:Size(max = 72) val password: String = "",
)

data class CoursePartnerSessionDto(val token: String, val expiresAt: Instant)

data class CoursePartnerMeDto(val company: String, val courses: List<CoursePartnerCourseDto>)

data class CoursePartnerCourseDto(val programId: UUID, val title: String)

/** Counts of people. [started] holds everybody who began, those who passed as well. */
data class CoursePartnerCounts(val assigned: Int, val started: Int, val passed: Int)

data class CoursePartnerPlaceDto(val name: String, val city: String, val counts: CoursePartnerCounts)

data class CoursePartnerDayDto(val date: String, val started: Int, val passed: Int)

data class CoursePartnerLessonDto(
    val id: String,
    val title: String,
    val kind: String,
    val opened: Int,
    val finished: Int,
    /** The best result of a test, averaged over people; null for a lesson without questions. */
    val averageScore: Int?,
    val averageAttempts: Double?,
)

data class CoursePartnerReportDto(
    val programId: UUID,
    val title: String,
    val generatedAt: Instant,
    val counts: CoursePartnerCounts,
    val passedWeek: Int,
    val startedWeek: Int,
    val certificates: Int,
    val averageScore: Int?,
    val days: List<CoursePartnerDayDto>,
    val cities: List<CoursePartnerPlaceDto>,
    val pharmacies: List<CoursePartnerPlaceDto>,
    val lessons: List<CoursePartnerLessonDto>,
)
