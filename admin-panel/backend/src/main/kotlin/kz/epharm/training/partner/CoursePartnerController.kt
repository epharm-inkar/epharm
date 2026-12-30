package kz.epharm.training.partner

import jakarta.servlet.http.HttpServletRequest
import jakarta.validation.Valid
import java.util.UUID
import kz.epharm.auth.security.AdminPrincipal
import kz.epharm.auth.service.AdminLoginLimiter
import kz.epharm.lms.dto.CourseDto
import kz.epharm.reporting.xlsx.ReportWorkbook
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.security.access.prepost.PreAuthorize
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

/** The cabinet of a course's owner at /partner: only reading, only their own courses. Every call checks their session itself. */
@RestController
@RequestMapping("/api/partner")
class CoursePartnerController(
    private val accounts: CoursePartnerAccounts,
    private val reports: CoursePartnerReports,
    private val limiter: CoursePartnerLoginLimiter,
) {
    @PostMapping("/login")
    fun login(@Valid @RequestBody body: CoursePartnerLoginRequest, request: HttpServletRequest): CoursePartnerSessionDto {
        limiter.take(body.login, AdminLoginLimiter.clientAddress(request))
        return accounts.login(body.login, body.password)
    }

    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun logout(@RequestHeader(HttpHeaders.AUTHORIZATION, required = false) session: String?) = accounts.logout(session)

    @GetMapping("/me")
    fun me(@RequestHeader(HttpHeaders.AUTHORIZATION, required = false) session: String?): CoursePartnerMeDto {
        val viewer = accounts.viewer(session)
        return CoursePartnerMeDto(viewer.company, accounts.courses(viewer))
    }

    @GetMapping("/courses/{id}/report")
    fun report(@PathVariable id: UUID, @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) session: String?): CoursePartnerReportDto =
        reports.report(course(session, id))

    @GetMapping("/courses/{id}/report.xlsx")
    fun file(@PathVariable id: UUID, @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) session: String?): ResponseEntity<ByteArray> =
        ResponseEntity.ok().contentType(MediaType.parseMediaType(ReportWorkbook.MIME)).header(HttpHeaders.CACHE_CONTROL, "no-store")
            .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"course-report.xlsx\"")
            .body(CoursePartnerReports.render(reports.report(course(session, id))))

    @GetMapping("/courses/{id}/content")
    fun content(@PathVariable id: UUID, @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) session: String?): CourseDto =
        reports.content(course(session, id))

    private fun course(session: String?, id: UUID): CoursePartnerCourseDto = accounts.requireCourse(accounts.viewer(session), id)
}

/** «Доступ клиенту» on a course card of the admin: who gets in, a new password, closing. */
@RestController
@RequestMapping("/api/admin/training/partners")
@PreAuthorize("hasAnyRole('SYSTEM_ADMIN','TRAINING_MANAGER')")
class CoursePartnerAdminController(private val accounts: CoursePartnerAccounts) {
    @GetMapping
    fun list(): List<CoursePartnerDto> = accounts.list()

    @PostMapping
    fun create(@Valid @RequestBody body: CreateCoursePartnerRequest, @AuthenticationPrincipal actor: AdminPrincipal): CoursePartnerPasswordDto =
        accounts.create(actor, body)

    @PostMapping("/{id}/password")
    fun password(@PathVariable id: UUID, @AuthenticationPrincipal actor: AdminPrincipal): CoursePartnerPasswordDto = accounts.renew(actor, id)

    @PutMapping("/{id}/programs/{programId}")
    fun open(@PathVariable id: UUID, @PathVariable programId: UUID, @AuthenticationPrincipal actor: AdminPrincipal): CoursePartnerDto =
        accounts.open(actor, id, programId)

    @DeleteMapping("/{id}/programs/{programId}")
    fun close(@PathVariable id: UUID, @PathVariable programId: UUID, @AuthenticationPrincipal actor: AdminPrincipal): CoursePartnerDto =
        accounts.close(actor, id, programId)
}
