package kz.epharm.rules

import kz.epharm.promo.repository.PromoWindowLookup
import kz.epharm.rules.repository.RuleRepository
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.context.ActiveProfiles
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import org.testcontainers.containers.PostgreSQLContainer
import org.testcontainers.junit.jupiter.Container
import org.testcontainers.junit.jupiter.Testcontainers
import java.time.LocalDate

/**
 * The shared rule and campaign snapshots (04.12.2026) must never show a till a stale rule or campaign:
 * a committed change is visible to the next read-only call, and a read/write transaction sees its own writes.
 */
@SpringBootTest
@ActiveProfiles("test")
@Testcontainers
class RuleAndPromoSnapshotIntegrationTest {
    companion object {
        @Container @JvmStatic
        val postgres: PostgreSQLContainer<*> = PostgreSQLContainer("postgres:16-alpine")
            .withDatabaseName("rule_snapshot_test").withUsername("epharm").withPassword("epharm_test")
            .apply { start() }

        @JvmStatic @DynamicPropertySource
        fun properties(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { postgres.jdbcUrl }
            registry.add("spring.datasource.username") { postgres.username }
            registry.add("spring.datasource.password") { postgres.password }
        }
    }

    @Autowired private lateinit var rules: RuleRepository
    @Autowired private lateinit var promos: PromoWindowLookup
    @Autowired private lateinit var jdbc: JdbcTemplate
    @Autowired private lateinit var txManager: PlatformTransactionManager

    private val readOnly by lazy { TransactionTemplate(txManager).apply { isReadOnly = true } }
    private val readWrite by lazy { TransactionTemplate(txManager) }

    private fun activeRuleIds(): Set<String> =
        readOnly.execute { rules.findActiveMatchReferences().map { it.id }.toSet() }!!

    @BeforeEach
    fun seed() {
        jdbc.update("INSERT INTO products(id,name,brand,vendor,mnn,price,barcode) VALUES ('snap_p','Snap','','','',100,'snap-code')")
        jdbc.update("""
            INSERT INTO rules(id,type,status,trigger,recommend)
            VALUES ('snap_r1','crosssell','active','{"kind":"product","value":"snap_p"}','snap_p')
        """.trimIndent())
        jdbc.update("INSERT INTO promos(id,title,status,brand) VALUES ('snap_c','Snap campaign','active','Snap')")
    }

    @AfterEach
    fun clean() {
        jdbc.update("DELETE FROM rules WHERE id LIKE 'snap_%'")
        jdbc.update("DELETE FROM promos WHERE id LIKE 'snap_%'")
        jdbc.update("DELETE FROM products WHERE id LIKE 'snap_%'")
    }

    @Test
    fun `read-only callers see a committed rule change on the next call`() {
        assertThat(activeRuleIds()).contains("snap_r1")
        assertThat(activeRuleIds()).contains("snap_r1") // served from the snapshot

        jdbc.update("""
            INSERT INTO rules(id,type,status,trigger,recommend)
            VALUES ('snap_r2','crosssell','active','{"kind":"product","value":"snap_p"}','snap_p')
        """.trimIndent())
        assertThat(activeRuleIds()).contains("snap_r1", "snap_r2")

        jdbc.update("UPDATE rules SET status = 'paused', updated_at = now() + interval '1 second' WHERE id = 'snap_r1'")
        assertThat(activeRuleIds()).contains("snap_r2").doesNotContain("snap_r1")

        jdbc.update("DELETE FROM rules WHERE id = 'snap_r2'")
        assertThat(activeRuleIds()).doesNotContain("snap_r1", "snap_r2")
    }

    @Test
    fun `a read-write transaction sees its own uncommitted rule and the snapshot does not keep it`() {
        assertThat(activeRuleIds()).contains("snap_r1")
        readWrite.execute { status ->
            jdbc.update("""
                INSERT INTO rules(id,type,status,trigger,recommend)
                VALUES ('snap_uncommitted','crosssell','active','{"kind":"product","value":"snap_p"}','snap_p')
            """.trimIndent())
            assertThat(rules.findActiveMatchReferences().map { it.id }).contains("snap_uncommitted")
            status.setRollbackOnly()
        }
        assertThat(activeRuleIds()).contains("snap_r1").doesNotContain("snap_uncommitted")
    }

    @Test
    fun `a read-write transaction that has not written shares the committed snapshot and sees later commits`() {
        assertThat(activeRuleIds()).contains("snap_r1")
        assertThat(readWrite.execute { rules.findActiveMatchReferences().map { it.id } }).contains("snap_r1")
        jdbc.update("UPDATE rules SET status = 'paused', updated_at = now() + interval '1 second' WHERE id = 'snap_r1'")
        assertThat(readWrite.execute { rules.findActiveMatchReferences().map { it.id } }).doesNotContain("snap_r1")
        assertThat(activeRuleIds()).doesNotContain("snap_r1")
    }

    @Test
    fun `campaign windows follow a committed status change`() {
        val today = LocalDate.of(2026, 12, 4)
        fun runs() = readOnly.execute { promos.windows(listOf("snap_c"))["snap_c"]?.runsOn(today, pilotTill = false) }
        assertThat(runs()).isTrue()
        assertThat(runs()).isTrue()

        jdbc.update("UPDATE promos SET status = 'paused', updated_at = now() + interval '1 second' WHERE id = 'snap_c'")
        assertThat(runs()).isFalse()

        jdbc.update("UPDATE promos SET status = 'active', pilot_only = true, updated_at = now() + interval '2 seconds' WHERE id = 'snap_c'")
        assertThat(runs()).isFalse()
        assertThat(readOnly.execute { promos.windows(listOf("snap_c"))["snap_c"]?.runsOn(today, pilotTill = true) }).isTrue()

        jdbc.update("UPDATE promos SET pilot_only = false, date_end = '2026-12-03', updated_at = now() + interval '3 seconds' WHERE id = 'snap_c'")
        assertThat(runs()).isFalse()
        assertThat(readOnly.execute { promos.windows(listOf("missing")) }).isEmpty()
    }
}
