package kz.epharm.training

import com.fasterxml.jackson.databind.ObjectMapper
import kz.epharm.auth.domain.AdminRole
import kz.epharm.auth.entity.AdminUserEntity
import kz.epharm.auth.repository.AdminUserRepository
import kz.epharm.auth.service.JwtService
import kz.epharm.training.service.TrainingAutoAssignmentService
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.core.io.ClassPathResource
import org.springframework.http.MediaType
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.context.ActiveProfiles
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch
import org.testcontainers.containers.PostgreSQLContainer
import org.testcontainers.junit.jupiter.Container
import org.testcontainers.junit.jupiter.Testcontainers
import java.util.UUID

/**
 * INK-444: V138 replayed on a seeded database. The developers' test course goes away, no «PharmaPay» is left in
 * course texts, and the introduction reaches every registered pharmacist once, without a deadline or a certificate.
 */
@SpringBootTest(properties = [
    "app.merch.automation.enabled=false",
    "app.training.auto-assignment.initial-delay-ms=86400000",
])
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Testcontainers
class PermanentIntroCourseIntegrationTest {
    companion object {
        private val ADMIN = UUID.fromString("33333333-3333-4333-8333-333333333333")
        private val DEV_PROGRAM = UUID.fromString("44444444-4444-4444-8444-444444444444")
        private val DEV_VERSION = UUID.fromString("55555555-5555-4555-8555-555555555555")
        private val REAL_PROGRAM = UUID.fromString("66666666-6666-4666-8666-666666666666")
        private val INTRO_PROGRAM = UUID.fromString("e9a4f1c2-7b1d-4c55-9e0a-2f5d3c8b1a01")

        @Container @JvmStatic val postgres = PostgreSQLContainer("postgres:16-alpine")
            .withDatabaseName("permanent_intro_course_disposable")
            .withUsername("epharm").withPassword("synthetic-local-test-only").apply { start() }

        @JvmStatic @DynamicPropertySource fun props(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { postgres.jdbcUrl }
            registry.add("spring.datasource.username") { postgres.username }
            registry.add("spring.datasource.password") { postgres.password }
        }
    }

    @Autowired lateinit var enrollment: TrainingAutoAssignmentService
    @Autowired lateinit var jdbc: JdbcTemplate
    @Autowired lateinit var mapper: ObjectMapper
    @Autowired lateinit var mvc: MockMvc
    @Autowired lateinit var jwt: JwtService
    @Autowired lateinit var users: AdminUserRepository
    private var learnerSequence = 0

    private val migration: String =
        ClassPathResource("db/migration/V138__permanent_intro_course.sql").getContentAsString(Charsets.UTF_8)

    @BeforeEach fun seed() {
        jdbc.execute("TRUNCATE chains,admin_users,pharmacists,courses,training_programs CASCADE")
        learnerSequence = 0
        users.saveAndFlush(AdminUserEntity(id = ADMIN, email = "intro-owner@example.invalid",
            name = "Synthetic system admin", passwordHash = "synthetic-unused-hash", roleRaw = AdminRole.SYSTEM_ADMIN.name))
        // The developers' course as Dana saw it on 05.12.2026.
        jdbc.update("""INSERT INTO courses(id,title,status,lessons,duration_min,bonus,created_by)
            VALUES('crs_dev_test','Работа в ePharm','published',2,8,0,?)""", ADMIN.toString())
        jdbc.update("""INSERT INTO course_lessons(id,course_id,title,description,kind,content,order_no) VALUES
            ('dev-1','crs_dev_test','1. Как устроена экосистема INKAR','Связь PharmaPay, кассового модуля и мерчендайзинга.','text','ePharm объединяет обучение.',0),
            ('dev-2','crs_dev_test','2. Кассовый модуль','','text','Касса показывает задания Pharma Pay.',1)""")
        program(DEV_PROGRAM, DEV_VERSION, "crs_dev_test", "Работа в ePharm")
        // A real course that only mentions the old name: it stays, the word goes.
        jdbc.update("""INSERT INTO courses(id,title,status,lessons,duration_min,bonus,created_by,description)
            VALUES('crs_real','Петровакс','published',1,5,0,?,'Курс от партнёра PharmaPay')""", ADMIN.toString())
        jdbc.update("""INSERT INTO course_lessons(id,course_id,title,kind,content,order_no)
            VALUES('real-1','crs_real','Препараты','text','Отметьте продажу в PHARMAPAY.',0)""")
        program(REAL_PROGRAM, UUID.randomUUID(), "crs_real", "Петровакс")
        jdbc.update("INSERT INTO chains(id,name,color,\"group\",points) VALUES('intro-chain','Synthetic','#000000','pilot',0)")
        jdbc.update("""INSERT INTO pharmacies(id,name,chain_id,chain_name,city,district,addr,"group")
            VALUES('intro-pharmacy','Synthetic pharmacy','intro-chain','Synthetic','Synthetic city','','Synthetic','pilot')""")
    }

    @Test fun `the test course is withdrawn and the old name is gone from every course text`() {
        learner("watching", "active")
        learner("finished", "active")
        val open = assign("watching", DEV_VERSION, "in_progress")
        val done = assign("finished", DEV_VERSION, "completed")

        jdbc.execute(migration)

        assertThat(status("courses", "crs_dev_test")).isEqualTo("archived")
        assertThat(jdbc.queryForObject("SELECT status FROM training_programs WHERE id=?", String::class.java, DEV_PROGRAM)).isEqualTo("archived")
        assertThat(jdbc.queryForObject("SELECT status FROM training_assignments WHERE id=?", String::class.java, open)).isEqualTo("cancelled")
        assertThat(jdbc.queryForObject("SELECT status FROM training_assignments WHERE id=?", String::class.java, done)).isEqualTo("completed")
        assertThat(status("courses", "crs_real")).isEqualTo("published")
        assertThat(jdbc.queryForObject("SELECT status FROM training_programs WHERE id=?", String::class.java, REAL_PROGRAM)).isEqualTo("published")
        assertThat(jdbc.queryForObject("SELECT content FROM course_lessons WHERE id='real-1'", String::class.java))
            .isEqualTo("Отметьте продажу в ePharm.")
        assertThat(jdbc.queryForObject("SELECT description FROM course_lessons WHERE id='dev-1'", String::class.java))
            .isEqualTo("Связь ePharm, кассового модуля и мерчендайзинга.")
        val leftovers = jdbc.queryForObject("""SELECT
            (SELECT count(*) FROM courses WHERE (title||description) ~* 'pharma ?pay') +
            (SELECT count(*) FROM course_lessons WHERE (title||description||content||quiz_questions::text) ~* 'pharma ?pay') +
            (SELECT count(*) FROM training_programs WHERE (name||short_description||description) ~* 'pharma ?pay')""", Long::class.java)
        assertThat(leftovers).isZero()
    }

    @Test fun `the introduction is one published video and the migration can run again without duplicates`() {
        jdbc.execute(migration)
        jdbc.execute(migration)

        val course = jdbc.queryForMap("SELECT title,status,lessons FROM courses WHERE id='crs_epharm_intro'")
        assertThat(course).containsEntry("title", "Как работает ePharm").containsEntry("status", "published").containsEntry("lessons", 1)
        val lessons = jdbc.queryForList("SELECT kind,video_url,minimum_watch_pct FROM course_lessons WHERE course_id='crs_epharm_intro'")
        assertThat(lessons).hasSize(1)
        assertThat(lessons.single()).containsEntry("kind", "video")
            .containsEntry("video_url", "/media/kak-rabotaet-epharm.mp4").containsEntry("minimum_watch_pct", 80)
        val program = jdbc.queryForMap("SELECT status,auto_assign_all,issues_certificate,created_by FROM training_programs WHERE id=?", INTRO_PROGRAM)
        assertThat(program).containsEntry("status", "published").containsEntry("auto_assign_all", true)
            .containsEntry("issues_certificate", false).containsEntry("created_by", ADMIN)
        assertThat(jdbc.queryForObject("SELECT count(*) FROM training_program_versions WHERE program_id=?", Int::class.java, INTRO_PROGRAM)).isEqualTo(1)
        assertThat(jdbc.queryForObject("SELECT count(*) FROM training_programs WHERE auto_assign_all", Int::class.java)).isEqualTo(1)
    }

    @Test fun `every registered pharmacist gets the introduction once, new ones later, with no deadline`() {
        learner("active", "active")
        learner("pending", "pending", password = null)
        learner("blocked", "blocked")
        jdbc.execute(migration)

        val first = enrollment.reconcilePermanent()
        assertThat(first.created).isEqualTo(2)
        assertThat(first.failed).isZero()
        val rows = jdbc.queryForList("""SELECT a.pharmacist_id,a.due_at,a.priority,a.status FROM training_assignments a
            JOIN training_program_versions v ON v.id=a.program_version_id WHERE v.program_id=? ORDER BY a.pharmacist_id""", INTRO_PROGRAM)
        assertThat(rows.map { it["pharmacist_id"] }).containsExactly("active", "pending")
        assertThat(rows).allSatisfy {
            assertThat(it["due_at"]).isNull()
            assertThat(it["priority"]).isEqualTo("normal")
            assertThat(it["status"]).isEqualTo("not_started")
        }
        assertThat(jdbc.queryForObject("SELECT count(*) FROM training_notifications WHERE event_type LIKE 'training_deadline%'", Int::class.java)).isZero()

        assertThat(enrollment.reconcilePermanent().created).isZero()
        learner("registered-later", "pending", password = null)
        assertThat(enrollment.reconcilePermanent().created).isEqualTo(1)
        assertThat(enrollment.reconcilePermanent().created).isZero()
    }

    @Test fun `a withdrawn introduction enrolls nobody and never stops on its own failure`() {
        learner("active", "active")
        jdbc.execute(migration)
        jdbc.update("UPDATE courses SET status='archived' WHERE id='crs_epharm_intro'")

        val run = enrollment.reconcilePermanent()
        assertThat(run.created).isZero()
        assertThat(run.failed).isEqualTo(1)
        assertThat(jdbc.queryForObject("SELECT count(*) FROM training_assignments", Int::class.java)).isZero()
    }

    @Test fun `watching the video completes the introduction without a certificate and the cabinet promises none`() {
        learner("viewer", "active")
        jdbc.update("UPDATE pharmacists SET course_reviewer=true WHERE id='viewer'") // no real-time wait in a test
        jdbc.execute(migration)
        enrollment.reconcilePermanent()
        val token = jwt.issuePharmacistToken("viewer", "Synthetic viewer",
            jdbc.queryForObject("SELECT phone FROM pharmacists WHERE id='viewer'", String::class.java)!!)

        val before = mapper.readTree(mvc.perform(get("/api/mobile/training").header("Authorization", "Bearer $token"))
            .andReturn().response.contentAsByteArray)["assignments"].single()
        assertThat(before["issuesCertificate"].asBoolean()).isFalse()
        assertThat(before["dueAt"].isNull).isTrue()
        val assignmentId = before["id"].asText()
        val stageId = before["stages"].single()["id"].asText()

        val response = mvc.perform(patch("/api/mobile/training/assignments/$assignmentId/stages/$stageId/lessons/lsn_epharm_intro_video")
            .header("Authorization", "Bearer $token").contentType(MediaType.APPLICATION_JSON)
            .content("""{"progressPct":100,"positionSeconds":189,"mediaDurationSeconds":189}""")).andReturn().response
        assertThat(response.status).describedAs(response.contentAsString).isEqualTo(200)
        val after = mapper.readTree(response.contentAsByteArray)
        assertThat(after["status"].asText()).isEqualTo("completed")
        assertThat(after["certificate"].isNull).isTrue()
        assertThat(jdbc.queryForObject("SELECT count(*) FROM training_certificates", Int::class.java)).isZero()
        // Once is enough: a finished introduction is never handed out again.
        assertThat(enrollment.reconcilePermanent().created).isZero()
    }

    @Test fun `an ordinary program still issues its certificate`() {
        learner("student", "active")
        jdbc.update("UPDATE pharmacists SET course_reviewer=true WHERE id='student'")
        val assignment = assign("student", DEV_VERSION, "not_started")
        val stage = UUID.randomUUID()
        jdbc.update("""INSERT INTO training_assignment_stages(id,assignment_id,program_stage_id,status)
            SELECT ?,?,id,'available' FROM training_program_stages WHERE version_id=?""", stage, assignment, DEV_VERSION)
        val token = jwt.issuePharmacistToken("student", "Synthetic student",
            jdbc.queryForObject("SELECT phone FROM pharmacists WHERE id='student'", String::class.java)!!)
        for (lesson in listOf("dev-1", "dev-2")) {
            val response = mvc.perform(patch("/api/mobile/training/assignments/$assignment/stages/$stage/lessons/$lesson")
                .header("Authorization", "Bearer $token").contentType(MediaType.APPLICATION_JSON)
                .content("""{"progressPct":100}""")).andReturn().response
            assertThat(response.status).describedAs(response.contentAsString).isEqualTo(200)
        }
        assertThat(jdbc.queryForObject("SELECT count(*) FROM training_certificates WHERE assignment_id=?", Int::class.java, assignment)).isEqualTo(1)
    }

    private fun program(id: UUID, version: UUID, course: String, name: String) {
        jdbc.update("""INSERT INTO training_programs(id,name,allowed_formats,status,created_by,normative_days)
            VALUES(?,?,'online','published',?,14)""", id, name, ADMIN)
        jdbc.update("""INSERT INTO training_program_versions(id,program_id,version_no,allowed_formats,online_course_id,snapshot_json,created_by)
            VALUES(?,?,1,'online',?,'{}',?)""", version, id, course, ADMIN)
        jdbc.update("""INSERT INTO training_program_stages(id,version_id,stage_key,type,title,order_no,applicable_formats)
            VALUES(?,?,'online','online_course','Synthetic online stage',0,'online')""", UUID.randomUUID(), version)
    }

    private fun assign(pharmacist: String, version: UUID, status: String): UUID {
        val id = UUID.randomUUID()
        jdbc.update("""INSERT INTO training_assignments(id,program_version_id,pharmacist_id,status,assigned_by,format)
            VALUES(?,?,?,?,?,'online')""", id, version, pharmacist, status, ADMIN)
        return id
    }

    private fun status(table: String, id: String): String =
        jdbc.queryForObject("SELECT status FROM $table WHERE id=?", String::class.java, id)!!

    private fun learner(id: String, status: String, password: String? = "synthetic-unused-hash") {
        learnerSequence++
        jdbc.update("""INSERT INTO pharmacists(id,name,iin,phone,password_hash,pharmacy_id,pharmacy_name,city,status,balance,tier)
            VALUES(?,?,?,?,?,'intro-pharmacy','Synthetic pharmacy','Synthetic city',?,0,'Silver')""", id, "Synthetic $id",
            learnerSequence.toString().padStart(12, '0'), "+7" + learnerSequence.toString().padStart(10, '0'), password, status)
    }
}
