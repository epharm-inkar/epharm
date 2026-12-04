package kz.epharm.catalog

import kz.epharm.catalog.repository.ProductMatchCatalog
import kz.epharm.catalog.repository.ProductRepository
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

/** The shared product copy (04.12.2026) answers exactly like the repository queries it replaces, and never goes stale. */
@SpringBootTest
@ActiveProfiles("test")
@Testcontainers
class ProductMatchCatalogIntegrationTest {
    companion object {
        @Container @JvmStatic
        val postgres: PostgreSQLContainer<*> = PostgreSQLContainer("postgres:16-alpine")
            .withDatabaseName("product_catalog_test").withUsername("epharm").withPassword("epharm_test")
            .apply { start() }

        @JvmStatic @DynamicPropertySource
        fun properties(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { postgres.jdbcUrl }
            registry.add("spring.datasource.username") { postgres.username }
            registry.add("spring.datasource.password") { postgres.password }
        }
    }

    @Autowired private lateinit var catalog: ProductMatchCatalog
    @Autowired private lateinit var products: ProductRepository
    @Autowired private lateinit var jdbc: JdbcTemplate
    @Autowired private lateinit var txManager: PlatformTransactionManager

    private val readOnly by lazy { TransactionTemplate(txManager).apply { isReadOnly = true } }
    private val readWrite by lazy { TransactionTemplate(txManager) }

    private fun <T> ro(block: () -> T): T = readOnly.execute { block() }!!
    private fun ids(list: List<kz.epharm.catalog.entity.ProductEntity>) = list.map { it.id }.toSet()

    @BeforeEach
    fun seed() {
        jdbc.update("""
            INSERT INTO products(id,name,brand,vendor,mnn,price,barcode,barcodes,ipart_id) VALUES
              ('pmc_a','Бета','','','ибупрофен',100,'4600001','["4600002"]','77'),
              ('pmc_b','Альфа','','','ибупрофен',100,'4600003','[]',NULL),
              ('pmc_c','Гамма','','','парацетамол',100,NULL,'["4600004"]','78')
        """.trimIndent())
    }

    @AfterEach
    fun clean() {
        jdbc.update("DELETE FROM products WHERE id LIKE 'pmc_%'")
    }

    @Test
    fun `answers like the repository queries`() {
        val codes = listOf("4600002", "4600003", "4600004", "missing")
        assertThat(ids(ro { catalog.byBarcodes(codes) })).isEqualTo(ids(ro { products.findAllByBarcodeIn(codes) }))
        assertThat(ids(ro { catalog.byBarcodes(codes) })).containsExactlyInAnyOrder("pmc_a", "pmc_b", "pmc_c")
        assertThat(ids(ro { catalog.byIds(listOf("pmc_a", "pmc_c", "nope")) })).containsExactlyInAnyOrder("pmc_a", "pmc_c")
        assertThat(ro { catalog.byMnns(listOf("ибупрофен")) }.map { it.id })
            .isEqualTo(ro { products.findMatchProductsByMnns(listOf("ибупрофен")) }.map { it.id })
        assertThat(ids(ro { catalog.byIpartIds(listOf("77", "78")) })).containsExactlyInAnyOrder("pmc_a", "pmc_c")
        assertThat(ro { catalog.allByName() }.map { it.id })
            .isEqualTo(ro { products.findAllByOrderByNameAsc() }.map { it.id })
    }

    @Test
    fun `a committed product change is seen on the next read-only call`() {
        assertThat(ids(ro { catalog.byBarcodes(listOf("4600009")) })).isEmpty()
        jdbc.update("UPDATE products SET barcodes = '[\"4600009\"]', updated_at = now() + interval '1 second' WHERE id = 'pmc_b'")
        assertThat(ids(ro { catalog.byBarcodes(listOf("4600009")) })).containsExactly("pmc_b")
        jdbc.update("INSERT INTO products(id,name,brand,vendor,mnn,price,barcode) VALUES ('pmc_d','Дельта','','','',100,'4600010')")
        assertThat(ids(ro { catalog.byBarcodes(listOf("4600010")) })).containsExactly("pmc_d")
        jdbc.update("DELETE FROM products WHERE id = 'pmc_d'")
        assertThat(ids(ro { catalog.byBarcodes(listOf("4600010")) })).isEmpty()
    }

    @Test
    fun `a read-write transaction sees its own uncommitted product and the copy does not keep it`() {
        ro { catalog.allByName() }
        readWrite.execute { status ->
            jdbc.update("INSERT INTO products(id,name,brand,vendor,mnn,price,barcode) VALUES ('pmc_tx','Тх','','','',100,'4600011')")
            assertThat(ids(catalog.byBarcodes(listOf("4600011")))).containsExactly("pmc_tx")
            status.setRollbackOnly()
        }
        assertThat(ids(ro { catalog.byBarcodes(listOf("4600011")) })).isEmpty()
    }
}
