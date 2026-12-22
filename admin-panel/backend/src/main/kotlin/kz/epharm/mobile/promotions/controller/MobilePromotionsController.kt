package kz.epharm.mobile.promotions.controller

import kz.epharm.mobile.promotions.dto.MobilePromotionDto
import kz.epharm.mobile.promotions.service.MobilePromotionsService
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/**
 * Лента промо-товаров для мобильного приложения — главная страница фармацевта и
 * выбор акции при загрузке чека.
 *
 * Только для вошедшего фармацевта (22.12.2026, INK-681): общее правило мобильного API в SecurityConfig.
 * Отдаёт активные промо-кампании из админки, смерженные с живыми данными витрины.
 */
@RestController
@RequestMapping("/api/mobile/promotions")
class MobilePromotionsController(
    private val service: MobilePromotionsService,
) {
    @GetMapping
    fun feed(): List<MobilePromotionDto> = service.activeFeed()
}
