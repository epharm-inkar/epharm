package kz.epharm.pharmacists

import kz.epharm.pharmacists.service.StandardNSellerBackfill
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.context.ActiveProfiles
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.testcontainers.containers.PostgreSQLContainer
import org.testcontainers.junit.jupiter.Container
import org.testcontainers.junit.jupiter.Testcontainers
import java.sql.Timestamp
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.UUID

/**
 * Real PostgreSQL, synthetic data: receipts without a seller get the directory person once Standard-N has the IIN
 * (08.12.2026, replaces the hand-run ink209-recount SQL).
 */
@SpringBootTest
@ActiveProfiles("test")
@Testcontainers
class StandardNSellerBackfillIntegrationTest {
    companion object {
        @Container @JvmStatic
        val postgres = PostgreSQLContainer<Nothing>("postgres:16-alpine").apply { start() }

        @JvmStatic @DynamicPropertySource
        fun props(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { postgres.jdbcUrl }
            registry.add("spring.datasource.username") { postgres.username }
            registry.add("spring.datasource.password") { postgres.password }
        }
    }

    @Autowired private lateinit var jdbc: JdbcTemplate
    @Autowired private lateinit var backfill: StandardNSellerBackfill

    private val pharmacy = "sb-pharmacy"
    private val other = "sb-other"
    private val iin = "900115300021"

    @BeforeEach fun setup() {
        jdbc.execute("TRUNCATE pos_sales, standardn_pharmacist_directory, pharmacists CASCADE")
        jdbc.update("DELETE FROM pharmacies WHERE id IN ('sb-pharmacy', 'sb-other')")
        jdbc.update("""INSERT INTO chains(id,name,"group") VALUES ('sb-chain','Synthetic','pilot') ON CONFLICT DO NOTHING""")
        pharmacyRow(pharmacy, "Synthetic Мустафина 13", 8201)
        pharmacyRow(other, "Synthetic Есенберлина 18", 8202)
    }

    private fun pharmacyRow(id: String, name: String, profile: Long) = jdbc.update(
        """INSERT INTO pharmacies(id,name,chain_id,chain_name,city,"group",standardn_profile_id,standardn_profile_source)
           VALUES (?, ?, 'sb-chain', 'Synthetic', 'Астана', 'pilot', ?, 'manual')""",
        id, name, profile,
    )

    private fun directory(profile: Long, user: Long, personIin: String = iin, name: String = "Синтетическая Гульбану") = jdbc.update(
        """INSERT INTO standardn_pharmacist_directory(directory_key,source_profile_id,source_user_id,iin,full_name,source_status)
           VALUES (?, ?, ?, ?, ?, 0)""",
        "$profile:$user", profile, user, personIin, name,
    )

    private fun sale(at: String = pharmacy, user: String = "28", daysAgo: Long = 1, seller: String? = null): String {
        val id = UUID.randomUUID().toString()
        jdbc.update(
            """INSERT INTO pos_sales (id, pharmacist_id, pharmacy_id, total_amount, items, printed_at, pharmacist_source,
                   reported_pharmacist_id, device_id)
               VALUES (?, ?, ?, 1000, '[]'::jsonb, ?, ?, ?, 'KASSA1')""",
            id, seller ?: "", at, Timestamp.from(Instant.now().minus(daysAgo, ChronoUnit.DAYS)),
            if (seller == null) "standardn_unmapped" else "posm_internal", user,
        )
        return id
    }

    private fun sellerOf(sale: String): String? =
        jdbc.queryForObject("SELECT NULLIF(pharmacist_id, '') FROM pos_sales WHERE id = ?", String::class.java, sale)

    private fun card(): Map<String, Any?> =
        jdbc.queryForMap("SELECT id, name, status, pharmacy_id FROM pharmacists WHERE iin = ?", iin)

    @Test fun `IIN entered in Standard-N - earlier receipts get a new card, once`() {
        val first = sale(); val second = sale(daysAgo = 3)
        directory(8201, 28)

        val result = backfill.run()

        assertEquals(2, result.receipts)
        assertEquals(1, result.people)
        val card = card()
        assertEquals("active", card["status"])
        assertEquals(pharmacy, card["pharmacy_id"])
        assertEquals("Синтетическая Гульбану", card["name"])
        assertEquals(card["id"], sellerOf(first))
        assertEquals(card["id"], sellerOf(second))
        assertEquals("standardn_directory",
            jdbc.queryForObject("SELECT pharmacist_source FROM pos_sales WHERE id = ?", String::class.java, first))
        assertEquals(0, backfill.run().receipts, "a second run changes nothing")
    }

    @Test fun `an existing card is reused, receipts of two pharmacies go to the same person`() {
        jdbc.update(
            """INSERT INTO pharmacists (id, name, iin, phone, pharmacy_id, pharmacy_name, city, tier, status, joined_at)
               VALUES ('sb-card', 'Синтетическая Гульбану', ?, '+77000000002', ?, 'Synthetic Мустафина 13', 'Астана', 'Silver', 'active', CURRENT_DATE)""",
            iin, pharmacy,
        )
        val here = sale(); val there = sale(at = other, user = "5")
        directory(8201, 28); directory(8202, 5)

        assertEquals(2, backfill.run().receipts)
        assertEquals("sb-card", sellerOf(here))
        assertEquals("sb-card", sellerOf(there))
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM pharmacists WHERE iin = ?", Int::class.java, iin))
    }

    @Test fun `shared login, no IIN, a blocked card or an old receipt stay without a seller`() {
        val shared = sale(user = "-1")
        directory(8201, -1, personIin = "900115300055", name = "Общий вход") // the shared login never gets a seller
        val noIin = sale() // user 28 has no IIN in Standard-N: the directory has no row for it
        val old = sale(user = "7", daysAgo = 40); directory(8201, 7, personIin = "900115300039", name = "Синтетическая Старая")
        assertEquals(0, backfill.run().receipts)
        assertNull(sellerOf(shared)); assertNull(sellerOf(noIin)); assertNull(sellerOf(old))

        directory(8201, 28)
        jdbc.update(
            """INSERT INTO pharmacists (id, name, iin, phone, pharmacy_id, pharmacy_name, city, tier, status, joined_at)
               VALUES ('sb-blocked', 'Синтетическая Гульбану', ?, '+77000000003', ?, 'Synthetic Мустафина 13', 'Астана', 'Silver', 'blocked', CURRENT_DATE)""",
            iin, pharmacy,
        )
        assertEquals(0, backfill.run().receipts)
        assertNull(sellerOf(noIin))
    }

    @Test fun `a receipt that already has a seller is never changed`() {
        jdbc.update(
            """INSERT INTO pharmacists (id, name, iin, phone, pharmacy_id, pharmacy_name, city, tier, status, joined_at)
               VALUES ('sb-someone', 'Синтетическая Другая', '900115300047', '+77000000004', ?, 'Synthetic Мустафина 13', 'Астана', 'Silver', 'active', CURRENT_DATE)""",
            pharmacy,
        )
        val taken = sale(seller = "sb-someone")
        directory(8201, 28)

        assertEquals(0, backfill.run().receipts)
        assertEquals("sb-someone", sellerOf(taken))
    }
}
