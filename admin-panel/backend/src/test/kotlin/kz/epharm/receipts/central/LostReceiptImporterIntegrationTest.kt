package kz.epharm.receipts.central

import com.fasterxml.jackson.databind.ObjectMapper
import java.math.BigDecimal
import java.sql.Timestamp
import java.time.LocalDate
import java.time.LocalDateTime
import java.util.UUID
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate
import org.springframework.test.context.ActiveProfiles
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.transaction.PlatformTransactionManager
import org.testcontainers.containers.PostgreSQLContainer
import org.testcontainers.junit.jupiter.Container
import org.testcontainers.junit.jupiter.Testcontainers

/**
 * Real PostgreSQL, a synthetic central Standard-N: the rules of the hand-run lost-receipt import of 02-08.12.2026,
 * now a server job (09.12.2026).
 */
@SpringBootTest
@ActiveProfiles("test")
@Testcontainers
class LostReceiptImporterIntegrationTest {
    companion object {
        @Container @JvmStatic
        val postgres = PostgreSQLContainer<Nothing>("postgres:16-alpine").apply { start() }

        @JvmStatic @DynamicPropertySource
        fun props(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { postgres.jdbcUrl }
            registry.add("spring.datasource.username") { postgres.username }
            registry.add("spring.datasource.password") { postgres.password }
        }

        const val A = "lr-a"
        const val B = "lr-b"
        const val C = "lr-c"
    }

    @Autowired private lateinit var jdbc: JdbcTemplate
    @Autowired private lateinit var named: NamedParameterJdbcTemplate
    @Autowired private lateinit var mapper: ObjectMapper
    @Autowired private lateinit var transactions: PlatformTransactionManager

    private val day: LocalDate = LocalDate.now(LostReceiptImporter.ALMATY).minusDays(1)
    private val central = ArrayList<CentralReceipt>()
    private val profileOf = mapOf(A to 9301L, B to 9302L, C to 9303L)

    private fun importer() = LostReceiptImporter(named, { profiles, d ->
        assertEquals(day, d)
        central.filter { it.profileId in profiles }
    }, mapper, transactions)

    @BeforeEach fun setup() {
        jdbc.execute("TRUNCATE pos_sales, standardn_pharmacist_directory, posm_pharmacist_mappings, pharmacists CASCADE")
        jdbc.update("DELETE FROM pharmacies WHERE id LIKE 'lr-%'")
        jdbc.update("""INSERT INTO chains(id,name,"group") VALUES ('lr-chain','Synthetic','pilot') ON CONFLICT DO NOTHING""")
        for ((id, profile) in profileOf) {
            jdbc.update(
                """INSERT INTO pharmacies(id,name,chain_id,chain_name,city,"group",standardn_profile_id,standardn_profile_source)
                   VALUES (?, ?, 'lr-chain', 'Synthetic', 'Астана', 'pilot', ?, 'manual')""",
                id, "Synthetic $id", profile,
            )
        }
        central.clear()
    }

    private fun card(id: String, iin: String, pharmacy: String = A) = jdbc.update(
        """INSERT INTO pharmacists (id, name, iin, phone, pharmacy_id, pharmacy_name, city, tier, status, joined_at)
           VALUES (?, ?, ?, ?, ?, 'Synthetic', 'Астана', 'Silver', 'active', CURRENT_DATE)""",
        id, "Синтетическая $id", iin, "+7700" + iin.takeLast(7), pharmacy,
    )

    /** A receipt the till did send: its document id, and its line tells what the till calls part 555. */
    private fun arrived(pharmacy: String, doc: Long) = jdbc.update(
        """INSERT INTO pos_sales (id, pharmacist_id, pharmacy_id, total_amount, items, printed_at, pharmacist_source,
               reported_pharmacist_id, source_document_id, capture_source)
           VALUES (?, '', ?, 1500, CAST(? AS jsonb), ?, 'standardn_unmapped', '28', ?, 'standardn-print-log')""",
        UUID.randomUUID().toString(), pharmacy,
        """[{"qty":1,"sku":"555","name":"Тестовый препарат 10 мг","price":1500,"total":1500,"barcode":"4870001000011","productId":"prod-1"}]""",
        Timestamp.valueOf(day.atTime(10, 0)), doc,
    )

    private fun doc(
        pharmacy: String, id: Long, register: String = "R1", user: Long? = 28, sum: String = "-1500",
        lines: List<CentralReceiptLine> = listOf(line()),
    ) {
        central += CentralReceipt(profileOf.getValue(pharmacy), id, day.atTime(12, 0), BigDecimal(sum), register, user, lines)
    }

    private fun line(part: Long = 555, qty: String = "-1", sum: String = "-1500", barcode: String? = null) =
        CentralReceiptLine(part, BigDecimal(qty), BigDecimal("1500"), BigDecimal(sum), barcode, null, null, null, "SN name $part")

    private fun row(pharmacy: String, doc: Long): Map<String, Any?>? = jdbc.queryForList(
        """SELECT pharmacist_id, pharmacist_source, reported_pharmacist_id, total_amount, items::text AS items, seller_iin,
                  capture_source, printed_at FROM pos_sales WHERE pharmacy_id = ? AND source_document_id = ?""",
        pharmacy, doc,
    ).singleOrNull()

    @Test fun `a lost receipt of a till with ePharm is moved with its seller, a register without ePharm is not`() {
        card("lr-card", "900115300021")
        jdbc.update(
            """INSERT INTO standardn_pharmacist_directory(directory_key,source_profile_id,source_user_id,iin,full_name,source_status)
               VALUES ('9301:28', 9301, 28, '900115300021', 'Синтетическая', 0)""",
        )
        arrived(A, 100)
        doc(A, 100)
        doc(A, 101)
        doc(A, 102, register = "R2")
        doc(A, 105, user = -1, lines = listOf(line(part = 777, barcode = "4870009999999")))

        val report = importer().import(day)

        assertEquals(1, report.arrived)
        assertEquals(1, report.tillWithoutEpharm)
        assertEquals(2, report.inserted)
        val moved = row(A, 101)!!
        assertEquals("lr-card", moved["pharmacist_id"])
        assertEquals("standardn_directory", moved["pharmacist_source"])
        assertEquals("900115300021", moved["seller_iin"])
        assertEquals("standardn-central-import", moved["capture_source"])
        assertEquals(1500L, (moved["total_amount"] as Number).toLong())
        val item = mapper.readTree(moved["items"] as String)[0]
        assertEquals("Тестовый препарат 10 мг", item["name"].asText(), "the till's own name for the part wins")
        assertEquals("4870001000011", item["barcode"].asText())
        assertEquals("prod-1", item["productId"].asText())
        assertEquals(1, item["qty"].asInt())
        assertEquals(true, item["qty"].isIntegralNumber)
        assertEquals(
            LostReceiptImporter.saleId(A, 101),
            jdbc.queryForObject("SELECT id FROM pos_sales WHERE source_document_id = 101", String::class.java),
        )

        val shared = row(A, 105)!!
        assertEquals("", shared["pharmacist_id"], "the shared login -1 never gets a seller")
        assertEquals("standardn_unmapped", shared["pharmacist_source"])
        assertEquals("4870009999999", mapper.readTree(shared["items"] as String)[0]["barcode"].asText())
        assertNull(row(A, 102), "a second register without ePharm is never credited")

        assertEquals(0, importer().import(day).inserted, "a second run inserts nothing")
    }

    @Test fun `returns, broken documents and two pharmacies of one profile are skipped`() {
        arrived(A, 100)
        doc(A, 100)
        doc(A, 103, sum = "1500", lines = listOf(line(qty = "1", sum = "1500")))
        doc(A, 104, sum = "-3000")
        jdbc.update("UPDATE pharmacies SET standardn_profile_id = 9301 WHERE id = ?", C)
        val report = importer().import(day)

        assertEquals(0, report.inserted)
        assertEquals(1, report.arrived)
        assertEquals(2, report.skipped["two pharmacies of one profile"], report.skipped.toString())
    }

    @Test fun `return and mismatched lines are skipped, the explicit mapping wins`() {
        card("lr-mapped", "900115300039")
        jdbc.update(
            """INSERT INTO posm_pharmacist_mappings (id, pharmacy_id, external_user_id, pharmacist_id, active)
               VALUES (?, ?, '7', 'lr-mapped', true)""",
            UUID.randomUUID(), A,
        )
        arrived(A, 100)
        doc(A, 100)
        doc(A, 103, sum = "1500", lines = listOf(line(qty = "1", sum = "1500")))
        doc(A, 104, sum = "-3000")
        doc(A, 106, user = 7)

        val report = importer().import(day)

        assertEquals(1, report.inserted)
        assertEquals(1, report.skipped["not a whole sale"], report.skipped.toString())
        assertEquals(1, report.skipped["lines and document differ"], report.skipped.toString())
        assertEquals("lr-mapped", row(A, 106)!!["pharmacist_id"])
        assertEquals("standardn_explicit_mapping", row(A, 106)!!["pharmacist_source"])
    }

    @Test fun `a forced profile counts only with a single register, a dry run writes nothing`() {
        doc(B, 200)
        doc(C, 300, register = "R1")
        doc(C, 301, register = "R2")

        assertEquals(0, importer().import(day).inserted, "without the force no till of B or C sent anything")
        val dry = importer().import(day, setOf(9302, 9303), dryRun = true)
        assertEquals(0, dry.inserted)
        assertNull(row(B, 200))

        val report = importer().import(day, setOf(9302, 9303))
        assertEquals(1, report.inserted)
        assertEquals(LocalDateTime.of(day, java.time.LocalTime.NOON),
            (row(B, 200)!!["printed_at"] as java.sql.Timestamp).toInstant().atZone(LostReceiptImporter.ALMATY).toLocalDateTime())
        assertNull(row(C, 300))
        assertNull(row(C, 301))
    }

    @Test fun `with all tills every register is credited, a receipt that arrived under another pharmacy is not doubled`() {
        doc(A, 400, register = "R2")
        doc(B, 500)
        doc(B, 501)
        // The till of B is linked to C by mistake: its receipt 501 arrived there, same document and sum.
        arrived(C, 501)

        assertEquals(0, importer().import(day).inserted, "off: registers without ePharm stay out")

        val report = importer().import(day, allTills = true)
        assertEquals(2, report.inserted)
        assertEquals("standardn-central-import", row(A, 400)!!["capture_source"])
        assertEquals("standardn-central-import", row(B, 500)!!["capture_source"])
        assertNull(row(B, 501), "a receipt already in ePharm under another pharmacy is not doubled")
        assertEquals(1, report.skipped["arrived under another pharmacy"], report.skipped.toString())
        assertEquals(0, importer().import(day, allTills = true).inserted, "a second run inserts nothing")
    }

    @Test fun `numbers are rounded as the till rounds`() {
        assertEquals(2L, LostReceiptImporter.whole(BigDecimal("1.5")))
        assertEquals(-2L, LostReceiptImporter.whole(BigDecimal("-1.5")))
        assertEquals("4870001000011", LostReceiptImporter.barcode(listOf(null, " ", "ABC", "4870001000011")))
        assertEquals("ABC", LostReceiptImporter.barcode(listOf(null, "ABC")))
        assertEquals(1L, LostReceiptImporter.quantity(BigDecimal("1.000")))
        assertEquals(0.5, LostReceiptImporter.quantity(BigDecimal("0.50")))
        assertEquals(setOf(142L, 157L), LostReceiptJob.parseProfiles(" 142, 157,,x"))
    }
}
