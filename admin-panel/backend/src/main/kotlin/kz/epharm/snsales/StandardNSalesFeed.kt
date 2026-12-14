package kz.epharm.snsales

import java.math.BigDecimal
import java.sql.Connection
import java.sql.Date
import java.sql.ResultSet
import java.sql.SQLException
import java.time.LocalDate
import java.util.Properties
import kz.epharm.finance.premium.StandardNSourceException
import kz.epharm.pharmacists.service.StandardNDirectoryConnectionFactory
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.stereotype.Component

/** One product x supplier of one profile on one Standard-N day: sales minus returns, Standard-N signs (sales negative). */
data class SnLineGroup(
    val profileId: Long,
    val wareUuid: String?,
    val supplier: String,
    val docType: Int,
    val lines: Int,
    val quantity: BigDecimal,
    val sum: BigDecimal,
)

/** Receipts (DOC_TYPE 3) or returns (9) of one cash-desk user of a profile on one day; Standard-N signs. */
data class SnSellerGroup(
    val profileId: Long,
    val userId: Long,
    val iin: String?,
    val name: String,
    val docType: Int,
    val docs: Int,
    val sum: BigDecimal,
)

data class SnProduct(
    val wareUuid: String,
    val name: String,
    val manufacturer: String,
    val category: String,
    val atc: String,
    val barcodes: List<String> = emptyList(),
)

data class SnProfile(val id: Long, val caption: String, val city: String, val status: Int?)

/** The central Standard-N database, as far as the stored sales need it. Read only; a failure is [StandardNSourceException]. */
interface StandardNSalesFeed {
    fun lines(day: LocalDate): List<SnLineGroup>
    fun sellers(day: LocalDate): List<SnSellerGroup>
    fun products(): List<SnProduct>
    fun profiles(): List<SnProfile>
}

/** Same switch and read-only credentials as the pharmacist directory and the coverage. */
@Component
class FirebirdStandardNSalesFeed(
    private val connections: StandardNDirectoryConnectionFactory,
    @Value("\${app.standardn-directory.enabled:false}") private val enabled: Boolean,
    @Value("\${app.standardn-directory.host:INKSTDN}") private val host: String,
    @Value("\${app.standardn-directory.port:3050}") private val port: Int,
    @Value("\${app.standardn-directory.database:C:\\Standart-N\\base_g\\ZTRADE_G.FDB}") private val database: String,
    @Value("\${app.standardn-directory.user:}") private val user: String,
    @Value("\${app.standardn-directory.password:}") private val password: String,
) : StandardNSalesFeed {
    private val log = LoggerFactory.getLogger(javaClass)

    override fun lines(day: LocalDate): List<SnLineGroup> = read(LINES_SQL, day) { rs ->
        SnLineGroup(
            profileId = rs.getLong(1),
            wareUuid = rs.getString(2)?.trim()?.ifEmpty { null },
            supplier = rs.getString(3)?.trim().orEmpty(),
            docType = rs.getInt(4),
            lines = rs.getInt(5),
            quantity = rs.getBigDecimal(6) ?: BigDecimal.ZERO,
            sum = rs.getBigDecimal(7) ?: BigDecimal.ZERO,
        )
    }

    override fun sellers(day: LocalDate): List<SnSellerGroup> = read(SELLERS_SQL, day) { rs ->
        SnSellerGroup(
            profileId = rs.getLong(1),
            userId = rs.getLong(2),
            iin = rs.getString(3)?.trim()?.ifEmpty { null },
            name = rs.getString(4)?.trim().orEmpty(),
            docType = rs.getInt(5),
            docs = rs.getInt(6),
            sum = rs.getBigDecimal(7) ?: BigDecimal.ZERO,
        )
    }

    override fun products(): List<SnProduct> = read(PRODUCTS_SQL, null) { rs ->
        SnProduct(
            wareUuid = rs.getString(1).trim(),
            name = rs.getString(2)?.trim().orEmpty(),
            manufacturer = rs.getString(3)?.trim().orEmpty(),
            category = rs.getString(4)?.trim().orEmpty(),
            atc = rs.getString(5)?.trim().orEmpty(),
            barcodes = barcodes(rs.getString(6)),
        )
    }

    /** WARES.BARCODE holds every barcode of a product in one string split by «_». */
    private fun barcodes(raw: String?): List<String> =
        raw.orEmpty().split('_').map { it.trim() }.filter { it.isNotEmpty() }.distinct()

    override fun profiles(): List<SnProfile> = read(PROFILES_SQL, null) { rs ->
        SnProfile(
            id = rs.getLong(1),
            caption = rs.getString(2)?.trim().orEmpty(),
            city = rs.getString(3)?.trim().orEmpty(),
            status = rs.getInt(4).takeUnless { rs.wasNull() },
        )
    }

    private fun <T> read(sql: String, day: LocalDate?, row: (ResultSet) -> T): List<T> {
        if (!enabled || user.isBlank() || password.isBlank()) {
            throw StandardNSourceException("Standard-N read-only access is not configured")
        }
        return try {
            open().use { c ->
                c.prepareStatement(sql).use { statement ->
                    statement.queryTimeout = QUERY_TIMEOUT_SECONDS
                    if (day != null) {
                        statement.setDate(1, Date.valueOf(day))
                        statement.setDate(2, Date.valueOf(day.plusDays(1)))
                    }
                    statement.executeQuery().use { rs ->
                        val out = ArrayList<T>()
                        while (rs.next()) out += row(rs)
                        out
                    }
                }
            }
        } catch (e: SQLException) {
            throw StandardNSourceException("Standard-N read failed", e)
        }
    }

    private fun open(): Connection {
        val properties = Properties().apply {
            setProperty("user", user)
            setProperty("password", password)
            setProperty("encoding", "WIN1251")
            setProperty("connectionTimeout", "10")
        }
        return try {
            connections.open("jdbc:firebirdsql://$host:$port/$database", properties).also { it.isReadOnly = true }
        } catch (e: Exception) {
            // The message may name the host and the database path: it stays in the server log.
            log.warn("Standard-N did not open: {}", e.message)
            throw StandardNSourceException("Standard-N did not open", e)
        }
    }

    private companion object {
        /** Measured 14.12.2026 from the office: a Sunday (58 000 lines, 41 000 groups) in 16 s. */
        const val QUERY_TIMEOUT_SECONDS = 600

        // Committed sales (3) and returns (9) of the shift day, summed by profile, product and supplier of the batch.
        const val LINES_SQL = """
            select d.G${'$'}PROFILE_ID, p.WARE_ID, p.SAGENT, d.DOC_TYPE, count(*), sum(dd.QUANT), sum(dd.SUMMA)
            from DOCS d
            join DOC_DETAIL dd on dd.DOC_ID = d.ID and dd.G${'$'}PROFILE_ID = d.G${'$'}PROFILE_ID
            left join PARTS p on p.ID = dd.PART_ID and p.G${'$'}PROFILE_ID = dd.G${'$'}PROFILE_ID
            where d.DOCDATE >= ? and d.DOCDATE < ? and d.DOC_TYPE in (3, 9) and d.STATUS = 1
            group by 1, 2, 3, 4
        """

        const val SELLERS_SQL = """
            select d.G${'$'}PROFILE_ID, coalesce(s.USER_ID, 0), max(u.INN), max(coalesce(u.USERNAME_N, u.USERNAME)),
                   d.DOC_TYPE, count(*), sum(d.SUMMA)
            from DOCS d
            left join SESSIONS s on s.ID = d.AUDIT_ID and s.G${'$'}PROFILE_ID = d.G${'$'}PROFILE_ID
            left join USERS u on u.ID = s.USER_ID and u.G${'$'}PROFILE_ID = s.G${'$'}PROFILE_ID
            where d.DOCDATE >= ? and d.DOCDATE < ? and d.DOC_TYPE in (3, 9) and d.STATUS = 1
            group by 1, 2, 5
        """

        const val PRODUCTS_SQL = """
            select w.ID, w.SNAME, a.SIZG_FULL, a.CATEGORY, a.CODE_ATC, w.BARCODE
            from WARES w
            left join WARE_ATTRIBUTE a on a.WARE_ID = w.ID
        """

        const val PROFILES_SQL = "select ID, CAPTION, CITY, STATUS from G${'$'}PROFILES"
    }
}
