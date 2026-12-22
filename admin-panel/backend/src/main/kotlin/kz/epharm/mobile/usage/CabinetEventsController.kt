package kz.epharm.mobile.usage

import kz.epharm.mobile.auth.security.PharmacistPrincipal
import org.springframework.http.HttpStatus
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

/** The cabinet tells which screens the signed-in pharmacist opened; always 204, the page never waits for it. */
@RestController
@RequestMapping("/api/mobile/me/cabinet-events")
class CabinetEventsController(private val events: CabinetEvents) {
    @PostMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun record(@AuthenticationPrincipal principal: PharmacistPrincipal, @RequestBody body: CabinetEventsRequest) {
        events.record(principal.pharmacistId, body)
    }
}
