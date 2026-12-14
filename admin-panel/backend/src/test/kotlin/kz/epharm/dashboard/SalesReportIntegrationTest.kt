package kz.epharm.dashboard

import com.fasterxml.jackson.databind.ObjectMapper
import java.sql.Timestamp
import java.time.Instant
import java.time.LocalDate
import kz.epharm.auth.domain.AdminRole
import kz.epharm.auth.domain.AdminUserStatus
import kz.epharm.auth.dto.LoginRequest
import kz.epharm.auth.dto.LoginResponse
import kz.epharm.auth.entity.AdminUserEntity
import kz.epharm.auth.repository.AdminUserRepository
import kz.epharm.dashboard.service.AnalyticsPeriod
import kz.epharm.dashboard.service.PharmacistSalesDaily
import kz.epharm.pharmacies.entity.ChainEntity
import kz.epharm.pharmacies.entity.PharmacyEntity
import kz.epharm.pharmacies.repository.ChainRepository
import kz.epharm.pharmacies.repository.PharmacyRepository
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.http.MediaType
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.test.context.ActiveProfiles
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.content
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import org.springframework.transaction.annotation.Transactional
import org.testcontainers.containers.PostgreSQLContainer
import org.testcontainers.junit.jupiter.Container
import org.testcontainers.junit.jupiter.Testcontainers

/**
 * «Эффективность продаж» (Sasha, 14.12.2026) and the read-only API for dashboards (owner, the same day): one day against
 * the day before, a seller known and unknown, a promo line, a tip sold, a pharmacy with a division and one without.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Testcontainers
@Transactional
class SalesReportIntegrationTest {

    companion object {
        @Container
        @JvmStatic
        val postgres: PostgreSQLContainer<*> = PostgreSQLContainer("postgres:16-alpine")
            .withDatabaseName("epharm_test")
            .withUsername("epharm")
            .withPassword("epharm_test")
            .apply { start() }

        @JvmStatic
        @DynamicPropertySource
        fun props(reg: DynamicPropertyRegistry) {
            reg.add("spring.datasource.url") { postgres.jdbcUrl }
            reg.add("spring.datasource.username") { postgres.username }
            reg.add("spring.datasource.password") { postgres.password }
        }

        const val KEY = "Test-dashboard-key_2026!abcXYZ"
    }

    @Autowired private lateinit var mockMvc: MockMvc
    @Autowired private lateinit var objectMapper: ObjectMapper
    @Autowired private lateinit var jdbc: JdbcTemplate
    @Autowired private lateinit var chains: ChainRepository
    @Autowired private lateinit var pharmacies: PharmacyRepository
    @Autowired private lateinit var admins: AdminUserRepository
    @Autowired private lateinit var passwordEncoder: PasswordEncoder
    @Autowired private lateinit var salesDaily: PharmacistSalesDaily

    private val day: LocalDate = LocalDate.now(AnalyticsPeriod.ALMATY).minusDays(1)
    private lateinit var head: String
    private lateinit var brand: String

    @BeforeEach
    fun seed() {
        listOf(
            "recommendation_events", "pos_sales", "pharmacist_sales_daily", "pharmacist_sales_days", "promo_sales_daily",
            "pharmacy_divisions", "public_api_keys",
        ).forEach { jdbc.update("DELETE FROM $it") }
        jdbc.update("UPDATE promos SET status = 'archived' WHERE status = 'active'")
        jdbc.update(
            "INSERT INTO promos (id, title, status, brand, barcode, barcodes, tiers) VALUES " +
                "('pr_sales_1', 'Promo sales', 'active', 'Brand', '7771', CAST('[\"7771\"]' AS jsonb), CAST('[{\"bonus\": 100}]' AS jsonb))",
        )
        chains.saveAndFlush(ChainEntity(id = "ch_sales", name = "Сеть", color = "#2A2BE2", points = 0))
        pharmacies.saveAndFlush(PharmacyEntity(id = "ph_alm", name = "Аптека Алматы", chainId = "ch_sales", chainName = "Сеть", city = "Алматы"))
        pharmacies.saveAndFlush(PharmacyEntity(id = "ph_ast", name = "Аптека Астана", chainId = "ch_sales", chainName = "Сеть", city = "Астана"))
        jdbc.update("UPDATE pharmacies SET standardn_profile_id = 990101, standardn_profile_source = 'manual' WHERE id = 'ph_alm'")
        jdbc.update("INSERT INTO pharmacy_divisions (standardn_profile_id, division, director) VALUES (990101, 4, 'Директор')")
        jdbc.update(
            "INSERT INTO pharmacists (id, name, iin, phone, pharmacy_id, pharmacy_name, city, tier, status, joined_at) " +
                "VALUES ('sales_anna', 'Анна', '880000000101', '+77000000101', 'ph_alm', 'Аптека Алматы', 'Алматы', 'Silver', 'active', CURRENT_DATE)",
        )
        val noon = day.atTime(12, 0).atZone(AnalyticsPeriod.ALMATY).toInstant()
        val before = noon.minusSeconds(24L * 3600)
        sale("sl_1", "sales_anna", "ph_alm", 5_000, noon, """[{"qty": 2, "barcode": "7771", "name": "Промо", "total": 3000}, {"qty": 1, "barcode": "1", "name": "Другой", "total": 2000}]""")
        sale("sl_2", "", "ph_alm", 900, noon, """[{"qty": 1, "barcode": "7771", "name": "Промо", "total": 900}]""")
        sale("sl_3", "", "ph_ast", 2_000, noon, """[{"qty": 1, "barcode": "1", "name": "Другой", "total": 2000}]""")
        sale("sl_4", "sales_anna", "ph_alm", 2_500, before, """[{"qty": 1, "barcode": "7771", "name": "Промо", "total": 1500}, {"qty": 1, "barcode": "1", "name": "Другой", "total": 1000}]""")
        // One tip sold (1 500 by the offer price) and one only shown.
        tip("tp_1", noon, sold = true)
        tip("tp_2", noon, sold = false)
        salesDaily.compute(day, "k")
        salesDaily.compute(day.minusDays(1), "k")

        head = bearer("head@epharm.kz", AdminRole.HQ_HEAD)
        brand = bearer("brand@epharm.kz", AdminRole.BRAND_MANAGER)
    }

    @Test
    fun `sales report gives each pharmacist in each pharmacy the day and the day before`() {
        val anna = "$.cells[?(@.sellerId == 'sales_anna' && @.pharmacyId == 'ph_alm')]"
        val unknown = "$.cells[?(@.sellerId == '' && @.pharmacyId == 'ph_alm')]"
        mockMvc.perform(get("/api/admin/dashboard/sales").header("Authorization", brand).param("from", "$day").param("to", "$day"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.previousFrom").value(day.minusDays(1).toString()))
            .andExpect(jsonPath("$.previousTo").value(day.minusDays(1).toString()))
            .andExpect(jsonPath("$.missingDays").value(0))
            .andExpect(jsonPath("$.previousMissingDays").value(0))
            .andExpect(jsonPath("$anna.now.receipts").value(1))
            .andExpect(jsonPath("$anna.now.amount").value(5_000))
            .andExpect(jsonPath("$anna.now.promoAmount").value(3_000))
            .andExpect(jsonPath("$anna.now.tipSold").value(1))
            .andExpect(jsonPath("$anna.now.tipAmount").value(1_500))
            .andExpect(jsonPath("$anna.before.amount").value(2_500))
            .andExpect(jsonPath("$anna.before.promoAmount").value(1_500))
            // Promo of a receipt without a seller is the rest of the pharmacy's promo.
            .andExpect(jsonPath("$unknown.now.amount").value(900))
            .andExpect(jsonPath("$unknown.now.promoAmount").value(900))
            .andExpect(jsonPath("$.cells.length()").value(3))
            .andExpect(jsonPath("$.daily.length()").value(1))
            .andExpect(jsonPath("$.daily[0].amount").value(7_900))
            .andExpect(jsonPath("$.daily[0].promoAmount").value(3_900))
            .andExpect(jsonPath("$.daily[0].tipAmount").value(1_500))
            .andExpect(jsonPath("$.pharmacies[?(@.id == 'ph_alm')].division").value(4))
            .andExpect(jsonPath("$.sellers[0].name").value("Анна"))
        mockMvc.perform(get("/api/admin/dashboard/sales")).andExpect(status().isUnauthorized)
    }

    @Test
    fun `the API is off until a key is set and answers only to that key`() {
        val summary = get("/api/public/v1/sales/summary").param("from", "$day").param("to", "$day")
        mockMvc.perform(summary).andExpect(status().isServiceUnavailable)
            .andExpect(jsonPath("$.code").value("PUBLIC_API_DISABLED"))
        mockMvc.perform(get("/api/admin/public-api/key").header("Authorization", head))
            .andExpect(status().isOk).andExpect(jsonPath("$.enabled").value(false))

        // Only the head of HQ sets it, and a short or Cyrillic key is refused.
        mockMvc.perform(putKey(brand, KEY)).andExpect(status().isForbidden)
        mockMvc.perform(putKey(head, "short-key-123")).andExpect(status().isBadRequest)
        mockMvc.perform(putKey(head, "ключ-на-кириллице-длинный-12345")).andExpect(status().isBadRequest)
        val saved = mockMvc.perform(putKey(head, KEY)).andExpect(status().isOk)
            .andExpect(jsonPath("$.enabled").value(true))
            .andExpect(jsonPath("$.keyEnding").value("cXYZ"))
            .andReturn().response.contentAsString
        assertFalse(saved.contains(KEY))
        assertFalse(jdbc.queryForObject("SELECT key_sha256 FROM public_api_keys", String::class.java).orEmpty().contains(KEY))

        mockMvc.perform(summary).andExpect(status().isUnauthorized)
        mockMvc.perform(get("/api/public/v1/sales/summary").header("X-Api-Key", "$KEY-wrong")).andExpect(status().isUnauthorized)
        mockMvc.perform(get("/api/public/v1/sales/summary").header("X-Api-Key", KEY).param("from", "$day").param("to", "$day"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.groupBy").value("city"))
            .andExpect(jsonPath("$.rows[0].name").value("Алматы"))
            .andExpect(jsonPath("$.rows[0].amount").value(5_900))
            .andExpect(jsonPath("$.rows[0].amountBefore").value(2_500))
            .andExpect(jsonPath("$.rows[0].amountGrowthPct").value(136.0))
            .andExpect(jsonPath("$.rows[0].promoAmountGrowthPct").value(160.0))
            .andExpect(jsonPath("$.rows[0].tipAmountGrowthPct").doesNotExist())
            .andExpect(jsonPath("$.rows[1].name").value("Астана"))
        mockMvc.perform(
            get("/api/public/v1/sales/summary").header("X-Api-Key", KEY).param("from", "$day").param("to", "$day")
                .param("by", "division"),
        ).andExpect(jsonPath("$.rows[?(@.key == '4')].name").value("Дивизион 4"))
            .andExpect(jsonPath("$.rows[?(@.key == '')].name").value("Не определено"))
        mockMvc.perform(get("/api/public/v1/sales/daily").header("X-Api-Key", KEY).param("from", "$day").param("to", "$day"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.rows.length()").value(2))
            .andExpect(jsonPath("$.rows[?(@.pharmacyId == 'ph_alm')].promoAmount").value(3_900))
            .andExpect(jsonPath("$.rows[?(@.pharmacyId == 'ph_alm')].tipAmount").value(1_500))
            .andExpect(jsonPath("$.rows[?(@.pharmacyId == 'ph_alm')].division").value(4))
        mockMvc.perform(
            get("/api/public/v1/sales/daily").header("X-Api-Key", KEY).param("by", "pharmacist")
                .param("from", "$day").param("to", "$day"),
        ).andExpect(jsonPath("$.rows[?(@.pharmacistId == 'sales_anna')].pharmacistName").value("Анна"))
        mockMvc.perform(
            get("/api/public/v1/sales/daily").header("X-Api-Key", KEY).param("by", "pharmacist")
                .param("from", day.minusDays(120).toString()).param("to", "$day"),
        ).andExpect(status().isBadRequest)
        mockMvc.perform(get("/api/public/v1/pharmacies").header("X-Api-Key", KEY))
            .andExpect(status().isOk).andExpect(jsonPath("$[?(@.id == 'ph_alm')].city").value("Алматы"))

        mockMvc.perform(delete("/api/admin/public-api/key").header("Authorization", head))
            .andExpect(status().isOk).andExpect(jsonPath("$.enabled").value(false))
        mockMvc.perform(get("/api/public/v1/pharmacies").header("X-Api-Key", KEY)).andExpect(status().isServiceUnavailable)
    }

    @Test
    fun `the description and its docs page are open without a key`() {
        mockMvc.perform(get("/api/public/v1/openapi.json"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.openapi").value("3.0.3"))
            .andExpect(jsonPath("$.components.securitySchemes.ApiKey.name").value("X-Api-Key"))
        mockMvc.perform(get("/api/public/v1/docs"))
            .andExpect(status().isOk)
            .andExpect(content().contentTypeCompatibleWith(MediaType.TEXT_HTML))
    }

    private fun putKey(bearer: String, key: String) =
        put("/api/admin/public-api/key").header("Authorization", bearer)
            .contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(mapOf("key" to key)))

    private fun sale(id: String, seller: String, pharmacy: String, total: Long, at: Instant, items: String) {
        jdbc.update(
            "INSERT INTO pos_sales (id, pharmacist_id, pharmacy_id, total_amount, items, printed_at, pharmacist_source) " +
                "VALUES (?, ?, ?, ?, CAST(? AS jsonb), ?, 'posm_internal')",
            id, seller, pharmacy, total, items, Timestamp.from(at),
        )
    }

    private fun tip(id: String, at: Instant, sold: Boolean) {
        jdbc.update(
            "INSERT INTO recommendation_events(id, session_id, pharmacist_id, pharmacy_id, rule_id, kind, recommend_sku, " +
                "recommend_name, expected_amount, bonus, outcome, shown_at, sold_at) " +
                "VALUES (?, ?, 'sales_anna', 'ph_alm', 'r_sales', 'substitution', 'p_sales', 'Промо', 1500, 100, 'shown', ?, ?)",
            id, "ses_$id", Timestamp.from(at), if (sold) Timestamp.from(at.plusSeconds(60)) else null,
        )
    }

    private fun bearer(email: String, role: AdminRole): String {
        admins.save(
            AdminUserEntity(email = email, passwordHash = passwordEncoder.encode("pass-2026"), name = email, company = "ИНКАР")
                .also { it.role = role; it.status = AdminUserStatus.ACTIVE },
        )
        val result = mockMvc.perform(
            post("/api/admin/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(LoginRequest(email = email, password = "pass-2026"))),
        ).andExpect(status().isOk).andReturn()
        return "Bearer " + objectMapper.readValue(result.response.contentAsString, LoginResponse::class.java).tokens.accessToken
    }
}
