package kz.epharm.kabinet

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.sql.Date
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import kz.epharm.auth.domain.AdminRole
import kz.epharm.auth.domain.AdminUserStatus
import kz.epharm.auth.dto.LoginRequest
import kz.epharm.auth.dto.LoginResponse
import kz.epharm.auth.entity.AdminUserEntity
import kz.epharm.auth.repository.AdminUserRepository
import kz.epharm.dashboard.service.AnalyticsPeriod
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.http.MediaType
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.mock.web.MockCookie
import org.springframework.mock.web.MockMultipartFile
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.test.context.ActiveProfiles
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import org.springframework.transaction.annotation.Transactional
import org.testcontainers.containers.PostgreSQLContainer
import org.testcontainers.junit.jupiter.Container
import org.testcontainers.junit.jupiter.Testcontainers

/** The cabinet (INK-861) on four pharmacies of two divisions and three managers: who sees what, a task from giving to accepting, a complaint, the bridge. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Testcontainers
@Transactional
class KabinetIntegrationTest {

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

        const val KEY = "kabinet-test-bridge-key-000001"
        const val PRODUCT = 9_911
        val JPEG = byteArrayOf(-1, -40, -1, -32, 0, 16, 74, 70, 73, 70)
    }

    @Autowired private lateinit var mvc: MockMvc
    @Autowired private lateinit var json: ObjectMapper
    @Autowired private lateinit var jdbc: JdbcTemplate
    @Autowired private lateinit var admins: AdminUserRepository
    @Autowired private lateinit var encoder: PasswordEncoder
    @Autowired private lateinit var notices: KabinetNotices

    private lateinit var head: String
    private lateinit var other: String

    @BeforeEach
    fun seed() {
        listOf("sn_stock", "sn_sales_day", "sn_sales_days", "sn_products", "sn_suppliers", "sn_profiles", "pharmacy_divisions", "pharmacy_managers", "helper_signals")
            .forEach { jdbc.update("DELETE FROM $it") }
        jdbc.update("INSERT INTO sn_suppliers (id, name) VALUES (9911, 'ИНКАР')")
        jdbc.update("INSERT INTO sn_products (id, ware_uuid, name, manufacturer) VALUES (?, 'W-K-1', 'Парацетамол 500 мг №10', 'Химфарм')", PRODUCT)
        (990_401L..990_404L).forEach { jdbc.update("INSERT INTO sn_profiles (id, caption, city) VALUES (?, ?, 'Астана')", it, "Аптека $it") }
        jdbc.update("INSERT INTO pharmacy_divisions (standardn_profile_id, division, director) VALUES (990401, 4, 'Анна Б.'), (990402, 4, 'Анна Б.'), (990403, 9, 'Юлия Ш.'), (990404, 9, 'Юлия Ш.')")
        jdbc.update("INSERT INTO pharmacy_managers (standardn_profile_id, manager, category) VALUES (990401, 'Ким А.', 'A'), (990402, 'Ли Б.', 'B'), (990403, 'Цой В.', 'A'), (990404, 'Цой В.', 'B')")
        val yesterday = LocalDate.now(AnalyticsPeriod.ALMATY).minusDays(1)
        for (back in 0L until 28L) {
            val day = Date.valueOf(yesterday.minusDays(back))
            jdbc.update("INSERT INTO sn_sales_days (day, read_at, receipts, final) VALUES (?, now(), 40, true)", day)
            (990_401L..990_404L).forEach { id ->
                // 990402 sells half of what it did.
                val amount = if (id == 990_402L && back < 7) 50_000L else 100_000L
                jdbc.update(
                    "INSERT INTO sn_sales_day (day, profile_id, receipts, amount_tiyn, returns, returns_tiyn, product_ids, supplier_ids, lines, qty_milli, sum_tiyn) " +
                        "VALUES (?, ?, 10, ?, 0, 0, '{9911}', '{9911}', '{1}', '{1000}', CAST(? AS bigint[]))",
                    day, id, amount, "{$amount}",
                )
            }
        }
        complaint("sig-k-1", 990_401, "Просроченный товар", "Продали сироп с истёкшим сроком")
        complaint("sig-k-2", 990_403, "Грубость", "Нагрубили на кассе")
        head = bearer("kabinet-head@epharm.test")
        other = bearer("kabinet-other@epharm.test")
    }

    @AfterEach
    fun clock() {
        notices.clock = Clock.systemUTC()
    }

    @Test
    fun `only the named administrators come in, everybody else is turned away on every page`() {
        assertTrue(call(get("/api/kabinet/me"), head)["admin"].asBoolean())
        val pages = listOf("me", "people", "overview", "report", "complaints", "reviews", "courses", "tasks", "contacts", "notices", "whatsapp")
        pages.forEach { page ->
            assertTrue(code(get("/api/kabinet/$page"), other) in 401..403, page)
            assertTrue(code(get("/api/kabinet/$page"), null) in 401..403, page)
        }
    }

    @Test
    fun `an administrator sees the cabinet as any division head or manager, each with only their pharmacies`() {
        fun seen(role: String?, id: String?): List<Long> =
            call(get("/api/kabinet/overview").param("role", role ?: "director").apply { id?.let { param("id", it) } }, head)["pharmacies"].map { it["profileId"].asLong() }.sorted()
        assertEquals(listOf(990_401L, 990_402L, 990_403L, 990_404L), seen(null, null))
        assertEquals(listOf(990_401L, 990_402L), seen("division", "4"))
        assertEquals(listOf(990_403L, 990_404L), seen("manager", "Цой В."))
        val people = call(get("/api/kabinet/people"), head)
        assertEquals(listOf(4, 9), people["divisions"].map { it["number"].asInt() })
        assertEquals(setOf("Ким А.", "Ли Б.", "Цой В."), people["managers"].map { it["name"].asText() }.toSet())
        assertEquals(listOf("sig-k-2"), call(get("/api/kabinet/complaints").param("role", "division").param("id", "9"), head).map { it["signal"]["id"].asText() })
        // One without a pharmacy is the director's: counted for the network, for nobody below.
        jdbc.update("INSERT INTO helper_signals (id, source, place, received_at, topic, text) VALUES ('sig-k-3', 'site', 'Астана', now(), 'Цена', 'Цена не та')")
        fun open(role: String, id: String) = call(get("/api/kabinet/overview").param("role", role).param("id", id), head)["openComplaints"].asInt()
        assertEquals(listOf(3, 1, 0), listOf(open("director", ""), open("division", "4"), open("manager", "Ли Б.")))
        // What to do comes with the urgent first: the expired syrup of this division, not the rudeness of the other one.
        val todo = call(get("/api/kabinet/overview").param("role", "division").param("id", "4"), head)["todo"]
        assertEquals("voice/sig-k-1", todo[0]["to"].asText())
        assertTrue(todo[0]["urgent"].asBoolean())
        assertFalse(todo.any { it["to"].asText() == "voice/sig-k-2" })
    }

    @Test
    fun `a personal link opens only the person's own part, whatever the address asks for`() {
        val url = call(post("/api/kabinet/links").body("""{"role":"manager","scopeId":"Ли Б."}"""), head)["url"].asText()
        val token = url.substringAfter("#enter=")
        val cookie = mvc.perform(post("/api/kabinet/enter").body("""{"text":"$token"}""")).andExpect(status().isNoContent).andReturn().response.getHeader("Set-Cookie")!!
        assertTrue(cookie.contains("HttpOnly") && cookie.contains("SameSite=Strict"))
        val session = MockCookie("kabinet_session", cookie.substringAfter("kabinet_session=").substringBefore(";"))
        fun ids(role: String, id: String) = read(mvc.perform(get("/api/kabinet/overview").param("role", role).param("id", id).cookie(session)).andExpect(status().isOk).andReturn().response.contentAsByteArray)["pharmacies"].map { it["profileId"].asLong() }
        assertEquals(listOf(990_402L), ids("manager", "Ли Б."))
        listOf("division" to "9", "director" to "", "manager" to "Цой В.", "pharmacy" to "990403").forEach { (role, id) ->
            val answer = mvc.perform(get("/api/kabinet/overview").param("role", role).param("id", id).cookie(session)).andReturn().response
            assertTrue(answer.status == 403 || read(answer.contentAsByteArray)["pharmacies"].map { it["profileId"].asLong() } == listOf(990_402L), "$role $id")
        }
        listOf("contacts", "notices", "whatsapp").forEach { page -> mvc.perform(get("/api/kabinet/$page").cookie(session)).andExpect(status().is4xxClientError) }
        mvc.perform(patch("/api/kabinet/complaints/sig-k-1").cookie(session).body("""{"status":"in_work"}""")).andExpect(status().isNotFound)
        // The link works once.
        assertEquals(401, code(post("/api/kabinet/enter").body("""{"text":"$token"}"""), null))
    }

    @Test
    fun `a task goes from giving through a report with a photo to being returned and accepted`() {
        val due = LocalDate.now(AnalyticsPeriod.ALMATY).plusDays(2)
        val body = """{"title":"Сфотографировать витрину","executor":"pharmacy","audience":{"divisions":[4]},"dueOn":"$due","repeat":"none","photo":true,"signalId":"sig-k-1"}"""
        assertEquals(2, call(post("/api/kabinet/tasks/preview").body(body), head)["receivers"].asInt())
        val id = call(post("/api/kabinet/tasks").body(body), head)["id"].asText()
        val given = call(get("/api/kabinet/tasks/$id"), head)
        assertEquals(setOf(990_401L, 990_402L), given["targets"].map { it["profileId"].asLong() }.toSet())
        assertEquals(1, call(get("/api/kabinet/tasks").param("role", "manager").param("id", "Ли Б."), head).size())
        assertEquals(0, call(get("/api/kabinet/tasks").param("role", "division").param("id", "9"), head).size())

        val target = given["targets"].first { it["profileId"].asLong() == 990_402L }
        val page = "/api/kabinet/t/" + target["link"].asText().substringAfterLast("/")
        assertEquals("Сфотографировать витрину", call(get(page), null)["title"].asText())
        assertEquals(400, code(post(page).body("""{"doneBy":"Мария"}"""), null), "without the photo")
        mvc.perform(multipart("$page/photos").file(MockMultipartFile("file", "a.jpg", "image/jpeg", "<svg/>".toByteArray()))).andExpect(status().isBadRequest)
        mvc.perform(multipart("$page/photos").file(MockMultipartFile("file", "a.jpg", "image/jpeg", JPEG))).andExpect(status().isOk)
        assertEquals("sent", call(post(page).body("""{"doneBy":"Мария","comment":"готово"}"""), null)["status"].asText())
        assertTrue(code(post(page).body("""{"doneBy":"Мария"}"""), null) >= 400, "a sent report is not sent twice")

        val check = "/api/kabinet/tasks/$id/targets/${target["id"].asText()}"
        assertEquals(400, code(post(check).body("""{"accept":false,"note":""}"""), head), "returned only with words")
        call(post(check).body("""{"accept":false,"note":"Не видно ценников"}"""), head)
        assertEquals("Не видно ценников", call(get(page), null)["reviewNote"].asText())
        call(post(page).body("""{"doneBy":"Мария"}"""), null)
        val done = call(post(check).body("""{"accept":true}"""), head)
        assertEquals(listOf(1, 0, 2), listOf(done["accepted"].asInt(), done["waiting"].asInt(), done["total"].asInt()))
        assertEquals("Мария", done["targets"].first { it["profileId"].asLong() == 990_402L }["doneBy"].asText())

        mvc.perform(delete("/api/kabinet/tasks/$id").header("Authorization", head)).andExpect(status().is2xxSuccessful)
        val open = given["targets"].first { it["profileId"].asLong() == 990_401L }["link"].asText().substringAfterLast("/")
        assertTrue(call(get("/api/kabinet/t/$open"), null)["cancelled"].asBoolean())
        assertEquals(404, code(get("/api/kabinet/t/not-a-real-token-000000000"), null))
    }

    @Test
    fun `a manager's own report is accepted by the division head, not by the manager`() {
        val body = """{"title":"Объехать аптеки","executor":"manager","audience":{"managers":["Ли Б."]},"dueOn":"${LocalDate.now().plusDays(3)}"}"""
        val id = call(post("/api/kabinet/tasks").param("role", "division").param("id", "4").body(body), head)["id"].asText()
        val target = call(get("/api/kabinet/tasks/$id"), head)["targets"].single()
        call(post("/api/kabinet/t/" + target["link"].asText().substringAfterLast("/")).body("""{"doneBy":"Ли Б."}"""), null)
        fun accept(role: String, who: String) = code(post("/api/kabinet/tasks/$id/targets/${target["id"].asText()}").param("role", role).param("id", who).body("""{"accept":true}"""), head)
        assertEquals(403, accept("manager", "Ли Б."))
        assertEquals(200, accept("division", "4"))
    }

    @Test
    fun `a manager gives tasks only to pharmacies of their own and never to those above`() {
        fun give(executor: String, audience: String) = code(
            post("/api/kabinet/tasks").param("role", "manager").param("id", "Ли Б.")
                .body("""{"title":"Проверить сроки","executor":"$executor","audience":$audience,"dueOn":"${LocalDate.now().plusDays(3)}"}"""), head,
        )
        assertEquals(400, give("division", "{}"))
        assertEquals(400, give("manager", "{}"))
        assertTrue(give("pharmacy", """{"pharmacies":[990403]}""") >= 400)
        assertEquals(200, give("pharmacy", """{"pharmacies":[990402,990403]}"""))
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM kabinet_task_targets", Int::class.java))
    }

    @Test
    fun `a complaint is closed only with what was done, and the history keeps who`() {
        fun change(body: String) = patch("/api/kabinet/complaints/sig-k-1").param("role", "division").param("id", "4").body(body)
        assertEquals("in_work", call(change("""{"status":"in_work"}"""), head)["signal"]["status"].asText())
        assertEquals(400, code(change("""{"status":"resolved","note":" "}"""), head))
        val closed = call(change("""{"status":"resolved","note":"Вернули деньги, сироп списали"}"""), head)["signal"]
        assertEquals("Вернули деньги, сироп списали", closed["resolution"].asText())
        assertTrue(closed["history"].last()["by"].asText().contains("Дивизион 4"))
        val foreign = patch("/api/kabinet/complaints/sig-k-1").param("role", "division").param("id", "9").body("""{"status":"new"}""")
        assertEquals(404, code(foreign, head))
    }

    @Test
    fun `the bridge answers only with the key, and in the test mode it hands out nothing`() {
        val paths = listOf("state", "next", "done", "complaints", "rescues")
        paths.forEach { p ->
            assertEquals(401, code(post("/api/kabinet/bridge/$p").body("{}"), null), p)
            assertEquals(401, code(post("/api/kabinet/bridge/$p").header("X-Api-Key", "wrong").body("{}"), head), p)
        }
        assertEquals("absent", call(get("/api/kabinet/whatsapp"), head)["status"].asText())
        assertFalse(bridge("state", """{"status":"off"}""")["wanted"].asBoolean())
        assertTrue(call(put("/api/kabinet/whatsapp").body("""{"wanted":true}"""), head)["wanted"].asBoolean())
        assertTrue(bridge("state", """{"status":"qr","qr":"2@code"}""")["wanted"].asBoolean())
        assertEquals("2@code", call(get("/api/kabinet/whatsapp"), head)["qr"].asText())

        mvc.perform(post("/api/kabinet/bridge/complaints").header("X-Api-Key", KEY).body("""{"id":"bot-77","source":"instagram","profileId":990404,"place":"Астана","topic":"Цена","text":"Цена не та"}"""))
            .andExpect(status().isNoContent)
        assertTrue(call(get("/api/kabinet/complaints").param("role", "division").param("id", "9"), head).any { it["signal"]["text"].asText() == "Цена не та" })

        // The rules write their messages at noon; delivery is off, so they are only kept to be looked at.
        call(put("/api/kabinet/contacts").body("""{"role":"manager","scopeId":"Ким А.","phone":"8 701 123 45 67"}"""), head)
        jdbc.update("UPDATE kabinet_whatsapp SET rules_from = now() - interval '1 day'")
        notices.clock = Clock.fixed(LocalDate.now(AnalyticsPeriod.ALMATY).atTime(12, 0).atZone(AnalyticsPeriod.ALMATY).toInstant(), ZoneOffset.UTC)
        jdbc.update("UPDATE helper_signals SET received_at = ? WHERE id = 'sig-k-1'", java.sql.Timestamp.from(Instant.now(notices.clock).minusSeconds(600)))
        notices.run()
        notices.run()
        val written = call(get("/api/kabinet/notices"), head)
        assertEquals(1, written.count { it["to"].asText().contains("Ким А.") }, "once to one person: $written")
        assertTrue(written.all { it["status"].asText() == "held" })
        mvc.perform(post("/api/kabinet/bridge/next").header("X-Api-Key", KEY)).andExpect(status().isNoContent)
    }

    @Test
    fun `a pharmacist gets a personal task, a course and a saved sale in one line of the manager's list`() {
        fun people(role: String, id: String) = call(get("/api/kabinet/pharmacists").param("role", role).param("id", id), head)["people"].toList()
        val yesterday = LocalDate.now(AnalyticsPeriod.ALMATY).minusDays(1)
        jdbc.update("INSERT INTO chains (id, name, \"group\") VALUES ('chain-k', 'Сеть К', 'pilot')")
        jdbc.update(
            "INSERT INTO pharmacies (id, name, chain_id, chain_name, city, addr, \"group\", standardn_profile_id, standardn_profile_source) " +
                "VALUES ('ph-k', 'Аптека К', 'chain-k', 'Сеть К', 'Астана', 'Абая, 1', 'pilot', 990402, 'manual')",
        )
        jdbc.update(
            "INSERT INTO pharmacists (id, name, iin, phone, city, pharmacy_id, pharmacy_name, tier, status) " +
                "VALUES ('p-k-1', 'Асель Фармацевт', '880000000001', '+77010000001', 'Астана', 'ph-k', 'Аптека К', 'Silver', 'active')",
        )
        jdbc.update("INSERT INTO pharmacist_sales_daily (day, pharmacist_id, pharmacy_id, receipts, amount, packs, promo_packs, promo_amount) VALUES (?, 'p-k-1', 'ph-k', 12, 48000, 20, 3, 5000)", Date.valueOf(yesterday))
        fun rescue(status: String) = """{"id":"order-1","profileId":990402,"pharmacistId":"p-k-1","pharmacist":"Асель","product":"Арбидол","amount":4200,"way":"courier","fromProfileId":990401,"status":"$status"}"""
        bridgeSilent("rescues", rescue("waiting"))
        assertEquals(0, people("manager", "Ли Б.").single()["rescued"].asInt(), "not paid is not saved")
        bridgeSilent("rescues", rescue("paid"))
        assertEquals(400, code(post("/api/kabinet/bridge/rescues").header("X-Api-Key", KEY).body(rescue("lost")), null))

        val body = """{"title":"Пройти курс","executor":"pharmacist","audience":{"pharmacists":["p-k-1"]},"dueOn":"${yesterday.plusDays(3)}"}"""
        assertEquals(400, code(post("/api/kabinet/tasks").param("role", "manager").param("id", "Ким А.").body(body), head), "someone else's pharmacist")
        val task = call(post("/api/kabinet/tasks").param("role", "manager").param("id", "Ли Б.").body(body), head)["id"].asText()
        val line = people("manager", "Ли Б.").single()
        assertEquals(listOf(12L, 48_000L, 3L, 1L, 1L, 4_200L), listOf("receipts", "amount", "promoPacks", "openTasks", "rescued", "rescuedAmount").map { line[it].asLong() })
        assertEquals(1, people("division", "4").size)
        assertEquals(0, people("division", "9").size)
        val link = call(get("/api/kabinet/tasks/$task"), head)["targets"].single()["link"].asText().substringAfterLast("/")
        assertEquals("Асель Фармацевт", call(get("/api/kabinet/t/$link"), null)["person"].asText())

        val saved = call(get("/api/kabinet/rescues").param("role", "division").param("id", "4"), head)
        assertEquals(listOf("paid", "courier"), saved["items"].single().let { listOf(it["status"].asText(), it["way"].asText()) })
        assertEquals(0, call(get("/api/kabinet/rescues").param("role", "division").param("id", "9"), head)["items"].size())
    }

    @Test
    fun `the week a pharmacy stopped selling a product is counted in money and the same on both pages`() {
        val stop = Date.valueOf(LocalDate.now(AnalyticsPeriod.ALMATY).minusDays(7))
        jdbc.update("UPDATE sn_sales_day SET product_ids = '{}', supplier_ids = '{}', lines = '{}', qty_milli = '{}', sum_tiyn = '{}' WHERE profile_id = 990402 AND day >= ?", stop)
        val lost = call(get("/api/kabinet/losses").param("role", "division").param("id", "4"), head)
        assertEquals(listOf(1, 7_000), lost["stopped"].single().let { listOf(it["pharmacies"].asInt(), it["lost"].asInt()) })
        assertEquals(7_000, call(get("/api/kabinet/overview").param("role", "manager").param("id", "Ли Б."), head)["lost"].asInt())
        val page = call(get("/api/kabinet/products/$PRODUCT"), head)
        assertEquals(listOf("stopped", "sells", "sells", "sells"), page["pharmacies"].map { it["state"].asText() })
        assertEquals(7_000, page["lost"].asInt())
        assertEquals(8, page["weeks"].size())
        assertEquals(0, call(get("/api/kabinet/losses").param("role", "division").param("id", "9"), head)["stopped"].size())
    }

    private fun bridgeSilent(path: String, body: String) =
        mvc.perform(post("/api/kabinet/bridge/$path").header("X-Api-Key", KEY).body(body)).andExpect(status().isNoContent)

    private fun complaint(id: String, pharmacy: Long, topic: String, text: String) = jdbc.update(
        "INSERT INTO helper_signals (id, source, standardn_profile_id, place, received_at, topic, text) VALUES (?, 'site', ?, 'Астана', now(), ?, ?)", id, pharmacy, topic, text,
    )

    private fun MockHttpServletRequestBuilder.body(text: String) = contentType(MediaType.APPLICATION_JSON).content(text.toByteArray())

    private fun read(bytes: ByteArray): JsonNode = json.readTree(bytes)

    private fun call(request: MockHttpServletRequestBuilder, who: String?): JsonNode {
        who?.let { request.header("Authorization", it) }
        return read(mvc.perform(request).andExpect(status().is2xxSuccessful).andReturn().response.contentAsByteArray)
    }

    private fun code(request: MockHttpServletRequestBuilder, who: String?): Int {
        who?.let { request.header("Authorization", it) }
        return mvc.perform(request).andReturn().response.status
    }

    private fun bridge(path: String, body: String) = call(post("/api/kabinet/bridge/$path").header("X-Api-Key", KEY).body(body), null)

    private fun bearer(email: String): String {
        admins.save(
            AdminUserEntity(email = email, passwordHash = encoder.encode("pass-2026"), name = email, company = "ИНКАР")
                .also { it.role = AdminRole.HQ_HEAD; it.status = AdminUserStatus.ACTIVE },
        )
        val response = mvc.perform(post("/api/admin/auth/login").body(json.writeValueAsString(LoginRequest(email = email, password = "pass-2026"))))
            .andExpect(status().isOk).andReturn().response
        return "Bearer " + json.readValue(response.contentAsByteArray, LoginResponse::class.java).tokens.accessToken
    }
}
