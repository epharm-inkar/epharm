package kz.epharm.helper

import kz.epharm.auth.security.AdminPrincipal
import kz.epharm.shared.error.AppException
import kz.epharm.shared.error.ErrorCode
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.http.HttpStatus
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.stereotype.Component
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

/** Who may open the assistant: for the demo only the shared HQ account (owner, 14.12.2026: «только для нас пока что»). */
@Component
class HelperAccess(@Value("\${app.helper.allowed-emails:admin@epharm.kz}") emails: String) {
    private val allowed = emails.split(",").map { it.trim().lowercase() }.filter { it.isNotEmpty() }.toSet()

    fun allows(principal: AdminPrincipal?): Boolean = principal != null && principal.email.trim().lowercase() in allowed

    fun require(principal: AdminPrincipal?) {
        if (!allows(principal)) {
            throw AppException(ErrorCode.FORBIDDEN, "Помощник пока открыт только общей учётке HQ", HttpStatus.FORBIDDEN)
        }
    }
}

/** The assistant for the head of the network, division heads and pharmacy network managers (INK-542). */
@RestController
@RequestMapping("/api/admin/helper")
class HelperController(
    private val access: HelperAccess,
    private val reports: HelperReports,
    private val briefs: HelperBriefs,
    private val signals: HelperSignals,
    private val keys: HelperAiKeys,
) {
    /** Every account may ask; only the allowed ones get `allowed: true` and see the menu item. */
    @GetMapping("/access")
    fun access(@AuthenticationPrincipal principal: AdminPrincipal?): HelperAccessDto =
        if (access.allows(principal)) HelperAccessDto(true, keys.status()) else HelperAccessDto(false, null)

    @GetMapping("/people")
    fun people(@AuthenticationPrincipal principal: AdminPrincipal?): HelperPeopleDto {
        access.require(principal)
        return reports.people()
    }

    @GetMapping("/report")
    fun report(
        @AuthenticationPrincipal principal: AdminPrincipal?,
        @RequestParam(defaultValue = "director") role: HelperRole,
        @RequestParam(required = false) id: String?,
        @RequestParam(defaultValue = "7") days: Int,
    ): HelperReportDto {
        access.require(principal)
        return reports.report(role, id, days)
    }

    @GetMapping("/product")
    fun product(
        @AuthenticationPrincipal principal: AdminPrincipal?,
        @RequestParam(defaultValue = "director") role: HelperRole,
        @RequestParam(required = false) id: String?,
        @RequestParam(defaultValue = "28") days: Int,
        @RequestParam product: Int,
    ): HelperProductReportDto {
        access.require(principal)
        return reports.product(role, id, days, product)
    }

    @GetMapping("/brief")
    fun brief(
        @AuthenticationPrincipal principal: AdminPrincipal?,
        @RequestParam(defaultValue = "director") role: HelperRole,
        @RequestParam(required = false) id: String?,
        @RequestParam(defaultValue = "7") days: Int,
        @RequestParam(defaultValue = "false") fresh: Boolean,
    ): HelperBriefDto {
        access.require(principal)
        return briefs.brief(role, id, days, fresh)
    }

    @PatchMapping("/signals/{id}")
    fun updateSignal(
        @AuthenticationPrincipal principal: AdminPrincipal?,
        @PathVariable id: String,
        @RequestBody request: HelperSignalUpdateRequest,
    ): HelperSignalDto {
        access.require(principal)
        return signals.update(id, request, actorOf(principal))
    }

    @PutMapping("/ai")
    fun setAi(@AuthenticationPrincipal principal: AdminPrincipal?, @RequestBody request: HelperAiKeyRequest): HelperAiStatusDto {
        access.require(principal)
        return keys.set(request, actorOf(principal))
    }

    private fun actorOf(principal: AdminPrincipal?): String = principal?.let { it.name.ifBlank { it.email } }.orEmpty()

    @DeleteMapping("/ai")
    fun disableAi(@AuthenticationPrincipal principal: AdminPrincipal?): HelperAiStatusDto {
        access.require(principal)
        return keys.disable()
    }
}

/**
 * Counts the network and the divisions ahead of the first visitor: the network over eight weeks unpacks a few million
 * product lines. Runs again only when Standard-N brought a new day.
 */
@Component
class HelperWarmup(
    private val reports: HelperReports,
    private val briefs: HelperBriefs,
    @Value("\${app.helper.warmup-enabled:true}") private val enabled: Boolean,
) {
    private val log = LoggerFactory.getLogger(javaClass)
    private var warmedFor: String? = null

    @Scheduled(initialDelayString = "\${app.helper.warmup-initial-delay-ms:600000}", fixedDelayString = "\${app.helper.warmup-delay-ms:1800000}")
    fun warm() {
        if (!enabled) return
        runCatching {
            val people = reports.people()
            val day = people.dataTo ?: return
            if (day == warmedFor) return
            val started = System.currentTimeMillis()
            briefs.brief(HelperRole.director, null, 7, fresh = false)
            reports.report(HelperRole.director, null, 28)
            people.divisions.forEach { briefs.brief(HelperRole.division, it.number.toString(), 7, fresh = false) }
            warmedFor = day
            log.info("helper: warmed for {} in {} ms", day, System.currentTimeMillis() - started)
        }.onFailure { log.warn("helper: warm-up failed: {}", it.message) }
    }
}
