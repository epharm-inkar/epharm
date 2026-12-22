package kz.epharm.dashboard.controller

import kz.epharm.dashboard.dto.CabinetUsageDto
import kz.epharm.dashboard.dto.DashboardSummaryDto
import kz.epharm.dashboard.dto.PharmacistEventsDto
import kz.epharm.dashboard.dto.PharmacistReportDto
import kz.epharm.dashboard.dto.PromoProductsReportDto
import kz.epharm.dashboard.dto.RecommendationAnalyticsDto
import kz.epharm.dashboard.dto.SalesReportDto
import kz.epharm.dashboard.dto.SubstitutionSellersDto
import kz.epharm.dashboard.dto.TillPresenceDto
import kz.epharm.dashboard.service.CabinetUsageQuery
import kz.epharm.dashboard.service.DashboardService
import kz.epharm.dashboard.service.PharmacistEventKind
import kz.epharm.dashboard.service.PharmacistEventsQuery
import kz.epharm.dashboard.service.PharmacistReportQuery
import kz.epharm.dashboard.service.PharmacistReportWorkbook
import kz.epharm.dashboard.service.PromoProductsReportQuery
import kz.epharm.dashboard.service.RecommendationAnalyticsService
import kz.epharm.dashboard.service.ReportGate
import kz.epharm.dashboard.service.SalesReportQuery
import kz.epharm.dashboard.service.SubstitutionSellersQuery
import kz.epharm.dashboard.service.TillPresenceQuery
import kz.epharm.auth.security.AdminPrincipal
import kz.epharm.reporting.xlsx.ReportWorkbook
import org.slf4j.LoggerFactory
import org.springframework.http.HttpHeaders
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import org.springframework.format.annotation.DateTimeFormat
import java.time.LocalDate

@RestController
@RequestMapping("/api/admin/dashboard")
class DashboardController(
    private val dashboardService: DashboardService,
    private val recommendationAnalyticsService: RecommendationAnalyticsService,
    private val tillPresenceQuery: TillPresenceQuery,
    private val substitutionSellersQuery: SubstitutionSellersQuery,
    private val pharmacistReportQuery: PharmacistReportQuery,
    private val pharmacistEventsQuery: PharmacistEventsQuery,
    private val promoProductsReportQuery: PromoProductsReportQuery,
    private val reportGate: ReportGate,
    private val salesReportQuery: SalesReportQuery,
    private val cabinetUsageQuery: CabinetUsageQuery,
) {

    /** `from`/`to`: Almaty days, both included (YYYY-MM-DD); without them the last `app.analytics.window-days`. */
    @GetMapping("/summary")
    fun summary(
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
    ): DashboardSummaryDto = dashboardService.summary(from, to)

    /** Tills with ePharm online: now and by Almaty day, for the same period as the rest of the page. */
    @GetMapping("/tills")
    fun tills(
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
    ): TillPresenceDto = tillPresenceQuery.between(from, to)

    /** The /learn cabinet: visitors by day, sections, source, device and errors on their screens; the page period. */
    @GetMapping("/cabinet")
    fun cabinet(
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
    ): CabinetUsageDto = cabinetUsageQuery.between(from, to)

    /** Substitution tips by pharmacist and pharmacy (city, division): shown, done, for how much; the page period. */
    @GetMapping("/substitutions")
    fun substitutions(
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
    ): SubstitutionSellersDto = substitutionSellersQuery.between(from, to)

    /** The report by pharmacist: active days, sales, promo sales, tips shown and accepted; the same period rule. */
    @GetMapping("/pharmacist-report")
    fun pharmacistReport(
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
    ): PharmacistReportDto = reportGate.run { pharmacistReportQuery.between(from, to) }

    /** The report by promo product (Sasha, 05.12.2026): sales, the trend and each substitution and cross-sell of it. */
    @GetMapping("/promo-products")
    fun promoProducts(
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
    ): PromoProductsReportDto = reportGate.run { promoProductsReportQuery.between(from, to) }

    /** «Эффективность продаж» (Sasha, 14.12.2026): sales, promo and promo by tips with the days before, by place. */
    @GetMapping("/sales")
    fun sales(
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
    ): SalesReportDto = reportGate.run { salesReportQuery.between(from, to) }

    /** Each tip and each receipt behind one row of the report, the newest first. */
    @GetMapping("/pharmacist-report/events")
    fun pharmacistEvents(
        @RequestParam pharmacistId: String,
        @RequestParam(required = false, defaultValue = "all") kind: PharmacistEventKind,
        @RequestParam(required = false, defaultValue = "0") page: Int,
        @RequestParam(required = false, defaultValue = "20") size: Int,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
    ): PharmacistEventsDto = reportGate.run { pharmacistEventsQuery.page(pharmacistId, from, to, kind, page, size) }

    /** The same report as Excel (Sasha, 04.12.2026): who can open the report can take it with him. */
    @GetMapping("/pharmacist-report.xlsx", produces = ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"])
    fun pharmacistReportXlsx(
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
        @AuthenticationPrincipal actor: AdminPrincipal,
    ): ResponseEntity<ByteArray> {
        val report = reportGate.run { pharmacistReportQuery.between(from, to) }
        val bytes = PharmacistReportWorkbook.render(report)
        // Metadata only, as every export: no names or figures.
        log.info("report_export actor={} report=pharmacist_report rows={} bytes={} from={} to={}",
            actor.userId, report.rows.size, bytes.size, report.from, report.to)
        return ResponseEntity.ok().contentType(MediaType.parseMediaType(ReportWorkbook.MIME))
            .header(HttpHeaders.CACHE_CONTROL, "no-store")
            .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"${PharmacistReportWorkbook.filename(report)}\"")
            .header("X-Content-Type-Options", "nosniff").body(bytes)
    }

    /**
     * Аналитика «Показано рекомендаций» (Задача 1 + 1.2): конверсия показ→продажа, время до
     * продажи и постраничный журнал показов/продаж. `limit` оставлен как совместимый alias
     * размера первой страницы для старых интеграций.
     */
    @GetMapping("/recommendations")
    fun recommendations(
        @RequestParam(required = false, defaultValue = "0") page: Int,
        @RequestParam(required = false, defaultValue = "50") size: Int,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
    ): RecommendationAnalyticsDto = recommendationAnalyticsService.analytics(page, limit ?: size, from, to)

    private val log = LoggerFactory.getLogger(javaClass)
}
