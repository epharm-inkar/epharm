package kz.epharm.training.partner

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Clock
import java.time.Duration
import java.util.UUID
import kz.epharm.auth.domain.AdminRole
import kz.epharm.auth.entity.AdminUserEntity
import kz.epharm.auth.repository.AdminUserRepository
import kz.epharm.auth.service.JwtService
import org.hamcrest.Matchers.containsString
import org.hamcrest.Matchers.not
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.http.MediaType
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.context.ActiveProfiles
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder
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

/** INK-942: the owner of a course gets in with what HQ gave them and sees their own course only. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Testcontainers
@Transactional
class CoursePartnerIntegrationTest {
    companion object {
        @Container
        @JvmStatic
        val postgres: PostgreSQLContainer<*> = PostgreSQLContainer("postgres:16-alpine")
            .withDatabaseName("epharm_test").withUsername("epharm").withPassword("epharm_test").apply { start() }

        @JvmStatic
        @DynamicPropertySource
        fun props(reg: DynamicPropertyRegistry) {
            reg.add("spring.datasource.url") { postgres.jdbcUrl }
            reg.add("spring.datasource.username") { postgres.username }
            reg.add("spring.datasource.password") { postgres.password }
        }
    }

    @Autowired private lateinit var mvc: MockMvc
    @Autowired private lateinit var json: ObjectMapper
    @Autowired private lateinit var jdbc: JdbcTemplate
    @Autowired private lateinit var users: AdminUserRepository
    @Autowired private lateinit var jwt: JwtService
    @Autowired private lateinit var accounts: CoursePartnerAccounts

    private lateinit var manager: String
    private lateinit var managerId: UUID
    private lateinit var own: UUID
    private lateinit var foreign: UUID

    @BeforeEach
    fun seed() {
        managerId = UUID.randomUUID()
        manager = admin(AdminRole.TRAINING_MANAGER)
        jdbc.update("INSERT INTO chains (id, name, color, \"group\", points) VALUES ('cp-chain', 'Сеть', '#000000', 'pilot', 0)")
        jdbc.update("""INSERT INTO pharmacies (id, name, chain_id, chain_name, city, district, addr, "group")
            VALUES ('cp-pharmacy', 'Аптека на Абая', 'cp-chain', 'Сеть', 'Алматы', '', '', 'pilot')""")
        jdbc.update("INSERT INTO courses (id, title, status, bonus, created_by) VALUES ('cp-course', 'Курс', 'published', 5000, 'seed')")
        jdbc.update("INSERT INTO course_lessons (id, course_id, title, content, kind, order_no) VALUES ('cp-lesson', 'cp-course', 'Первый урок', 'Текст', 'text', 0)")
        own = program("Курс клиента", "cp-course")
        foreign = program("Чужой курс", null)
        learner("cp-1", "Асель Настоящая", own, "completed")
        learner("cp-2", "Берик Настоящий", own, "not_started")
        learner("cp-3", "Тест Тестов", own, "completed")
    }

    @AfterEach
    fun clock() {
        accounts.clock = Clock.systemUTC()
    }

    @Test
    fun `the owner signs in and sees the course, its lessons and its numbers without names`() {
        val session = signIn(create("santo"))
        mvc.perform(owner(get("/api/partner/me"), session)).andExpect(status().isOk)
            .andExpect(jsonPath("$.company").value("Клиент")).andExpect(jsonPath("$.courses.length()").value(1))
            .andExpect(jsonPath("$.courses[0].title").value("Курс клиента"))
        mvc.perform(owner(get("/api/partner/courses/$own/report"), session)).andExpect(status().isOk)
            .andExpect(jsonPath("$.counts.assigned").value(2)).andExpect(jsonPath("$.counts.passed").value(1))
            .andExpect(jsonPath("$.cities[0].name").value("Алматы")).andExpect(jsonPath("$.lessons[0].title").value("Первый урок"))
            .andExpect(content().string(not(containsString("Настоящ"))))
        mvc.perform(owner(get("/api/partner/courses/$own/content"), session)).andExpect(status().isOk)
            .andExpect(jsonPath("$.lessonItems[0].content").value("Текст")).andExpect(jsonPath("$.bonus").value(0))
        mvc.perform(owner(get("/api/partner/courses/$own/report.xlsx"), session)).andExpect(status().isOk)
    }

    @Test
    fun `another course, the console and the pharmacist's side stay closed`() {
        val session = signIn(create("santo"))
        for (page in listOf("report", "content", "report.xlsx")) {
            mvc.perform(owner(get("/api/partner/courses/$foreign/$page"), session)).andExpect(status().isNotFound)
        }
        for (path in listOf("/api/admin/training/programs", "/api/admin/training/partners", "/api/admin/lms/courses", "/api/mobile/training/assignments")) {
            mvc.perform(owner(get(path), session)).andExpect(status().isUnauthorized)
        }
        // A token of the console is not a session of the cabinet.
        mvc.perform(get("/api/partner/me").header("Authorization", manager)).andExpect(status().isUnauthorized)
        mvc.perform(get("/api/partner/me")).andExpect(status().isUnauthorized)
    }

    @Test
    fun `a wrong password is refused, a new one signs the old sessions out`() {
        val made = create("santo")
        login("santo", "wrong").andExpect(status().isUnauthorized)
        login("nobody", "wrong").andExpect(status().isUnauthorized)
        login("  SANTO ", made["password"].asText()).andExpect(status().isOk)
        val session = signIn(made)
        val renewed = read(mvc.perform(post("/api/admin/training/partners/${made["partner"]["id"].asText()}/password").header("Authorization", manager)))
        assertFalse(renewed["password"].asText() == made["password"].asText())
        mvc.perform(owner(get("/api/partner/me"), session)).andExpect(status().isUnauthorized)
        login("santo", made["password"].asText()).andExpect(status().isUnauthorized)
        signIn(renewed)
    }

    @Test
    fun `closing the last course closes the access, opening one gives it back`() {
        val made = create("santo")
        val session = signIn(made)
        val link = "/api/admin/training/partners/${made["partner"]["id"].asText()}/programs"
        mvc.perform(put("$link/$foreign").header("Authorization", manager)).andExpect(jsonPath("$.programIds.length()").value(2))
        mvc.perform(delete("$link/$foreign").header("Authorization", manager)).andExpect(status().isOk)
        mvc.perform(owner(get("/api/partner/me"), session)).andExpect(jsonPath("$.courses.length()").value(1))
        mvc.perform(delete("$link/$own").header("Authorization", manager)).andExpect(jsonPath("$.programIds.length()").value(0))
        mvc.perform(owner(get("/api/partner/me"), session)).andExpect(status().isUnauthorized)
        login("santo", made["password"].asText()).andExpect(status().isForbidden)
        mvc.perform(put("$link/$own").header("Authorization", manager)).andExpect(status().isOk)
        signIn(made)
    }

    @Test
    fun `the session ends after a month and with sign out`() {
        val made = create("santo")
        val session = signIn(made)
        mvc.perform(owner(post("/api/partner/logout"), session)).andExpect(status().isNoContent)
        mvc.perform(owner(get("/api/partner/me"), session)).andExpect(status().isUnauthorized)
        val second = signIn(made)
        accounts.clock = Clock.offset(Clock.systemUTC(), Duration.ofDays(31))
        mvc.perform(owner(get("/api/partner/me"), second)).andExpect(status().isUnauthorized)
    }

    @Test
    fun `only those who run the training give accesses, a taken login is refused`() {
        create("santo")
        mvc.perform(createRequest("santo", manager)).andExpect(status().isConflict)
        mvc.perform(createRequest("с кириллицей", manager)).andExpect(status().isBadRequest)
        mvc.perform(createRequest("other", admin(AdminRole.HQ_HEAD))).andExpect(status().isForbidden)
        mvc.perform(get("/api/admin/training/partners").header("Authorization", admin(AdminRole.HQ_HEAD))).andExpect(status().isForbidden)
        mvc.perform(get("/api/admin/training/partners").header("Authorization", manager)).andExpect(jsonPath("$[0].login").value("santo"))
            .andExpect(content().string(not(containsString("password"))))
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM course_partners", Int::class.java))
    }

    private fun admin(role: AdminRole): String {
        val user = users.saveAndFlush(AdminUserEntity(email = "cp-${UUID.randomUUID()}@example.invalid", name = "Admin", passwordHash = "unused", roleRaw = role.name))
        managerId = user.id
        return "Bearer ${jwt.issueAccessToken(user)}"
    }

    private fun program(name: String, courseId: String?): UUID {
        val id = UUID.randomUUID()
        jdbc.update("INSERT INTO training_programs (id, name, status, allowed_formats, created_by) VALUES (?, ?, 'published', 'online', ?)", id, name, managerId)
        jdbc.update("""INSERT INTO training_program_versions (id, program_id, version_no, allowed_formats, online_course_id, snapshot_json, created_by)
            VALUES (?, ?, 1, 'online', ?, '{}', ?)""", UUID.randomUUID(), id, courseId, managerId)
        return id
    }

    private fun learner(id: String, name: String, program: UUID, status: String) {
        jdbc.update("""INSERT INTO pharmacists (id, name, iin, phone, password_hash, pharmacy_id, pharmacy_name, city, tier, status, joined_at, balance)
            VALUES (?, ?, ?, ?, 'unused', 'cp-pharmacy', 'Аптека на Абая', 'Алматы', 'Silver', 'active', current_date, 0)""",
            id, name, "99000000000${id.last()}", "+7700000990${id.last()}")
        jdbc.update("""INSERT INTO training_assignments (id, program_version_id, pharmacist_id, format, status, assigned_by, progress_pct, started_at, completed_at)
            SELECT ?, v.id, ?, 'online', ?, ?, CASE WHEN ? = 'completed' THEN 100 ELSE 0 END,
                   CASE WHEN ? = 'completed' THEN now() END, CASE WHEN ? = 'completed' THEN now() END
              FROM training_program_versions v WHERE v.program_id = ?""", UUID.randomUUID(), id, status, managerId, status, status, status, program)
    }

    private fun createRequest(login: String, token: String) = post("/api/admin/training/partners").header("Authorization", token)
        .contentType(MediaType.APPLICATION_JSON)
        .content(json.writeValueAsString(mapOf("company" to "Клиент", "login" to login, "programId" to own)))

    private fun create(login: String): JsonNode = read(mvc.perform(createRequest(login, manager)))
    private fun login(login: String, password: String) = mvc.perform(post("/api/partner/login").contentType(MediaType.APPLICATION_JSON)
        .content(json.writeValueAsString(mapOf("login" to login, "password" to password))))
    private fun signIn(made: JsonNode): String = read(login(made["partner"]["login"].asText(), made["password"].asText()))["token"].asText()
    private fun owner(request: MockHttpServletRequestBuilder, session: String) = request.header("Authorization", "Bearer $session")
    private fun read(call: org.springframework.test.web.servlet.ResultActions): JsonNode =
        json.readTree(call.andExpect(status().isOk).andReturn().response.contentAsByteArray)
}
