package kz.epharm.kabinet

import jakarta.servlet.http.HttpServletRequest
import java.time.Duration
import java.util.UUID
import kz.epharm.auth.security.AdminPrincipal
import kz.epharm.helper.HelperProductReportDto
import kz.epharm.helper.HelperReportDto
import kz.epharm.helper.HelperReports
import kz.epharm.helper.HelperRole
import kz.epharm.helper.HelperScope
import kz.epharm.helper.HelperSignalUpdateRequest
import kz.epharm.helper.HelperSignals
import kz.epharm.shared.error.AppException
import kz.epharm.shared.error.ErrorCode
import kz.epharm.shared.storage.MediaStorage
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseCookie
import org.springframework.http.ResponseEntity
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.web.bind.annotation.CookieValue
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RequestPart
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.multipart.MultipartFile

/** Whose eyes the page is seen with: `role` and `id` of the address, checked against who asks. */
@RestController
@RequestMapping("/api/kabinet")
class KabinetController(
    private val access: KabinetAccess,
    private val settings: KabinetSettings,
    private val overviews: KabinetOverviews,
    private val reports: HelperReports,
    private val signals: HelperSignals,
    private val complaints: KabinetComplaints,
    private val reviews: KabinetReviews,
    private val courses: KabinetCourses,
    private val tasks: KabinetTasks,
    private val notices: KabinetNotices,
) {
    @GetMapping("/me")
    fun me(@AuthenticationPrincipal who: AdminPrincipal?, @CookieValue(COOKIE, required = false) session: String?): KabinetMeDto {
        val viewer = access.viewer(who, session)
        return KabinetMeDto(viewer.admin, viewer.name, viewer.role, viewer.scopeId, settings.delivery, settings.people, reviews.status())
    }

    @PostMapping("/enter")
    fun enter(@RequestBody request: KabinetTextRequest, http: HttpServletRequest): ResponseEntity<Unit> {
        val session = access.enter(request.text.orEmpty())
            ?: throw AppException(ErrorCode.UNAUTHORIZED, "Ссылка уже не работает. Попросите новую.", HttpStatus.UNAUTHORIZED)
        return ResponseEntity.noContent().header(HttpHeaders.SET_COOKIE, cookie(session, KabinetAccess.SESSION_LIFE, http)).build()
    }

    @PostMapping("/leave")
    fun leave(@CookieValue(COOKIE, required = false) session: String?, http: HttpServletRequest): ResponseEntity<Unit> {
        access.leave(session)
        return ResponseEntity.noContent().header(HttpHeaders.SET_COOKIE, cookie("", Duration.ZERO, http)).build()
    }

    @GetMapping("/people")
    fun people(@AuthenticationPrincipal who: AdminPrincipal?, @CookieValue(COOKIE, required = false) session: String?): KabinetPeopleDto =
        overviews.people(access.scope(access.viewer(who, session), null, null))

    @GetMapping("/overview")
    fun overview(
        @AuthenticationPrincipal who: AdminPrincipal?, @CookieValue(COOKIE, required = false) session: String?,
        @RequestParam(required = false) role: HelperRole?, @RequestParam(required = false) id: String?,
    ): KabinetOverviewDto = overviews.overview(scope(who, session, role, id))

    @GetMapping("/report")
    fun report(
        @AuthenticationPrincipal who: AdminPrincipal?, @CookieValue(COOKIE, required = false) session: String?,
        @RequestParam(required = false) role: HelperRole?, @RequestParam(required = false) id: String?, @RequestParam(defaultValue = "7") days: Int,
    ): HelperReportDto = scope(who, session, role, id).let { reports.report(it.dto.role, it.dto.id, days) }

    @GetMapping("/products/{product}")
    fun product(
        @AuthenticationPrincipal who: AdminPrincipal?, @CookieValue(COOKIE, required = false) session: String?, @PathVariable product: Int,
        @RequestParam(required = false) role: HelperRole?, @RequestParam(required = false) id: String?, @RequestParam(defaultValue = "28") days: Int,
    ): HelperProductReportDto = scope(who, session, role, id).let { reports.product(it.dto.role, it.dto.id, days, product) }

    @GetMapping("/complaints")
    fun complaints(
        @AuthenticationPrincipal who: AdminPrincipal?, @CookieValue(COOKIE, required = false) session: String?,
        @RequestParam(required = false) role: HelperRole?, @RequestParam(required = false) id: String?,
    ): List<KabinetComplaintDto> = complaints.list(scope(who, session, role, id))

    @PatchMapping("/complaints/{signal}")
    fun complaint(
        @AuthenticationPrincipal who: AdminPrincipal?, @CookieValue(COOKIE, required = false) session: String?, @PathVariable signal: String,
        @RequestParam(required = false) role: HelperRole?, @RequestParam(required = false) id: String?, @RequestBody request: HelperSignalUpdateRequest,
    ): KabinetComplaintDto {
        val scope = scope(who, session, role, id)
        if (complaints.list(scope).none { it.signal.id == signal }) throw AppException(ErrorCode.NOT_FOUND, "Нет такой жалобы", HttpStatus.NOT_FOUND)
        signals.update(signal, request, actor(who, session, scope))
        return complaints.list(scope).first { it.signal.id == signal }
    }

    @GetMapping("/reviews")
    fun reviews(
        @AuthenticationPrincipal who: AdminPrincipal?, @CookieValue(COOKIE, required = false) session: String?,
        @RequestParam(required = false) role: HelperRole?, @RequestParam(required = false) id: String?,
        @RequestParam(defaultValue = "waiting") filter: String, @RequestParam(defaultValue = "60") limit: Int,
    ): KabinetReviewsDto = reviews.list(scope(who, session, role, id), filter, limit)

    @PostMapping("/reviews/{review}/draft")
    fun draft(
        @AuthenticationPrincipal who: AdminPrincipal?, @CookieValue(COOKIE, required = false) session: String?, @PathVariable review: String,
        @RequestParam(required = false) role: HelperRole?, @RequestParam(required = false) id: String?,
    ): KabinetReviewDto = reviews.draft(scope(who, session, role, id), review)

    @PostMapping("/reviews/{review}/reply")
    fun reply(
        @AuthenticationPrincipal who: AdminPrincipal?, @CookieValue(COOKIE, required = false) session: String?, @PathVariable review: String,
        @RequestParam(required = false) role: HelperRole?, @RequestParam(required = false) id: String?, @RequestBody request: KabinetTextRequest,
    ): KabinetReviewDto = scope(who, session, role, id).let { reviews.reply(it, review, request.text, actor(who, session, it)) }

    @GetMapping("/courses")
    fun courses(
        @AuthenticationPrincipal who: AdminPrincipal?, @CookieValue(COOKIE, required = false) session: String?,
        @RequestParam(required = false) role: HelperRole?, @RequestParam(required = false) id: String?,
    ): List<KabinetCourseDto> = courses.list(scope(who, session, role, id))

    @GetMapping("/courses/{course}")
    fun course(
        @AuthenticationPrincipal who: AdminPrincipal?, @CookieValue(COOKIE, required = false) session: String?, @PathVariable course: String,
        @RequestParam(required = false) role: HelperRole?, @RequestParam(required = false) id: String?,
    ): KabinetCourseReportDto = courses.report(scope(who, session, role, id), course, overviews.places())

    @GetMapping("/tasks")
    fun tasks(
        @AuthenticationPrincipal who: AdminPrincipal?, @CookieValue(COOKIE, required = false) session: String?,
        @RequestParam(required = false) role: HelperRole?, @RequestParam(required = false) id: String?,
    ): List<KabinetTaskDto> = tasks.list(scope(who, session, role, id))

    @GetMapping("/tasks/{task}")
    fun task(
        @AuthenticationPrincipal who: AdminPrincipal?, @CookieValue(COOKIE, required = false) session: String?, @PathVariable task: UUID,
        @RequestParam(required = false) role: HelperRole?, @RequestParam(required = false) id: String?,
    ): KabinetTaskDto = tasks.get(scope(who, session, role, id), task, links = access.viewer(who, session).admin)

    @PostMapping("/tasks/preview")
    fun preview(
        @AuthenticationPrincipal who: AdminPrincipal?, @CookieValue(COOKIE, required = false) session: String?,
        @RequestParam(required = false) role: HelperRole?, @RequestParam(required = false) id: String?, @RequestBody request: KabinetTaskRequest,
    ): KabinetTaskPreviewDto = tasks.preview(scope(who, session, role, id), request)

    @PostMapping("/tasks")
    fun create(
        @AuthenticationPrincipal who: AdminPrincipal?, @CookieValue(COOKIE, required = false) session: String?,
        @RequestParam(required = false) role: HelperRole?, @RequestParam(required = false) id: String?, @RequestBody request: KabinetTaskRequest,
    ): KabinetTaskDto {
        val scope = scope(who, session, role, id)
        return tasks.create(scope, request, actor(who, session, scope)).also(notices::taskGiven)
    }

    @PostMapping("/tasks/{task}/targets/{target}")
    fun check(
        @AuthenticationPrincipal who: AdminPrincipal?, @CookieValue(COOKIE, required = false) session: String?, @PathVariable task: UUID, @PathVariable target: UUID,
        @RequestParam(required = false) role: HelperRole?, @RequestParam(required = false) id: String?, @RequestBody request: KabinetReviewTargetRequest,
    ): KabinetTaskDto {
        val scope = scope(who, session, role, id)
        tasks.review(scope, task, target, request, actor(who, session, scope))
        return tasks.get(scope, task, links = access.viewer(who, session).admin)
    }

    @DeleteMapping("/tasks/{task}")
    fun cancel(
        @AuthenticationPrincipal who: AdminPrincipal?, @CookieValue(COOKIE, required = false) session: String?, @PathVariable task: UUID,
        @RequestParam(required = false) role: HelperRole?, @RequestParam(required = false) id: String?,
    ) = scope(who, session, role, id).let { tasks.cancel(it, task, actor(who, session, it)) }

    // ── For the administrator ──

    @GetMapping("/contacts")
    fun contacts(@AuthenticationPrincipal who: AdminPrincipal?): List<KabinetContactDto> {
        admin(who)
        return notices.contacts()
    }

    @PutMapping("/contacts")
    fun phone(@AuthenticationPrincipal who: AdminPrincipal?, @RequestBody request: KabinetPhoneRequest): List<KabinetContactDto> =
        notices.setPhone(request, admin(who).name)

    @PostMapping("/links")
    fun link(@AuthenticationPrincipal who: AdminPrincipal?, @RequestBody request: KabinetPhoneRequest): Map<String, String> {
        admin(who)
        return mapOf("url" to access.link(request.role, request.scopeId.ifBlank { null }))
    }

    @GetMapping("/notices")
    fun notices(@AuthenticationPrincipal who: AdminPrincipal?, @RequestParam(defaultValue = "100") limit: Int): List<KabinetNoticeDto> {
        admin(who)
        return notices.list(limit)
    }

    @GetMapping("/whatsapp")
    fun whatsapp(@AuthenticationPrincipal who: AdminPrincipal?): KabinetWhatsappDto {
        admin(who)
        return notices.whatsapp()
    }

    @PutMapping("/whatsapp")
    fun wanted(@AuthenticationPrincipal who: AdminPrincipal?, @RequestBody request: KabinetWantedRequest): KabinetWhatsappDto {
        admin(who)
        return notices.want(request.wanted)
    }

    private fun admin(who: AdminPrincipal?): KabinetViewer = access.viewer(who, null).also(access::requireAdmin)

    private fun scope(who: AdminPrincipal?, session: String?, role: HelperRole?, id: String?): HelperScope =
        access.scope(access.viewer(who, session), role, id)

    /** In the history: the person, or the administrator and whose eyes they looked with. */
    private fun actor(who: AdminPrincipal?, session: String?, scope: HelperScope): String {
        val viewer = access.viewer(who, session)
        return if (viewer.admin && scope.dto.role != HelperRole.director) "${viewer.name} (как ${scope.dto.title})" else viewer.name
    }

    private fun cookie(value: String, life: Duration, http: HttpServletRequest): String = ResponseCookie.from(COOKIE, value)
        .httpOnly(true).secure(http.isSecure || http.getHeader("X-Forwarded-Proto") == "https").sameSite("Strict").path("/api/kabinet").maxAge(life).build().toString()

    private companion object {
        const val COOKIE = "kabinet_session"
    }
}

/** The page of a task's receiver: opened by an unguessable link, without an account. */
@RestController
@RequestMapping("/api/kabinet/t/{token}")
class KabinetReportController(private val tasks: KabinetTasks, private val media: MediaStorage) {
    @GetMapping
    fun page(@PathVariable token: String): KabinetReportPageDto = tasks.page(token)

    @PostMapping("/photos")
    fun photo(@PathVariable token: String, @RequestPart file: MultipartFile): KabinetReportPageDto {
        tasks.requireOpen(token, forPhoto = true)
        if (file.size > MAX_BYTES) throw AppException(ErrorCode.VALIDATION_FAILED, "Фото больше 10 МБ", HttpStatus.BAD_REQUEST)
        val bytes = file.bytes
        val type = kind(bytes) ?: throw AppException(ErrorCode.VALIDATION_FAILED, "Нужно фото: JPG, PNG или WebP", HttpStatus.BAD_REQUEST)
        val url = media.upload(bytes, "image/$type", "task.${if (type == "jpeg") "jpg" else type}")
        return runCatching { tasks.addPhoto(token, url) }.onFailure { media.delete(url) }.getOrThrow()
    }

    @DeleteMapping("/photos/{index}")
    fun drop(@PathVariable token: String, @PathVariable index: Int): KabinetReportPageDto {
        media.delete(tasks.dropPhoto(token, index))
        return tasks.page(token)
    }

    @PostMapping
    fun report(@PathVariable token: String, @RequestBody request: KabinetReportRequest): KabinetReportPageDto = tasks.report(token, request)

    companion object {
        private const val MAX_BYTES = 10L * 1024 * 1024

        /** By the first bytes: the name and the type a browser sends are not trusted. */
        fun kind(b: ByteArray): String? = when {
            b.size > 3 && b[0] == 0xFF.toByte() && b[1] == 0xD8.toByte() && b[2] == 0xFF.toByte() -> "jpeg"
            b.size > 8 && b[0] == 0x89.toByte() && String(b, 1, 3, Charsets.ISO_8859_1) == "PNG" -> "png"
            b.size > 12 && String(b, 0, 4, Charsets.ISO_8859_1) == "RIFF" && String(b, 8, 4, Charsets.ISO_8859_1) == "WEBP" -> "webp"
            else -> null
        }
    }
}

/** The WhatsApp service and the site's bot, on another server; each request shows the key (X-Api-Key). */
@RestController
@RequestMapping("/api/kabinet/bridge")
class KabinetBridgeController(private val settings: KabinetSettings, private val notices: KabinetNotices) {
    @PostMapping("/state")
    fun state(@RequestHeader(KEY, required = false) key: String?, @RequestBody request: KabinetBridgeStateRequest): KabinetBridgeStateDto {
        settings.requireBridge(key)
        return notices.bridgeState(request)
    }

    @PostMapping("/next")
    fun next(@RequestHeader(KEY, required = false) key: String?): ResponseEntity<KabinetBridgeMessageDto> {
        settings.requireBridge(key)
        return notices.bridgeNext()?.let { ResponseEntity.ok(it) } ?: ResponseEntity.noContent().build()
    }

    @PostMapping("/done")
    fun done(@RequestHeader(KEY, required = false) key: String?, @RequestBody request: KabinetBridgeDoneRequest): ResponseEntity<Unit> {
        settings.requireBridge(key)
        notices.bridgeDone(request)
        return ResponseEntity.noContent().build()
    }

    @PostMapping("/complaints")
    fun complaint(@RequestHeader(KEY, required = false) key: String?, @RequestBody request: KabinetBridgeComplaintRequest): ResponseEntity<Unit> {
        settings.requireBridge(key)
        notices.bridgeComplaint(request)
        return ResponseEntity.noContent().build()
    }

    private companion object {
        const val KEY = "X-Api-Key"
    }
}
