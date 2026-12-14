package kz.epharm.publicapi

import kz.epharm.auth.security.AdminPrincipal
import org.springframework.security.access.prepost.PreAuthorize
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/** Settings → «API для дашбордов»: the head of HQ sets, replaces or switches off the key; nobody can read it back. */
@RestController
@RequestMapping("/api/admin/public-api/key")
@PreAuthorize("hasAnyRole('SYSTEM_ADMIN','HQ_HEAD')")
class PublicApiKeyAdminController(private val keys: PublicApiKeyService) {

    @GetMapping
    fun status(): PublicApiKeyStatusDto = keys.status()

    @PutMapping
    fun set(
        @RequestBody request: PublicApiKeyRequest,
        @AuthenticationPrincipal actor: AdminPrincipal,
    ): PublicApiKeyStatusDto = keys.set(request.key, actor.name.ifBlank { actor.email })

    @DeleteMapping
    fun disable(@AuthenticationPrincipal actor: AdminPrincipal): PublicApiKeyStatusDto =
        keys.disable(actor.name.ifBlank { actor.email })
}
