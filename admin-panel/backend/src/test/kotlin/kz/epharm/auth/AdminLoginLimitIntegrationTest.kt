package kz.epharm.auth

import com.fasterxml.jackson.databind.ObjectMapper
import kz.epharm.auth.domain.AdminRole
import kz.epharm.auth.domain.AdminUserStatus
import kz.epharm.auth.entity.AdminUserEntity
import kz.epharm.auth.repository.AdminUserRepository
import kz.epharm.auth.repository.RefreshTokenRepository
import org.junit.jupiter.api.Assertions.assertTrue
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
import org.springframework.test.web.servlet.ResultActions
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import org.testcontainers.containers.PostgreSQLContainer
import org.testcontainers.junit.jupiter.Container
import org.testcontainers.junit.jupiter.Testcontainers

/** INK-600, 18.12.2026: the HQ login had no limit and its answer time told which e-mails exist. */
@SpringBootTest(properties = ["app.admin-login.per-address=5", "app.admin-login.per-email=20"])
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Testcontainers
class AdminLoginLimitIntegrationTest {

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
        fun dataSourceProps(reg: DynamicPropertyRegistry) {
            reg.add("spring.datasource.url") { postgres.jdbcUrl }
            reg.add("spring.datasource.username") { postgres.username }
            reg.add("spring.datasource.password") { postgres.password }
        }
    }

    @Autowired private lateinit var mockMvc: MockMvc
    @Autowired private lateinit var objectMapper: ObjectMapper
    @Autowired private lateinit var adminUserRepository: AdminUserRepository
    @Autowired private lateinit var refreshTokenRepository: RefreshTokenRepository
    @Autowired private lateinit var passwordEncoder: PasswordEncoder
    @Autowired private lateinit var jdbc: JdbcTemplate

    @BeforeEach
    fun seed() {
        jdbc.execute("TRUNCATE posm_staff_rate_limits")
        refreshTokenRepository.deleteAll()
        adminUserRepository.deleteAll()
        for ((email, status) in listOf("boss@synthetic.kz" to AdminUserStatus.ACTIVE, "gone@synthetic.kz" to AdminUserStatus.BLOCKED)) {
            adminUserRepository.save(AdminUserEntity(
                email = email,
                passwordHash = passwordEncoder.encode("Synthetic-pass-12"),
                name = "Synthetic",
                company = "Synthetic",
            ).also { it.role = AdminRole.SYSTEM_ADMIN; it.status = status })
        }
    }

    private fun login(email: String, password: String, address: String): ResultActions = mockMvc.perform(
        post("/api/admin/auth/login")
            .contentType(MediaType.APPLICATION_JSON)
            .header("X-Forwarded-For", address)
            .content(objectMapper.writeValueAsString(mapOf("email" to email, "password" to password))),
    )

    @Test
    fun `an address gets five tries in fifteen minutes, then even the right password waits`() {
        repeat(5) { login("boss@synthetic.kz", "wrong-$it", "203.0.113.7").andExpect(status().isUnauthorized) }
        login("boss@synthetic.kz", "Synthetic-pass-12", "203.0.113.7")
            .andExpect(status().isTooManyRequests)
            .andExpect(jsonPath("$.code").value("OTP_TOO_MANY_ATTEMPTS"))
        login("boss@synthetic.kz", "Synthetic-pass-12", "203.0.113.8").andExpect(status().isOk)
    }

    @Test
    fun `one e-mail from many addresses is closed after twenty tries`() {
        repeat(20) { login("boss@synthetic.kz", "wrong", "198.51.100.$it").andExpect(status().isUnauthorized) }
        login("boss@synthetic.kz", "Synthetic-pass-12", "198.51.100.200").andExpect(status().isTooManyRequests)
        login("gone@synthetic.kz", "wrong", "198.51.100.201").andExpect(status().isUnauthorized)
    }

    @Test
    fun `a blocked account is told only to whoever knows its password`() {
        login("gone@synthetic.kz", "wrong", "192.0.2.1")
            .andExpect(status().isUnauthorized)
            .andExpect(jsonPath("$.code").value("INVALID_CREDENTIALS"))
        login("gone@synthetic.kz", "Synthetic-pass-12", "192.0.2.1").andExpect(status().isForbidden)
    }

    @Test
    fun `an unknown e-mail takes about as long as a real one`() {
        fun millis(email: String, address: String): Long {
            val started = System.nanoTime()
            login(email, "wrong", address).andExpect(status().isUnauthorized)
            return (System.nanoTime() - started) / 1_000_000
        }
        millis("nobody@synthetic.kz", "192.0.2.10") // warm-up: the stand-in hash is made on first use
        val known = (1..3).map { millis("boss@synthetic.kz", "192.0.2.${20 + it}") }.sorted()[1]
        val unknown = (1..3).map { millis("nobody@synthetic.kz", "192.0.2.${30 + it}") }.sorted()[1]
        assertTrue(unknown * 3 >= known, "unknown $unknown ms against known $known ms")
    }
}
