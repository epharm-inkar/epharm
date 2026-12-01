package kz.epharm.dashboard.controller

import kz.epharm.dashboard.dto.DashboardSummaryDto
import kz.epharm.dashboard.dto.RecommendationAnalyticsDto
import kz.epharm.dashboard.service.DashboardService
import kz.epharm.dashboard.service.RecommendationAnalyticsService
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
) {

    /** `from`/`to`: Almaty days, both included (YYYY-MM-DD); without them the last `app.analytics.window-days`. */
    @GetMapping("/summary")
    fun summary(
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
    ): DashboardSummaryDto = dashboardService.summary(from, to)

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
}
