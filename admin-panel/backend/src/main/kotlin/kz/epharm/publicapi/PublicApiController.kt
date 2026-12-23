package kz.epharm.publicapi

import java.time.LocalDate
import kz.epharm.dashboard.dto.SubstitutionPharmacyDto
import kz.epharm.dashboard.service.PharmacyPlaces
import kz.epharm.dashboard.service.ReportGate
import kz.epharm.dashboard.service.SalesReportQuery
import org.springframework.core.io.ClassPathResource
import org.springframework.format.annotation.DateTimeFormat
import org.springframework.http.CacheControl
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

/**
 * The read-only API for dashboards (owner, 14.12.2026: «создать API для Ефарма, чтобы люди могли свои дашборды строить…
 * описать его в виде Swagger»). Aggregates only: sales, promo and tips by day and by place; no phones, IINs or receipts.
 * Every data route needs the key of Settings in `X-Api-Key`; the description and the docs page are open.
 */
@RestController
@RequestMapping("/api/public/v1")
class PublicApiController(
    private val keys: PublicApiKeyService,
    private val salesReportQuery: SalesReportQuery,
    private val salesDaily: PublicSalesDaily,
    private val reportGate: ReportGate,
    private val jdbc: NamedParameterJdbcTemplate,
) {

    @GetMapping("/openapi.json", produces = [MediaType.APPLICATION_JSON_VALUE])
    fun openApi(): ResponseEntity<ByteArray> = resource("public-api/openapi.json", MediaType.APPLICATION_JSON)

    @GetMapping("/docs", produces = [MediaType.TEXT_HTML_VALUE])
    fun docs(): ResponseEntity<ByteArray> = resource("public-api/docs.html", MediaType.TEXT_HTML)

    @GetMapping("/sales/summary")
    fun summary(
        @RequestHeader(KEY_HEADER, required = false) key: String?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
        @RequestParam(required = false, defaultValue = "city") by: SalesGroup,
    ): ResponseEntity<PublicSalesSummaryDto> {
        keys.require(key)
        val report = reportGate.run { salesReportQuery.between(from, to) }
        return noStore(PublicSalesSummary.of(report, by))
    }

    @GetMapping("/sales/daily")
    fun daily(
        @RequestHeader(KEY_HEADER, required = false) key: String?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
        @RequestParam(required = false, defaultValue = "pharmacy") by: DailyGroup,
    ): ResponseEntity<PublicSalesDailyDto> {
        keys.require(key)
        return noStore(reportGate.run { salesDaily.between(from, to, by) })
    }

    @GetMapping("/pharmacies")
    fun pharmacies(@RequestHeader(KEY_HEADER, required = false) key: String?): ResponseEntity<List<SubstitutionPharmacyDto>> {
        keys.require(key)
        val ids = jdbc.query("SELECT id FROM pharmacies") { rs, _ -> rs.getString("id") }.toSet()
        return noStore(PharmacyPlaces.pharmacies(jdbc, ids).map { it.copy(manager = "") })
    }

    private fun <T> noStore(body: T): ResponseEntity<T> =
        ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body)

    private fun resource(path: String, type: MediaType): ResponseEntity<ByteArray> =
        ResponseEntity.ok().contentType(type).cacheControl(CacheControl.noCache())
            .header("X-Content-Type-Options", "nosniff")
            .body(ClassPathResource(path).inputStream.use { it.readAllBytes() })

    companion object {
        const val KEY_HEADER = "X-Api-Key"
    }
}
