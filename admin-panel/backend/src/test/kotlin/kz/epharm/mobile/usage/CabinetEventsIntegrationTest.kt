package kz.epharm.mobile.usage

import java.sql.Timestamp
import java.time.Instant
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import kz.epharm.auth.domain.AdminRole
import kz.epharm.auth.domain.AdminUserStatus
import kz.epharm.auth.entity.AdminUserEntity
import kz.epharm.auth.repository.AdminUserRepository
import kz.epharm.auth.service.JwtService
import kz.epharm.dashboard.service.AnalyticsPeriod
import kz.epharm.dashboard.service.CabinetUsageQuery
import org.junit.jupiter.api.Assertions.assertEquals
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
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import org.springframework.transaction.annotation.Transactional
import org.testcontainers.containers.PostgreSQLContainer
import org.testcontainers.junit.jupiter.Container
import org.testcontainers.junit.jupiter.Testcontainers

/** The cabinet counter (INK-681): who may write, what is dropped, and what HQ sees in «Аналитика». */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Testcontainers
@Transactional
class CabinetEventsIntegrationTest {

    companion object {
        @Container
        @JvmStatic
        val postgres: PostgreSQLContainer<*> = PostgreSQLContainer("postgres:16-alpine")
            .withDatabaseName("epharm_test").withUsername("epharm").withPassword("epharm_test")
            .apply { start() }

        @JvmStatic
        @DynamicPropertySource
        fun props(reg: DynamicPropertyRegistry) {
            reg.add("spring.datasource.url") { postgres.jdbcUrl }
            reg.add("spring.datasource.username") { postgres.username }
            reg.add("spring.datasource.password") { postgres.password }
        }

        const val PATH = "/api/mobile/me/cabinet-events"
    }

    @Autowired private lateinit var mockMvc: MockMvc
    @Autowired private lateinit var jdbc: JdbcTemplate
    @Autowired private lateinit var jwt: JwtService
    @Autowired private lateinit var admins: AdminUserRepository
    @Autowired private lateinit var passwordEncoder: PasswordEncoder
    @Autowired private lateinit var events: CabinetEvents
    @Autowired private lateinit var usage: CabinetUsageQuery

    @BeforeEach
    fun seed() {
        jdbc.update("DELETE FROM cabinet_events")
        listOf("cab_anna" to "1", "cab_oleg" to "2").forEach { (id, n) ->
            jdbc.update(
                "INSERT INTO pharmacists (id, name, iin, phone, pharmacy_id, pharmacy_name, city, tier, status, joined_at) " +
                    "VALUES (?, ?, ?, ?, NULL, NULL, 'Алматы', 'Silver', 'active', CURRENT_DATE)",
                id, id, "88000000020$n", "+7700000020$n",
            )
        }
    }

    private fun pharmacist(id: String) = "Bearer " + jwt.issuePharmacistToken(id, id, "+77000000201")

    private fun send(id: String, body: String) = mockMvc.perform(
        post(PATH).header("Authorization", pharmacist(id)).contentType(MediaType.APPLICATION_JSON).content(body),
    )

    private fun count() = jdbc.queryForObject("SELECT COUNT(*) FROM cabinet_events", Int::class.java)

    @Test
    fun `only a signed-in pharmacist writes, under his own card`() {
        val body = """{"visit":"v1","source":"till","device":"phone","events":[{"name":"open"},{"name":"section","target":"earn"}]}"""
        mockMvc.perform(post(PATH).contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isUnauthorized)
        assertEquals(0, count())
        send("cab_anna", body).andExpect(status().isNoContent)
        assertEquals(
            listOf("cab_anna|open|", "cab_anna|section|earn"),
            jdbc.queryForList("SELECT pharmacist_id || '|' || name || '|' || target FROM cabinet_events ORDER BY id", String::class.java),
        )
    }

    @Test
    fun `unknown names, sources and long input are dropped or cut, never an error`() {
        send("cab_anna", """{"visit":"v1","source":"evil","device":"phone","events":[{"name":"open"}]}""").andExpect(status().isNoContent)
        send("cab_anna", """{"visit":"<b>","source":"till","device":"phone","events":[{"name":"open"}]}""").andExpect(status().isNoContent)
        send("cab_anna", """{"visit":"v1","source":"till","device":"phone","events":[{"name":"password","target":"x"}]}""").andExpect(status().isNoContent)
        send("nobody", """{"visit":"v1","source":"till","device":"phone","events":[{"name":"open"}]}""")
        assertEquals(0, count())

        val batch = CabinetEventsRequest(
            "v1", "app", "phone",
            List(50) { CabinetEventDto("error", "ИИН 880000000201\u0000 " + "я".repeat(300)) },
        )
        assertEquals(CabinetEvents.MAX_BATCH, events.record("cab_anna", batch))
        val target = jdbc.queryForObject("SELECT MAX(target) FROM cabinet_events", String::class.java)!!
        assertEquals(120, target.length)
        assertEquals(true, target.startsWith("ИИН #"))
    }

    @Test
    fun `one person cannot fill the table in a day`() {
        jdbc.update(
            "INSERT INTO cabinet_events (pharmacist_id, visit, name, source, device) " +
                "SELECT 'cab_anna', 'v0', 'open', 'app', 'phone' FROM generate_series(1, ?)",
            CabinetEvents.MAX_PER_DAY - 1,
        )
        val batch = CabinetEventsRequest("v1", "app", "phone", List(5) { CabinetEventDto("open") })
        assertEquals(1, events.record("cab_anna", batch))
        assertEquals(0, events.record("cab_anna", batch))
        assertEquals(5, events.record("cab_oleg", batch))
    }

    @Test
    fun `HQ sees people by day, sections, sources, devices and errors, a pharmacist does not`() {
        val today = LocalDate.now(AnalyticsPeriod.ALMATY)
        row("cab_anna", "a1", "open", "", "till", "phone", today.minusDays(2))
        row("cab_anna", "a2", "section", "earn", "till", "phone", today)
        row("cab_anna", "a2", "section", "home", "till", "phone", today)
        row("cab_oleg", "b1", "section", "home", "browser", "desktop", today)
        row("cab_oleg", "b1", "error", "TypeError: x", "browser", "desktop", today)

        val result = usage.between(today.minusDays(6), today)
        assertEquals(2, result.people)
        assertEquals(3, result.visits)
        // The days before the first counted one are left out, the empty day between is a zero.
        assertEquals(listOf(1, 0, 2), result.daily.map { it.people })
        assertEquals(listOf("home" to 2, "earn" to 1), result.sections.map { it.key to it.people })
        assertEquals(setOf("till" to 1, "browser" to 1), result.sources.map { it.key to it.people }.toSet())
        assertEquals(listOf("TypeError: x" to 1), result.errors.map { it.text to it.count })

        val path = "/api/admin/dashboard/cabinet"
        mockMvc.perform(get(path).header("Authorization", pharmacist("cab_anna"))).andExpect(status().isForbidden)
        val hq = admins.saveAndFlush(
            AdminUserEntity(email = "cab@epharm.kz", passwordHash = passwordEncoder.encode("pass-2026"), name = "HQ", company = "Инкар")
                .also { it.role = AdminRole.HQ_HEAD; it.status = AdminUserStatus.ACTIVE },
        )
        mockMvc.perform(get(path).header("Authorization", login(hq.email)))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.people").value(2))
    }

    @Test
    fun `rows older than the keep period leave at night`() {
        val today = LocalDate.now(AnalyticsPeriod.ALMATY)
        row("cab_anna", "a1", "open", "", "app", "phone", today.minusDays(200))
        row("cab_anna", "a2", "open", "", "app", "phone", today.minusDays(100))
        events.removeOld()
        assertEquals(1, count())
    }

    private fun login(email: String): String {
        val body = mockMvc.perform(
            post("/api/admin/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("""{"email":"$email","password":"pass-2026"}"""),
        ).andExpect(status().isOk).andReturn().response.contentAsString
        return "Bearer " + Regex("\"accessToken\":\"([^\"]+)\"").find(body)!!.groupValues[1]
    }

    private fun row(id: String, visit: String, name: String, target: String, source: String, device: String, day: LocalDate) {
        val at: Instant = day.atStartOfDay(AnalyticsPeriod.ALMATY).toInstant().plus(1, ChronoUnit.MINUTES)
        jdbc.update(
            "INSERT INTO cabinet_events (pharmacist_id, visit, name, target, source, device, occurred_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
            id, visit, name, target, source, device, Timestamp.from(at),
        )
    }
}
