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
import java.time.temporal.ChronoUnit
import java.util.UUID

/**
 * The bonus is for any sale of the bonus list, suggested or not (28.11.2026). Since December 2026 the list is the active
 * promos by barcode; a November line finds that month's matrix through the active Standard-N catalogue snapshot.
 * Pieces of a pack earn their share.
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

    private val november: Instant = Instant.parse("2026-11-20T06:00:00Z")
    private val december: Instant = Instant.parse("2026-12-02T06:00:00Z")

    private fun pharmacist(id: String, iin: String) = jdbc.update(
        """
        insert into pharmacists (id, name, iin, phone, city, tier, status, joined_at, created_at, updated_at, account_source)
        values (?, ?, ?, ?, 'Алматы', 'Silver', 'active', current_date, now(), now(), 'registration')
        """.trimIndent(),
        id, "Тестова $id Ивановна", iin, "+7701${iin.takeLast(7)}",
    )

    private fun sale(pharmacistId: String, items: String, at: Instant) = jdbc.update(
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
        jdbc.update("insert into sales_premium_matrix(period, ware_id, name, bonus_per_pack) values ('2026-11', 'AAAAAAAA-0000-4000-8000-000000000001', 'Полиоксидоний', 200)")
        jdbc.update("insert into sales_premium_matrix(period, ware_id, name, bonus_per_pack) values ('2026-11', 'BBBBBBBB-0000-4000-8000-000000000002', 'Лонгидаза', 100)")
    }

    private fun promo(
        id: String, barcode: String?, barcodes: String, bonus: Int,
        status: String = "active", from: String? = "2026-11-25", to: String? = null,
    ) = jdbc.update(
        """
        insert into promos (id, title, status, brand, product_name, date_start, date_end, barcode, barcodes, tiers)
        values (?, ?, ?, 'Бренд', ?, ?::date, ?::date, ?, ?::jsonb, ?::jsonb)
        """.trimIndent(),
        id, id, status, id, from, to, barcode, barcodes, """[{"qty":1,"bonus":$bonus}]""",
    )

    @Test
    fun `every november sale of a matrix product earns its bonus, other lines and old snapshots do not`() {
        catalogue()
        pharmacist("ph_bonus_a", "990101400001")
        pharmacist("ph_bonus_b", "990101400002")
        sale("ph_bonus_a", """[{"barcode":"4600001","name":"Полиоксидоний","qty":2},{"barcode":"111","name":"Шприц","qty":1}]""", november)
        sale("ph_bonus_a", """[{"barcode":"4600002","name":"Лонгидаза","qty":0.5}]""", november)
        sale("ph_bonus_a", """[{"barcode":"4600099","name":"Полиоксидоний","qty":1}]""", november)
        sale("ph_bonus_a", """[{"barcode":"4600001","name":"Полиоксидоний","qty":1}]""", november.minus(40, ChronoUnit.DAYS))
        sale("ph_bonus_b", """[{"barcode":"4600002","name":"Лонгидаза","qty":1}]""", november)
        // The matrix belongs to its month, and the promos do not count in November, though they were already active.
        sale("ph_bonus_b", """[{"barcode":"4600002","name":"Лонгидаза","qty":1}]""", december)
        promo("promo_nov", "777", "[]", 900)
        sale("ph_bonus_b", """[{"barcode":"777","name":"Промо","qty":1}]""", Instant.parse("2026-11-30T18:59:00Z"))

        val since = november.minus(1, ChronoUnit.DAYS)
        assertEquals(450L to 2, data.saleBonusTotals("ph_bonus_a", since))
        assertEquals(listOf("Лонгидаза", "Полиоксидоний").sorted(), data.saleBonusRecent("ph_bonus_a", since, 10).map { it.productName }.sorted())
        val leaders = data.leaders(since, byPharmacy = false)
        assertEquals(listOf("ph_bonus_a" to 450L, "ph_bonus_b" to 100L), leaders.map { it.id to it.earnedKzt })
        assertEquals(listOf("ph_bonus" to 550L), data.leaders(since, byPharmacy = true).map { it.id to it.earnedKzt })
    }

    @Test
    fun `since december every sale of an active promo earns its first tier`() {
        pharmacist("ph_bonus_a", "990101400001")
        pharmacist("ph_bonus_b", "990101400002")
        promo("promo_a", "4600001", """["4600001","4600011"]""", 200)
        // The same barcode in two promos is paid once, by the highest bonus.
        promo("promo_b", "4600001", "[]", 150)
        promo("promo_paused", "4600003", "[]", 300, status = "paused")
        promo("promo_no_dates", "4600004", "[]", 50, from = null)
        promo("promo_ended", "4600005", "[]", 70, to = "2026-12-01")
        promo("promo_free", "4600006", "[]", 0)
        // The first minute of December in Almaty.
        sale("ph_bonus_a", """[{"barcode":"4600001","name":"А","qty":1}]""", Instant.parse("2026-11-30T19:00:00Z"))
        // Two equal lines of one receipt are two packs.
        sale("ph_bonus_a", """[{"barcode":"4600011","name":"А","qty":1},{"barcode":"4600011","name":"А","qty":1}]""", december)
        sale("ph_bonus_a", """[{"barcode":"4600004","name":"Б","qty":0.5}]""", december)
        sale("ph_bonus_a", """[{"barcode":"4600003","name":"Пауза","qty":1},{"barcode":"4600005","name":"Конец","qty":1}]""", december)
        sale("ph_bonus_a", """[{"barcode":"4600006","name":"Ноль","qty":1},{"name":"Без штрихкода","qty":1}]""", december)
        sale("ph_bonus_b", """[{"barcode":"4600005","name":"Конец","qty":2}]""", Instant.parse("2026-12-01T10:00:00Z"))

        val since = Instant.parse("2026-11-30T19:00:00Z")
        assertEquals(625L to 3, data.saleBonusTotals("ph_bonus_a", since))
        assertEquals(listOf("ph_bonus_a" to 625L, "ph_bonus_b" to 140L), data.leaders(since, byPharmacy = false).map { it.id to it.earnedKzt })
        assertEquals(listOf("ph_bonus" to 765L), data.leaders(since, byPharmacy = true).map { it.id to it.earnedKzt })
    }

    @Test
    fun `a promo sold under an internal Standard-N barcode is found by its exact name`() {
        pharmacist("ph_bonus_a", "990101400001")
        promo("Лифта 20мг таб №2", "8699514090120", "[]", 290)
        sale("ph_bonus_a", """[{"barcode":"8811000143411","name":"Лифта 20мг  таб №2","qty":1}]""", december)
        // The factory barcode of the same promo is still one bonus per line.
        sale("ph_bonus_a", """[{"barcode":"8699514090120","name":"Лифта 20мг таб №2","qty":1}]""", december)
        // The same internal code on another product, a similar name and a line without a name earn nothing.
        sale("ph_bonus_a", """[{"barcode":"8811000143411","name":"Унибром","qty":1}]""", december)
        sale("ph_bonus_a", """[{"barcode":"8811000143412","name":"Лифта 20мг таб №20","qty":1},{"barcode":"1","name":"","qty":1},{"qty":1}]""", december)

        assertEquals(580L to 2, data.saleBonusTotals("ph_bonus_a", Instant.parse("2026-11-30T19:00:00Z")))
    }
}
