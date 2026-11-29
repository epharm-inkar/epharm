package kz.epharm.mobile.earn

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.context.ActiveProfiles
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.transaction.annotation.Transactional
import org.testcontainers.containers.PostgreSQLContainer
import org.testcontainers.junit.jupiter.Container
import org.testcontainers.junit.jupiter.Testcontainers
import java.sql.Timestamp
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.UUID

/**
 * The bonus is for any sale of a matrix product, suggested or not (28.11.2026): a receipt line finds the matrix
 * through its barcode in the active Standard-N catalogue snapshot, and pieces of a pack earn their share.
 */
@SpringBootTest
@ActiveProfiles("test")
@Testcontainers
@Transactional
class EarnSaleBonusIntegrationTest {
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
    }

    @Autowired private lateinit var jdbc: JdbcTemplate
    @Autowired private lateinit var data: EarnData

    private val now = Instant.now()
    private val month = DateTimeFormatter.ofPattern("yyyy-MM").withZone(ZoneId.of("Asia/Almaty")).format(now)

    private fun pharmacist(id: String, iin: String) = jdbc.update(
        """
        insert into pharmacists (id, name, iin, phone, city, tier, status, joined_at, created_at, updated_at, account_source)
        values (?, ?, ?, ?, 'Алматы', 'Silver', 'active', current_date, now(), now(), 'registration')
        """.trimIndent(),
        id, "Тестова $id Ивановна", iin, "+7701${iin.takeLast(7)}",
    )

    private fun sale(pharmacistId: String, items: String, at: Instant = now.minus(1, ChronoUnit.HOURS)) = jdbc.update(
        "insert into pos_sales (id, pharmacist_id, pharmacy_id, total_amount, items, printed_at, pharmacist_source) values (?, ?, 'ph_bonus', 100, ?::jsonb, ?, 'posm_internal')",
        "sale_${UUID.randomUUID()}", pharmacistId, items, Timestamp.from(at),
    )

    private fun catalogue() {
        val active = UUID.randomUUID()
        val stale = UUID.randomUUID()
        for (snapshot in listOf(active, stale)) {
            jdbc.update(
                "insert into acc_catalog_snapshots(id,sha256,source_name,item_count,barcode_count) values(?,?,?,?,?)",
                snapshot, UUID.randomUUID().toString().replace("-", "").repeat(2), "bonus.xlsx", 2, 2,
            )
        }
        jdbc.update("insert into acc_catalog_barcodes(snapshot_id,ware_id,barcode) values(?,?,?)", active, "aaaaaaaa-0000-4000-8000-000000000001", "4600001")
        jdbc.update("insert into acc_catalog_barcodes(snapshot_id,ware_id,barcode) values(?,?,?)", active, "bbbbbbbb-0000-4000-8000-000000000002", "4600002")
        // An old snapshot maps another barcode to the same product: it must not count.
        jdbc.update("insert into acc_catalog_barcodes(snapshot_id,ware_id,barcode) values(?,?,?)", stale, "aaaaaaaa-0000-4000-8000-000000000001", "4600099")
        jdbc.update("update acc_catalog_state set active_snapshot_id=? where singleton=1", active)
        jdbc.update("insert into sales_premium_matrix(period, ware_id, name, bonus_per_pack) values (?, 'AAAAAAAA-0000-4000-8000-000000000001', 'Полиоксидоний', 200)", month)
        jdbc.update("insert into sales_premium_matrix(period, ware_id, name, bonus_per_pack) values (?, 'BBBBBBBB-0000-4000-8000-000000000002', 'Лонгидаза', 100)", month)
    }

    @Test
    fun `every sale of a matrix product earns its bonus, other lines and old snapshots do not`() {
        catalogue()
        pharmacist("ph_bonus_a", "990101400001")
        pharmacist("ph_bonus_b", "990101400002")
        sale("ph_bonus_a", """[{"barcode":"4600001","name":"Полиоксидоний","qty":2},{"barcode":"111","name":"Шприц","qty":1}]""")
        sale("ph_bonus_a", """[{"barcode":"4600002","name":"Лонгидаза","qty":0.5}]""")
        sale("ph_bonus_a", """[{"barcode":"4600099","name":"Полиоксидоний","qty":1}]""")
        sale("ph_bonus_a", """[{"barcode":"4600001","name":"Полиоксидоний","qty":1}]""", now.minus(40, ChronoUnit.DAYS))
        sale("ph_bonus_b", """[{"barcode":"4600002","name":"Лонгидаза","qty":1}]""")

        val since = now.minus(1, ChronoUnit.DAYS)
        assertEquals(450L to 2, data.saleBonusTotals("ph_bonus_a", since))
        assertEquals(listOf("Лонгидаза", "Полиоксидоний").sorted(), data.saleBonusRecent("ph_bonus_a", since, 10).map { it.productName }.sorted())
        val leaders = data.leaders(since, byPharmacy = false)
        assertEquals(listOf("ph_bonus_a" to 450L, "ph_bonus_b" to 100L), leaders.map { it.id to it.earnedKzt })
        assertEquals(listOf("ph_bonus" to 550L), data.leaders(since, byPharmacy = true).map { it.id to it.earnedKzt })
    }
}
