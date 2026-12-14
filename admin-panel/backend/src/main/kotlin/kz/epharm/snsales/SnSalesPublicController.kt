package kz.epharm.snsales

import java.time.LocalDate
import kz.epharm.dashboard.service.ReportGate
import kz.epharm.publicapi.PublicApiController.Companion.KEY_HEADER
import kz.epharm.publicapi.PublicApiKeyService
import org.springframework.format.annotation.DateTimeFormat
import org.springframework.http.CacheControl
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

/**
 * The whole sales of every INKAR pharmacy from Standard-N, for dashboards (INK-527, owner 14.12.2026: «чтобы апи было
 * прямо полноценным, стопроцентным»). Same key as the rest of `/api/public/v1`; flat rows a BI tool reads as a table.
 */
@RestController
@RequestMapping("/api/public/v1/standardn")
class SnSalesPublicController(
    private val keys: PublicApiKeyService,
    private val query: SnSalesQuery,
    private val reportGate: ReportGate,
) {
    @GetMapping("/days")
    fun days(@RequestHeader(KEY_HEADER, required = false) key: String?): ResponseEntity<SnHeldDto> {
        keys.require(key)
        return noStore(query.held())
    }

    @GetMapping("/sales")
    fun sales(
        @RequestHeader(KEY_HEADER, required = false) key: String?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
        @RequestParam(required = false) by: String?,
        @RequestParam(required = false, defaultValue = "10000") limit: Int,
        @RequestParam(required = false, defaultValue = "0") offset: Int,
    ): ResponseEntity<SnRowsDto> {
        keys.require(key)
        val dims = SnDim.parse(by, listOf(SnDim.supplier))
        return noStore(reportGate.run { query.sales(from, to, dims, limit(limit), offset.coerceAtLeast(0)) })
    }

    @GetMapping("/totals")
    fun totals(
        @RequestHeader(KEY_HEADER, required = false) key: String?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
        @RequestParam(required = false) by: String?,
    ): ResponseEntity<SnRowsDto> {
        keys.require(key)
        val dims = SnDim.parse(by, listOf(SnDim.day))
        return noStore(reportGate.run { query.totals(from, to, dims) })
    }

    @GetMapping("/sellers")
    fun sellers(
        @RequestHeader(KEY_HEADER, required = false) key: String?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
        @RequestParam(required = false, defaultValue = "false") daily: Boolean,
        @RequestParam(required = false, defaultValue = "10000") limit: Int,
        @RequestParam(required = false, defaultValue = "0") offset: Int,
    ): ResponseEntity<SnRowsDto> {
        keys.require(key)
        return noStore(reportGate.run { query.sellers(from, to, daily, limit(limit), offset.coerceAtLeast(0)) })
    }

    @GetMapping("/products")
    fun products(
        @RequestHeader(KEY_HEADER, required = false) key: String?,
        @RequestParam(required = false, defaultValue = "50000") limit: Int,
        @RequestParam(required = false, defaultValue = "0") offset: Int,
    ): ResponseEntity<List<Map<String, Any?>>> {
        keys.require(key)
        return noStore(query.products(limit(limit), offset.coerceAtLeast(0)))
    }

    @GetMapping("/suppliers")
    fun suppliers(@RequestHeader(KEY_HEADER, required = false) key: String?): ResponseEntity<List<Map<String, Any?>>> {
        keys.require(key)
        return noStore(query.suppliers())
    }

    private fun limit(asked: Int) = asked.coerceIn(1, SnSalesQuery.MAX_LIMIT)

    private fun <T> noStore(body: T): ResponseEntity<T> =
        ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body)
}
