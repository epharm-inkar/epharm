package kz.epharm.training.partner

import jakarta.validation.Valid
import java.util.UUID
import kz.epharm.auth.security.AdminPrincipal
import org.springframework.security.access.prepost.PreAuthorize
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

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
