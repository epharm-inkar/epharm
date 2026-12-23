package kz.epharm.reporting.training

import jakarta.servlet.http.HttpServletRequest
import java.time.LocalDate
import java.util.UUID
import kz.epharm.auth.access.AdministrativeScope
import kz.epharm.auth.access.UnifiedAdminCatalog
import kz.epharm.auth.security.AdminPrincipal
import kz.epharm.reporting.xlsx.ReportWorkbook
import kz.epharm.shared.error.AppException
import kz.epharm.shared.error.ErrorCode
import org.slf4j.LoggerFactory
import org.springframework.format.annotation.DateTimeFormat
import org.springframework.http.HttpHeaders
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.security.access.prepost.PreAuthorize
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/** What the page «Отчёты» sends; the same query gives the preview and the file. */
data class PeopleReportQuery(
    val kind: String = PeopleReportKind.COURSE.key,
    val programId: UUID? = null,
    @field:DateTimeFormat(iso = DateTimeFormat.ISO.DATE) val from: LocalDate? = null,
    @field:DateTimeFormat(iso = DateTimeFormat.ISO.DATE) val to: LocalDate? = null,
    val groups: String? = null,
    val columns: String? = null,
    val sheets: String? = null,
    val split: Boolean = false,
)

@RestController
@RequestMapping("/api/admin/training/exports")
@PreAuthorize("hasAnyRole('SYSTEM_ADMIN','HQ_HEAD','TRAINING_MANAGER','REGIONAL_MANAGER','TRAINER')")
class PeopleReportController(private val access: AdministrativeScope, private val reader: PeopleReportReader) {

    @GetMapping("/report")
    fun preview(query: PeopleReportQuery, request: HttpServletRequest,
        @AuthenticationPrincipal actor: AdminPrincipal): PeopleReportDto = read(query, request, actor)

    @GetMapping("/report.xlsx", produces = ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"])
    fun file(query: PeopleReportQuery, request: HttpServletRequest,
        @AuthenticationPrincipal actor: AdminPrincipal): ResponseEntity<ByteArray> {
        val report = read(query, request, actor)
        val bytes = PeopleReport.render(report)
        log.info("report_export actor={} report=training_people kind={} program={} people={} bytes={} pharmacies={}",
            actor.userId, query.kind, query.programId, report.people, bytes.size, access.currentPharmacyIds()?.sorted() ?: "ALL")
        return ResponseEntity.ok().contentType(MediaType.parseMediaType(ReportWorkbook.MIME)).header(HttpHeaders.CACHE_CONTROL, "no-store")
            .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"training-report.xlsx\"")
            .header("X-Content-Type-Options", "nosniff").body(bytes)
    }

    private fun read(query: PeopleReportQuery, request: HttpServletRequest, actor: AdminPrincipal): PeopleReportDto {
        for (action in listOf("export", "view")) access.requireExplicitPermission(UnifiedAdminCatalog.key("training", "assignments", action))
        // Names of cities, networks and managers may hold a comma: repeated parameters read as they are, never split by Spring.
        val wanted = try {
            PeopleReportRequest.of(query.kind, query.groups, query.columns, query.sheets, query.split,
                request.getParameterValues("city")?.toList(), request.getParameterValues("network")?.toList(),
                request.getParameterValues("division")?.toList(), request.getParameterValues("manager")?.toList())
        } catch (e: IllegalArgumentException) {
            throw AppException(ErrorCode.VALIDATION_FAILED, e.message ?: "Проверьте параметры отчёта")
        }
        return reader.read(actor, wanted, query.programId, query.from, query.to)
    }

    private val log = LoggerFactory.getLogger(javaClass)
}
