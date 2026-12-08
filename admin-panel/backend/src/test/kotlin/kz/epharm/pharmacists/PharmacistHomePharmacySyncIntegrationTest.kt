package kz.epharm.pharmacists

import kz.epharm.pharmacists.service.PharmacistHomePharmacySync
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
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
import java.time.LocalDate
import java.time.ZoneId
import java.time.temporal.ChronoUnit
import java.util.UUID

/**
 * Real PostgreSQL, synthetic data: the card follows the pharmacy where the person sells (owner, 07.12.2026), and only
 * when the receipts and the Standard-N directory agree.
 */
@SpringBootTest
@ActiveProfiles("test")
@Testcontainers
class PharmacistHomePharmacySyncIntegrationTest {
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
    @Autowired private lateinit var sync: PharmacistHomePharmacySync

    private val ALMATY = ZoneId.of("Asia/Almaty")
    private val old = "hp-old"
    private val new = "hp-new"
    private val iin = "900115300013"
    private val person = "hp-person"

    @BeforeEach fun setup() {
        jdbc.execute("TRUNCATE pos_sales, standardn_pharmacist_directory, pharmacists CASCADE")
        jdbc.update("DELETE FROM pharmacies WHERE id IN ('hp-old', 'hp-new')")
        jdbc.update("""INSERT INTO chains(id,name,"group") VALUES ('hp-chain','Synthetic','pilot') ON CONFLICT DO NOTHING""")
        pharmacy(old, "Synthetic Каскелен 92А", "Каскелен", 8101)
        pharmacy(new, "Synthetic Узынагаш 51а", "Узынагаш", 8102)
        jdbc.update(
            """INSERT INTO pharmacists (id, name, iin, phone, pharmacy_id, pharmacy_name, city, tier, status, joined_at)
               VALUES (?, 'Синтетическая Айжан', ?, '+77000000001', ?, 'Synthetic Каскелен 92А', 'Каскелен', 'Silver', 'active', CURRENT_DATE)""",
            person, iin, old,
        )
    }

    private fun pharmacy(id: String, name: String, city: String, profile: Long) = jdbc.update(
        """INSERT INTO pharmacies(id,name,chain_id,chain_name,city,"group",standardn_profile_id,standardn_profile_source)
           VALUES (?, ?, 'hp-chain', 'Synthetic', ?, 'pilot', ?, 'manual')""",
        id, name, city, profile,
    )

    private fun directory(profile: Long) = jdbc.update(
        """INSERT INTO standardn_pharmacist_directory(directory_key,source_profile_id,source_user_id,iin,full_name,source_status)
           VALUES (?, ?, 34, ?, 'Синтетическая Айжан', 0)""",
        "$profile:34", profile, iin,
    )

    private fun sale(pharmacy: String, daysAgo: Long, count: Int = 3) = repeat(count) { i ->
        jdbc.update(
            """INSERT INTO pos_sales (id, pharmacist_id, pharmacy_id, total_amount, items, printed_at, pharmacist_source)
               VALUES (?, ?, ?, 1000, '[]'::jsonb, ?, 'posm_internal')""",
            UUID.randomUUID().toString(), person, pharmacy,
            // Noon in Almaty, so that minutes back never cross midnight into another day (the test failed at 00:22).
            Timestamp.from(LocalDate.now(ALMATY).minusDays(daysAgo).atTime(12, 0).atZone(ALMATY).toInstant()
                .minus(i.toLong(), ChronoUnit.MINUTES)),
        )
    }

    private fun cardPharmacy(): Map<String, Any?> =
        jdbc.queryForMap("SELECT pharmacy_id, pharmacy_name, city FROM pharmacists WHERE id = ?", person)

    @Test fun `moved to another pharmacy - the card follows, once`() {
        directory(8101); directory(8102)
        sale(old, daysAgo = 20)
        sale(new, daysAgo = 1); sale(new, daysAgo = 3)

        val moves = sync.run()

        assertEquals(1, moves.size)
        assertEquals(old, moves[0].fromPharmacyId)
        assertEquals(new, moves[0].toPharmacyId)
        assertEquals(mapOf("pharmacy_id" to new, "pharmacy_name" to "Synthetic Узынагаш 51а", "city" to "Узынагаш"), cardPharmacy())
        assertTrue(sync.run().isEmpty(), "a second run moves nobody")
    }

    @Test fun `still sells in her own pharmacy - the card stays`() {
        directory(8101); directory(8102)
        sale(old, daysAgo = 2, count = 1)
        sale(new, daysAgo = 1, count = 10); sale(new, daysAgo = 3, count = 10)

        assertTrue(sync.run().isEmpty())
        assertEquals(old, cardPharmacy()["pharmacy_id"])
    }

    @Test fun `the directory does not have her in that pharmacy - a till with another kit, the card stays`() {
        directory(8101)
        sale(new, daysAgo = 1); sale(new, daysAgo = 3)

        assertTrue(sync.run().isEmpty())
        assertEquals(old, cardPharmacy()["pharmacy_id"])
    }

    @Test fun `one day there is not a move yet`() {
        directory(8102)
        sale(new, daysAgo = 1, count = 50)

        assertTrue(sync.run().isEmpty())
        assertEquals(old, cardPharmacy()["pharmacy_id"])
    }

    @Test fun `a closed pharmacy or a blocked card never moves`() {
        directory(8102)
        sale(new, daysAgo = 1); sale(new, daysAgo = 3)
        jdbc.update("UPDATE pharmacies SET active = false WHERE id = ?", new)
        assertTrue(sync.run().isEmpty())

        jdbc.update("UPDATE pharmacies SET active = true WHERE id = ?", new)
        jdbc.update("UPDATE pharmacists SET status = 'blocked' WHERE id = ?", person)
        assertTrue(sync.run().isEmpty())
        assertEquals(old, cardPharmacy()["pharmacy_id"])
    }
}
