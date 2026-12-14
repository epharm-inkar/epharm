package kz.epharm.publicapi

import io.swagger.v3.core.util.Json
import io.swagger.v3.oas.models.OpenAPI
import kz.epharm.dashboard.dto.SalesCellDto
import kz.epharm.dashboard.dto.SalesFiguresDto
import kz.epharm.dashboard.dto.SalesReportDto
import kz.epharm.dashboard.dto.SubstitutionPharmacyDto
import kz.epharm.shared.error.AppException
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.springframework.core.io.ClassPathResource
import kz.epharm.snsales.SnSalesPublicController
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestMapping

class PublicApiContractTest {

    @Test
    fun `growth is to the days before, and there is none from zero`() {
        assertEquals(20.0, PublicSalesSummary.growthPct(12_000, 10_000))
        assertEquals(-50.0, PublicSalesSummary.growthPct(5_000, 10_000))
        assertEquals(0.3, PublicSalesSummary.growthPct(10_033, 10_000))
        assertNull(PublicSalesSummary.growthPct(5_000, 0))
    }

    @Test
    fun `the summary adds pharmacists up by division and names the unknown`() {
        val report = SalesReportDto(
            from = "2026-12-14", to = "2026-12-14", previousFrom = "2026-12-13", previousTo = "2026-12-13",
            missingDays = 0, previousMissingDays = 0,
            cells = listOf(
                SalesCellDto("a", "p1", SalesFiguresDto(amount = 300, promoAmount = 30), SalesFiguresDto(amount = 200, promoAmount = 0)),
                SalesCellDto("", "p2", SalesFiguresDto(amount = 100), SalesFiguresDto(amount = 100)),
                SalesCellDto("b", "p3", SalesFiguresDto(amount = 100), SalesFiguresDto()),
            ),
            daily = emptyList(),
            sellers = emptyList(),
            pharmacies = listOf(
                SubstitutionPharmacyDto("p1", "Аптека 1", "Алматы", 4, ""),
                SubstitutionPharmacyDto("p2", "Аптека 2", "Алматы", 4, ""),
                SubstitutionPharmacyDto("p3", "Аптека 3", "", null, ""),
            ),
        )
        val rows = PublicSalesSummary.of(report, SalesGroup.division).rows
        assertEquals(listOf("Дивизион 4", PublicSalesSummary.UNKNOWN), rows.map { it.name })
        assertEquals(400L, rows[0].amount)
        assertEquals(2, rows[0].pharmacies)
        assertEquals(33.3, rows[0].amountGrowthPct)
        assertNull(rows[0].promoAmountGrowthPct)
        assertEquals(1, PublicSalesSummary.of(report, SalesGroup.total).rows.size)
        assertEquals("", PublicSalesSummary.of(report, SalesGroup.city).rows.last().key)
    }

    @Test
    fun `a key is long, printable ASCII and not one letter repeated`() {
        assertEquals("Abcdefghijklmnop-123456789", PublicApiKeyService.validate("Abcdefghijklmnop-123456789"))
        listOf(null, "", "short", "a".repeat(30), "пароль-на-кириллице-очень-длинный", "with space inside 1234567890ab")
            .forEach { bad -> assertThrows<AppException> { PublicApiKeyService.validate(bad) } }
    }

    @Test
    fun `the description parses as OpenAPI and lists exactly the routes of the controller`() {
        val text = ClassPathResource("public-api/openapi.json").inputStream.use { String(it.readAllBytes(), Charsets.UTF_8) }
        val spec = Json.mapper().readValue(text, OpenAPI::class.java)
        assertEquals("3.0.3", spec.openapi)
        assertNotNull(spec.components.securitySchemes["ApiKey"])
        val base = PublicApiController::class.java.getAnnotation(RequestMapping::class.java).value.single()
        assertEquals("/api/public/v1", base)
        val routes = PublicApiController::class.java.declaredMethods
            .mapNotNull { it.getAnnotation(GetMapping::class.java)?.value?.single() }
            .filter { it != "/openapi.json" && it != "/docs" }
            .toSet()
        // The whole Standard-N sales (INK-527) live under the same base, in their own controller.
        val snBase = SnSalesPublicController::class.java.getAnnotation(RequestMapping::class.java).value.single()
        assertEquals("/api/public/v1/standardn", snBase)
        val snRoutes = SnSalesPublicController::class.java.declaredMethods
            .mapNotNull { it.getAnnotation(GetMapping::class.java)?.value?.single() }
            .map { "/standardn$it" }
            .toSet()
        assertEquals(routes + snRoutes, spec.paths.keys)
        spec.paths.values.forEach { item ->
            item.get.responses.forEach { (_, response) ->
                response.content?.values?.forEach { media ->
                    val ref = media.schema.`$ref` ?: media.schema.items?.`$ref`
                    if (ref != null) assertNotNull(spec.components.schemas[ref.substringAfterLast('/')], ref)
                }
            }
        }
    }
}
