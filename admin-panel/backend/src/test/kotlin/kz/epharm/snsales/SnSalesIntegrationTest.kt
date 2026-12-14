package kz.epharm.snsales

import java.math.BigDecimal
import java.time.Clock
import java.time.LocalDate
import java.time.ZoneOffset
import kz.epharm.dashboard.service.AnalyticsPeriod
import kz.epharm.finance.premium.StandardNSourceException
import kz.epharm.pharmacies.entity.ChainEntity
import kz.epharm.pharmacies.entity.PharmacyEntity
import kz.epharm.pharmacies.repository.ChainRepository
import kz.epharm.pharmacies.repository.PharmacyRepository
import kz.epharm.publicapi.PublicApiKeyService
import org.hamcrest.Matchers.hasItem
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.context.ActiveProfiles
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import org.testcontainers.containers.PostgreSQLContainer
import org.testcontainers.junit.jupiter.Container
import org.testcontainers.junit.jupiter.Testcontainers

/**
 * The whole Standard-N sales for the API (INK-527): a fake central database with two pharmacies, two suppliers, a return
 * and a sale without a batch; the job stores the compact rows, the API cuts them and puts ePharm's own figure next to them.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Testcontainers
class SnSalesIntegrationTest {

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

        const val KEY = "Test-standardn-key_2026!abcXYZ"
    }

    @Autowired private lateinit var mockMvc: MockMvc
    @Autowired private lateinit var jdbc: JdbcTemplate
    @Autowired private lateinit var store: SnSalesStore
    @Autowired private lateinit var keys: PublicApiKeyService
    @Autowired private lateinit var chains: ChainRepository
    @Autowired private lateinit var pharmacies: PharmacyRepository
    @Autowired private lateinit var network: kz.epharm.dashboard.service.SalesNetworkQuery

    private val today: LocalDate = LocalDate.now(AnalyticsPeriod.ALMATY)
    private val yesterday: LocalDate = today.minusDays(1)

    /** Standard-N as the job sees it; [down] plays the database closed at night. */
    private inner class FakeFeed : StandardNSalesFeed {
        var down = false
        val reads = mutableListOf<LocalDate>()

        override fun lines(day: LocalDate): List<SnLineGroup> {
            if (down) throw StandardNSourceException("closed")
            reads += day
            if (day != yesterday) return emptyList()
            return listOf(
                SnLineGroup(990201, "W-PARA", "TOO INKAR", 3, 3, BigDecimal("-3"), BigDecimal("-3000")),
                SnLineGroup(990201, "W-PARA", "TOO INKAR", 9, 1, BigDecimal("1"), BigDecimal("1000")),
                SnLineGroup(990201, "W-NURO", "АТАМИРАС", 3, 1, BigDecimal("-1"), BigDecimal("-5000")),
                SnLineGroup(990202, "W-PARA", "АТАМИРАС", 3, 1, BigDecimal("-2"), BigDecimal("-2000")),
                SnLineGroup(990202, null, "", 3, 1, BigDecimal("-1"), BigDecimal("-100")),
            )
        }

        override fun sellers(day: LocalDate): List<SnSellerGroup> {
            if (day != yesterday) return emptyList()
            return listOf(
                SnSellerGroup(990201, 5, "880000000201", "Айгерим", 3, 3, BigDecimal("-8000")),
                SnSellerGroup(990201, 5, "880000000201", "Айгерим", 9, 1, BigDecimal("1000")),
                SnSellerGroup(990202, 0, null, "", 3, 2, BigDecimal("-2100")),
            )
        }

        override fun products() = listOf(
            SnProduct("W-PARA", "Парацетамол 500 мг №10", "Химфарм", "Лекарственное средство", "N02BE01"),
            SnProduct("W-NURO", "Нурофен 200 мг №24", "Reckitt", "Лекарственное средство", "M01AE01", listOf("4600000000017", "4600000000024")),
        )

        override fun profiles() = listOf(
            SnProfile(990201, "Аптека 201", "Алматы", 0),
            SnProfile(990202, "Склад-аптека 202", "Астана", 0),
        )
    }

    private val feed = FakeFeed()
    private lateinit var job: SnSalesJob

    @BeforeEach
    fun seed() {
        listOf(
            "sn_sales_day", "sn_sales_sellers", "sn_sales_days", "sn_products", "sn_suppliers", "sn_profiles",
            "pharmacist_sales_daily", "pharmacy_divisions", "public_api_keys",
        ).forEach { jdbc.update("DELETE FROM $it") }
        jdbc.update("DELETE FROM pharmacists WHERE id = 'sn_aigerim'")
        jdbc.update("DELETE FROM pharmacies WHERE id IN ('ph_sn201')")
        chains.saveAndFlush(ChainEntity(id = "ch_sn", name = "Сеть", color = "#2A2BE2", points = 0))
        pharmacies.saveAndFlush(PharmacyEntity(id = "ph_sn201", name = "Аптека на Абая", chainId = "ch_sn", chainName = "Сеть", city = "Алматы"))
        jdbc.update("UPDATE pharmacies SET standardn_profile_id = 990201, standardn_profile_source = 'manual' WHERE id = 'ph_sn201'")
        jdbc.update("INSERT INTO pharmacy_divisions (standardn_profile_id, division, director) VALUES (990201, 3, 'Директор')")
        jdbc.update(
            "INSERT INTO pharmacists (id, name, iin, phone, pharmacy_id, pharmacy_name, city, tier, status, joined_at) " +
                "VALUES ('sn_aigerim', 'Айгерим', '880000000201', '+77000000201', 'ph_sn201', 'Аптека на Абая', 'Алматы', 'Silver', 'active', CURRENT_DATE)",
        )
        // ePharm itself saw one receipt of 5 000 there yesterday.
        jdbc.update(
            "INSERT INTO pharmacist_sales_daily (day, pharmacist_id, pharmacy_id, reported_name, receipts, amount, packs, promo_packs, promo_amount) " +
                "VALUES (?, 'sn_aigerim', 'ph_sn201', NULL, 1, 5000, 1, 0, 0)",
            java.sql.Date.valueOf(yesterday),
        )
        keys.set(KEY, "test")
        job = SnSalesJob(feed, store, enabled = true, keepDays = 3).also {
            it.clock = Clock.fixed(today.atTime(9, 0).toInstant(ZoneOffset.ofHours(5)), AnalyticsPeriod.ALMATY)
        }
    }

    @Test
    fun `the job reads yesterday, then the history, then rests, and a closed database changes nothing`() {
        feed.down = true
        job.tick()
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM sn_sales_days", Int::class.java))
        feed.down = false

        assertEquals(yesterday, job.step())
        assertEquals(today.minusDays(2), job.step())
        assertEquals(today.minusDays(3), job.step())
        assertNull(job.step())
        assertEquals(listOf(yesterday, today.minusDays(2), today.minusDays(3)), feed.reads)
        assertEquals(false, jdbc.queryForObject("SELECT final FROM sn_sales_days WHERE day = ?", Boolean::class.java, java.sql.Date.valueOf(yesterday)))

        // Read again, the day is replaced, not doubled.
        job.read(yesterday, final = true)
        assertEquals(2, jdbc.queryForObject("SELECT count(*) FROM sn_sales_day WHERE day = ?", Int::class.java, java.sql.Date.valueOf(yesterday)))
        assertEquals(
            10_100_00L,
            jdbc.queryForObject("SELECT sum(amount_tiyn) FROM sn_sales_day", Long::class.java),
        )
    }

    @Test
    fun `the API cuts the sales by supplier, product and place and shows what ePharm saw`() {
        job.step()
        val d = yesterday.toString()

        mockMvc.perform(get("/api/public/v1/standardn/sales").param("from", d).param("to", d))
            .andExpect(status().isUnauthorized)

        mockMvc.perform(get("/api/public/v1/standardn/sales").header("X-Api-Key", KEY).param("from", d).param("to", d))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.groupBy[0]").value("supplier"))
            .andExpect(jsonPath("$.total").value(3))
            .andExpect(jsonPath("$.rows[0].supplier").value("АТАМИРАС"))
            .andExpect(jsonPath("$.rows[0].amount").value(7000))
            .andExpect(jsonPath("$.rows[1].supplier").value("TOO INKAR"))
            .andExpect(jsonPath("$.rows[1].amount").value(2000))
            .andExpect(jsonPath("$.rows[1].quantity").value(2))
            .andExpect(jsonPath("$.missingDays").isEmpty)

        mockMvc.perform(
            get("/api/public/v1/standardn/sales").header("X-Api-Key", KEY).param("from", d).param("to", d)
                .param("by", "city,pharmacy,product,manufacturer,supplier,day").param("limit", "2"),
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.total").value(4))
            .andExpect(jsonPath("$.rows.length()").value(2))
            .andExpect(jsonPath("$.rows[0].product_name").value("Нурофен 200 мг №24"))
            .andExpect(jsonPath("$.rows[0].manufacturer").value("Reckitt"))
            .andExpect(jsonPath("$.rows[0].pharmacy_name").value("Аптека на Абая"))
            .andExpect(jsonPath("$.rows[0].pharmacy_id").value("ph_sn201"))
            .andExpect(jsonPath("$.rows[0].city").value("Алматы"))
            .andExpect(jsonPath("$.rows[0].day").value(d))

        mockMvc.perform(get("/api/public/v1/standardn/sales").header("X-Api-Key", KEY).param("by", "supplier;drop"))
            .andExpect(status().isBadRequest)

        // Totals by pharmacy: Standard-N 7 000 net at 990201 against ePharm's own 5 000; 990202 has no ePharm card.
        mockMvc.perform(
            get("/api/public/v1/standardn/totals").header("X-Api-Key", KEY).param("from", d).param("to", d).param("by", "pharmacy,division,city"),
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.rows[0].profile_id").value(990201))
            .andExpect(jsonPath("$.rows[0].division").value(3))
            .andExpect(jsonPath("$.rows[0].amount").value(8000))
            .andExpect(jsonPath("$.rows[0].returns_amount").value(1000))
            .andExpect(jsonPath("$.rows[0].epharm_amount").value(5000))
            .andExpect(jsonPath("$.rows[0].epharm_share_pct").value(62.5))
            .andExpect(jsonPath("$.rows[1].pharmacy_name").value("Склад-аптека 202"))
            .andExpect(jsonPath("$.rows[1].city").value("Астана"))

        mockMvc.perform(get("/api/public/v1/standardn/sellers").header("X-Api-Key", KEY).param("from", d).param("to", d))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.rows[0].seller_name").value("Айгерим"))
            .andExpect(jsonPath("$.rows[0].pharmacist_id").value("sn_aigerim"))
            .andExpect(jsonPath("$.rows[0].receipts").value(3))
            .andExpect(jsonPath("$.rows[0].iin").doesNotExist())

        mockMvc.perform(get("/api/public/v1/standardn/suppliers").header("X-Api-Key", KEY))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$[*].supplier", hasItem("АТАМИРАС")))
        mockMvc.perform(get("/api/public/v1/standardn/products").header("X-Api-Key", KEY))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$[*].atc", hasItem("N02BE01")))
        mockMvc.perform(get("/api/public/v1/standardn/days").header("X-Api-Key", KEY))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.days").value(1))
            .andExpect(jsonPath("$.to").value(d))
    }

    @Test
    fun `the sales tab counts the whole network and promo by barcode, without today`() {
        jdbc.update("UPDATE promos SET status = 'archived' WHERE status = 'active'")
        jdbc.update("DELETE FROM promos WHERE id = 'pr_sn_nuro'")
        jdbc.update(
            "INSERT INTO promos (id, title, status, brand, barcode, barcodes, tiers) VALUES " +
                "('pr_sn_nuro', 'Нурофен', 'active', 'Reckitt', '4600000000024', CAST('[\"4600000000024\"]' AS jsonb), CAST('[{\"bonus\": 100}]' AS jsonb))",
        )
        job.step()
        val net = requireNotNull(network.network(AnalyticsPeriod(yesterday, today)))
        assertEquals(yesterday.toString(), net.to)
        assertEquals(1, net.heldDays)
        assertEquals(false, net.complete)
        val abaya = net.cells.single { it.pharmacyId == "ph_sn201" }
        assertEquals(8000L, abaya.now.amount)
        assertEquals(3, abaya.now.receipts)
        assertEquals(5000L, abaya.now.promoAmount)
        val sklad = net.cells.single { it.pharmacyId == "sn:990202" }
        assertEquals(2100L, sklad.now.amount)
        assertEquals(0L, sklad.now.promoAmount)
        assertEquals("Астана", net.pharmacies.single { it.id == "sn:990202" }.city)
        assertEquals(listOf(yesterday.toString()), net.daily.map { it.date })
        assertEquals(10_100L, net.daily.single().amount)
        jdbc.update("DELETE FROM promos WHERE id = 'pr_sn_nuro'")
    }
}
