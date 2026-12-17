package kz.epharm.helper

import com.fasterxml.jackson.databind.ObjectMapper
import java.sql.Date
import java.time.LocalDate
import kz.epharm.auth.domain.AdminRole
import kz.epharm.auth.domain.AdminUserStatus
import kz.epharm.auth.dto.LoginRequest
import kz.epharm.auth.dto.LoginResponse
import kz.epharm.auth.entity.AdminUserEntity
import kz.epharm.auth.repository.AdminUserRepository
import kz.epharm.dashboard.service.AnalyticsPeriod
import org.hamcrest.Matchers.hasItem
import org.hamcrest.Matchers.not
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
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import org.springframework.transaction.annotation.Transactional
import org.testcontainers.containers.PostgreSQLContainer
import org.testcontainers.junit.jupiter.Container
import org.testcontainers.junit.jupiter.Testcontainers

/**
 * The assistant (INK-542) on four pharmacies and 28 days of Standard-N sales: two periods of 7 days, a product that grew,
 * one most of the network sells and one pharmacy does not, one a pharmacy stopped selling, a promo product, a complaint.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Testcontainers
@Transactional
class HelperIntegrationTest {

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

        const val PARA = 9_901
        const val NURO = 9_902
        const val AQUA = 9_903
        val PHARMACIES = listOf(990_301L, 990_302L, 990_303L, 990_304L)
    }

    @Autowired private lateinit var mockMvc: MockMvc
    @Autowired private lateinit var objectMapper: ObjectMapper
    @Autowired private lateinit var jdbc: JdbcTemplate
    @Autowired private lateinit var admins: AdminUserRepository
    @Autowired private lateinit var passwordEncoder: PasswordEncoder

    private val yesterday: LocalDate = LocalDate.now(AnalyticsPeriod.ALMATY).minusDays(1)
    private lateinit var head: String
    private lateinit var other: String

    @BeforeEach
    fun seed() {
        listOf(
            "sn_stock", "sn_sales_day", "sn_sales_days", "sn_sales_sellers", "sn_products", "sn_suppliers", "sn_profiles",
            "pharmacy_divisions", "pharmacy_managers", "helper_briefs", "helper_ai_settings",
        ).forEach { jdbc.update("DELETE FROM $it") }
        jdbc.update("UPDATE promos SET status = 'archived' WHERE status = 'active'")
        jdbc.update(
            "INSERT INTO promos (id, title, status, brand, barcode, barcodes, tiers) VALUES " +
                "('pr_helper', 'Нурофен 200 мг №24', 'active', 'Reckitt', '', CAST('[]' AS jsonb), CAST('[{\"bonus\": 100}]' AS jsonb))",
        )
        jdbc.update("INSERT INTO sn_suppliers (id, name) VALUES (9901, 'ИНКАР')")
        jdbc.update("INSERT INTO sn_products (id, ware_uuid, name, manufacturer) VALUES (?, 'W-H-PARA', 'Парацетамол 500 мг №10', 'Химфарм')", PARA)
        jdbc.update("INSERT INTO sn_products (id, ware_uuid, name, manufacturer) VALUES (?, 'W-H-NURO', 'Нурофен 200 мг №24', 'Reckitt')", NURO)
        jdbc.update("INSERT INTO sn_products (id, ware_uuid, name, manufacturer) VALUES (?, 'W-H-AQUA', 'Аквалор Горло', 'Аквалор')", AQUA)
        PHARMACIES.forEachIndexed { i, profile ->
            jdbc.update("INSERT INTO sn_profiles (id, caption, city) VALUES (?, ?, ?)", profile, "Аптека ${i + 1}", if (i == 3) "2001" else "Павлодар")
        }
        jdbc.update("INSERT INTO pharmacy_divisions (standardn_profile_id, division, director) VALUES (990301, 9, 'Шкурат Юлия'), (990302, 9, 'Шкурат Юлия')")
        jdbc.update(
            "INSERT INTO pharmacy_managers (standardn_profile_id, manager, category) VALUES " +
                "(990301, 'Эрлих Х. Ю.', 'A+'), (990302, 'Эрлих Х. Ю.', 'B'), (990303, 'Павлюк И. И.', 'A'), (990304, 'Павлюк И. И.', 'B')",
        )
        for (back in 0L until 28L) {
            val day = yesterday.minusDays(back)
            jdbc.update("INSERT INTO sn_sales_days (day, read_at, receipts, final) VALUES (?, now(), 40, true)", Date.valueOf(day))
            PHARMACIES.forEach { profile ->
                // Paracetamol: 1 000 a day everywhere; 3 000 a day in 990301 in the last week (it grew).
                val lines = mutableListOf(PARA to if (profile == 990_301L && back < 7) 300_000L else 100_000L)
                // Nurofen (promo): everywhere but 990304, which never sells it: a gap.
                if (profile != 990_304L) lines += NURO to 50_000L
                // Aqualor: everywhere, but 990302 sold none in the last week: stopped.
                if (!(profile == 990_302L && back < 7)) lines += AQUA to 20_000L
                sale(day, profile, lines)
            }
        }
        jdbc.update(
            "INSERT INTO helper_signals (id, source, standardn_profile_id, place, received_at, topic, text) VALUES " +
                "('sig-test-301', 'site', 990301, 'Павлодар, Горького 29', now(), 'Выдали не тот товар', 'Выдали № 30 вместо № 100')",
        )
        // Today is still being read (not final): the report must end yesterday, not set half a day against a whole one.
        val today = yesterday.plusDays(1)
        jdbc.update("INSERT INTO sn_sales_days (day, read_at, receipts, final) VALUES (?, now(), 3, false)", Date.valueOf(today))
        PHARMACIES.forEach { profile -> sale(today, profile, listOf(PARA to 1_000L)) }
        // Stock now: paracetamol in 990301 (5 packs) and 990302 (2.5); Aqualor only in 990301 (it stopped selling in 990302).
        jdbc.update("INSERT INTO sn_stock (profile_id, product_ids, qty_milli, read_at) VALUES (990301, ?::int[], '{5000,1000}', now())", "{$PARA,$AQUA}")
        jdbc.update("INSERT INTO sn_stock (profile_id, product_ids, qty_milli, read_at) VALUES (990302, ?::int[], '{2500}', now())", "{$PARA}")
        head = bearer("helper-head@epharm.test", AdminRole.HQ_HEAD)
        other = bearer("helper-other@epharm.test", AdminRole.HQ_HEAD)
    }

    @Test
    fun `only the allowed account sees the assistant`() {
        mockMvc.perform(get("/api/admin/helper/access").header("Authorization", head))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.allowed").value(true))
            .andExpect(jsonPath("$.ai.connected").value(false))
        mockMvc.perform(get("/api/admin/helper/access").header("Authorization", other))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.allowed").value(false))
        mockMvc.perform(get("/api/admin/helper/report").header("Authorization", other)).andExpect(status().isForbidden)
        mockMvc.perform(get("/api/admin/helper/people").header("Authorization", other)).andExpect(status().isForbidden)
        mockMvc.perform(get("/api/admin/helper/report")).andExpect(status().is4xxClientError)
    }

    @Test
    fun `people lists divisions with their head and managers with their pharmacies`() {
        mockMvc.perform(get("/api/admin/helper/people").header("Authorization", head))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.divisions[0].number").value(9))
            .andExpect(jsonPath("$.divisions[0].director").value("Шкурат Юлия"))
            .andExpect(jsonPath("$.divisions[0].pharmacies").value(2))
            .andExpect(jsonPath("$.managers[?(@.name == 'Эрлих Х. Ю.')].pharmacies").value(hasItem(2)))
            .andExpect(jsonPath("$.dataTo").value(yesterday.toString()))
    }

    @Test
    fun `the network report compares the week with the week before`() {
        mockMvc.perform(get("/api/admin/helper/report").header("Authorization", head).param("days", "7"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.scope.title").value("Вся сеть"))
            .andExpect(jsonPath("$.complete").value(true))
            .andExpect(jsonPath("$.to").value(yesterday.toString()))
            .andExpect(jsonPath("$.pharmacies.length()").value(4))
            // Now: 4 x 1 000 paracetamol + 2 000 more in 990301, 3 x 500 nurofen, 3 x 200 + 200... per day.
            .andExpect(jsonPath("$.pharmacies[0].profileId").value(990301))
            .andExpect(jsonPath("$.pharmacies[0].figures.amount").value(7 * (3_000 + 500 + 200)))
            .andExpect(jsonPath("$.pharmacies[0].figures.amountBefore").value(7 * (1_000 + 500 + 200)))
            .andExpect(jsonPath("$.pharmacies[0].figures.promoAmount").value(7 * 500))
            .andExpect(jsonPath("$.pharmacies[?(@.profileId == 990304)].city").value(hasItem("")))
            .andExpect(jsonPath("$.risers[0].productId").value(PARA))
            .andExpect(jsonPath("$.fallers[0].productId").value(AQUA))
            .andExpect(jsonPath("$.promoProducts[0].productId").value(NURO))
            .andExpect(jsonPath("$.promoProducts[0].promo").value(true))
            .andExpect(jsonPath("$.gaps.missing[0].productId").value(NURO))
            .andExpect(jsonPath("$.gaps.missing[0].where[0]").value("990304"))
            .andExpect(jsonPath("$.gaps.missing[0].weeklyPerPharmacy").value(3_500))
            .andExpect(jsonPath("$.gaps.stopped[0].productId").value(AQUA))
            .andExpect(jsonPath("$.gaps.stopped[0].where[0]").value("990302"))
            .andExpect(jsonPath("$.signals[0].id").value("sig-test-301"))
            .andExpect(jsonPath("$.pharmacies[0].openSignals").value(1))
    }

    @Test
    fun `movers say in how many pharmacies they are in stock`() {
        mockMvc.perform(get("/api/admin/helper/report").header("Authorization", head).param("days", "7"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.stockReadAt").isNotEmpty)
            .andExpect(jsonPath("$.risers[0].productId").value(PARA))
            .andExpect(jsonPath("$.risers[0].stockPharmacies").value(2))
            .andExpect(jsonPath("$.fallers[0].productId").value(AQUA))
            .andExpect(jsonPath("$.fallers[0].stockPharmacies").value(1))
    }

    @Test
    fun `a product shows every pharmacy with its stock and last sale`() {
        mockMvc.perform(
            get("/api/admin/helper/product").header("Authorization", head)
                .param("role", "division").param("id", "9").param("days", "7").param("product", AQUA.toString()),
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.name").value("Аквалор Горло"))
            .andExpect(jsonPath("$.pharmacies.length()").value(2))
            // 990302 sold nothing this week and holds none: it is first (the biggest fall) and its last sale is a week ago.
            .andExpect(jsonPath("$.pharmacies[0].profileId").value(990302))
            .andExpect(jsonPath("$.pharmacies[0].stock").value(0.0))
            .andExpect(jsonPath("$.pharmacies[0].lastSale").value(yesterday.minusDays(7).toString()))
            .andExpect(jsonPath("$.pharmacies[0].amount").value(0))
            .andExpect(jsonPath("$.pharmacies[0].amountBefore").value(7 * 200))
            .andExpect(jsonPath("$.pharmacies[1].stock").value(1.0))
            .andExpect(jsonPath("$.pharmacies[1].lastSale").value(yesterday.toString()))
            .andExpect(jsonPath("$.amountBefore").value(2 * 7 * 200))
        // Paracetamol sold today too (the day still being read): the last sale is today.
        mockMvc.perform(
            get("/api/admin/helper/product").header("Authorization", head).param("days", "7").param("product", PARA.toString()),
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.pharmacies.length()").value(4))
            .andExpect(jsonPath("$.pharmacies[?(@.profileId == 990302)].stock").value(hasItem(2.5)))
            .andExpect(jsonPath("$.pharmacies[0].lastSale").value(yesterday.plusDays(1).toString()))
        mockMvc.perform(get("/api/admin/helper/product").header("Authorization", head).param("product", "1"))
            .andExpect(status().isNotFound)
        mockMvc.perform(get("/api/admin/helper/product").header("Authorization", other).param("product", AQUA.toString()))
            .andExpect(status().isForbidden)
    }

    @Test
    fun `a manager sees only the pharmacies they run`() {
        mockMvc.perform(
            get("/api/admin/helper/report").header("Authorization", head).param("role", "manager").param("id", "Павлюк И. И."),
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.scope.pharmacies").value(2))
            .andExpect(jsonPath("$.pharmacies[*].profileId").value(not(hasItem(990301))))
            .andExpect(jsonPath("$.signals.length()").value(0))
        mockMvc.perform(get("/api/admin/helper/report").header("Authorization", head).param("role", "division").param("id", "8"))
            .andExpect(status().isNotFound)
        mockMvc.perform(get("/api/admin/helper/report").header("Authorization", head).param("days", "5"))
            .andExpect(status().isBadRequest)
    }

    @Test
    fun `without an AI key the rules write the findings`() {
        mockMvc.perform(get("/api/admin/helper/brief").header("Authorization", head).param("role", "division").param("id", "9"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.engine").value("rules"))
            .andExpect(jsonPath("$.findings.length()").value(org.hamcrest.Matchers.greaterThanOrEqualTo(2)))
            .andExpect(jsonPath("$.findings[*].kind").value(hasItem("signal")))
    }

    @Test
    fun `a complaint is resolved only with a note of what was done`() {
        val body = { status: String, note: String? -> objectMapper.writeValueAsString(mapOf("status" to status, "note" to note)) }
        mockMvc.perform(
            patch("/api/admin/helper/signals/sig-test-301").header("Authorization", head)
                .contentType(MediaType.APPLICATION_JSON).content(body("resolved", "")),
        ).andExpect(status().isBadRequest)
        mockMvc.perform(
            patch("/api/admin/helper/signals/sig-test-301").header("Authorization", other)
                .contentType(MediaType.APPLICATION_JSON).content(body("resolved", "Заменили")),
        ).andExpect(status().isForbidden)
        mockMvc.perform(
            patch("/api/admin/helper/signals/sig-test-301").header("Authorization", head)
                .contentType(MediaType.APPLICATION_JSON).content(body("resolved", "Позвонили, заменили на № 100")),
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.status").value("resolved"))
            .andExpect(jsonPath("$.resolution").value("Позвонили, заменили на № 100"))
            .andExpect(jsonPath("$.history.length()").value(1))
        mockMvc.perform(get("/api/admin/helper/report").header("Authorization", head).param("role", "pharmacy").param("id", "990301"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.signals[0].status").value("resolved"))
            .andExpect(jsonPath("$.pharmacies[0].openSignals").value(0))
    }

    private fun sale(day: LocalDate, profile: Long, lines: List<Pair<Int, Long>>) {
        fun arr(values: List<Any>) = values.joinToString(",", "{", "}")
        jdbc.update(
            "INSERT INTO sn_sales_day (day, profile_id, receipts, amount_tiyn, returns, returns_tiyn, product_ids, supplier_ids, lines, qty_milli, sum_tiyn) " +
                "VALUES (?, ?, 10, ?, 0, 0, CAST(? AS int[]), CAST(? AS int[]), CAST(? AS int[]), CAST(? AS bigint[]), CAST(? AS bigint[]))",
            Date.valueOf(day), profile, lines.sumOf { it.second },
            arr(lines.map { it.first }), arr(lines.map { 9901 }), arr(lines.map { 1 }), arr(lines.map { 1000L }), arr(lines.map { it.second }),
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
