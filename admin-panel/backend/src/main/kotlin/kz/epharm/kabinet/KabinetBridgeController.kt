package kz.epharm.kabinet

import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/** The WhatsApp service and the site's bot, on another server; each request shows the key (X-Api-Key). */
@RestController
@RequestMapping("/api/kabinet/bridge")
class KabinetBridgeController(private val settings: KabinetSettings, private val notices: KabinetNotices, private val rescues: KabinetRescues) {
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

    @PostMapping("/rescues")
    fun rescue(@RequestHeader(KEY, required = false) key: String?, @RequestBody request: KabinetBridgeRescueRequest): ResponseEntity<Unit> {
        settings.requireBridge(key)
        rescues.save(request)
        return ResponseEntity.noContent().build()
    }

    private companion object {
        const val KEY = "X-Api-Key"
    }
}
