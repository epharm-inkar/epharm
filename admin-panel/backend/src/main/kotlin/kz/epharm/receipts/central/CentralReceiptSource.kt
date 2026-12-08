package kz.epharm.receipts.central

import java.math.BigDecimal
import java.sql.Connection
import java.sql.Date
import java.sql.SQLException
import java.time.LocalDate
import java.time.LocalDateTime
import java.util.Properties
import kz.epharm.finance.premium.StandardNSourceException
import kz.epharm.pharmacists.service.StandardNDirectoryConnectionFactory
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.stereotype.Component

/** One line of a sale receipt in the central Standard-N database. Sales carry a negative quantity and sum. */
data class CentralReceiptLine(
    val partId: Long,
    val quantity: BigDecimal,
    val price: BigDecimal,
    val sum: BigDecimal,
    /** PARTS.BARCODE, PARTS.BARCODE1, WARES.BARCODE, PARTS.ORIG_BCODE_IZG, as Standard-N keeps them. */
    val partBarcode: String?,
    val partBarcode1: String?,
    val wareBarcode: String?,
    val makerBarcode: String?,
    val name: String?,
)

/** One committed sale receipt (DOCS type 3, status 1) of one Standard-N profile. */
data class CentralReceipt(
    val profileId: Long,
    val documentId: Long,
    /** Standard-N's own commit time, Almaty wall clock. */
    val committedAt: LocalDateTime?,
    val sum: BigDecimal,
    /** DOCS.DEVICE_NUM: the fiscal register that printed it. */
    val register: String?,
    /** SESSIONS.USER_ID of the session the receipt was written in. */
    val userId: Long?,
    val lines: List<CentralReceiptLine>,
)

/** The central Standard-N database, as far as the import of lost receipts needs it. Read only. */
fun interface CentralReceiptSource {
    /**
     * Every committed sale receipt of [day] (by commit date) of the given profiles. A failure is
     * [StandardNSourceException]: a partial read is never returned.
     */
    fun receipts(profiles: Collection<Long>, day: LocalDate): List<CentralReceipt>
}

/**
 * The Firebird reader. Same switch and read-only credentials as the pharmacist directory (`app.standardn-directory.*`),
 * same query as the hand-run `sn-lost-receipts.py` that moved the lost receipts of 01-08.12.2026.
 */
@Component
class FirebirdCentralReceiptSource(
    private val connections: StandardNDirectoryConnectionFactory,
    @Value("\${app.standardn-directory.enabled:false}") private val enabled: Boolean,
    @Value("\${app.standardn-directory.host:INKSTDN}") private val host: String,
    @Value("\${app.standardn-directory.port:3050}") private val port: Int,
    @Value("\${app.standardn-directory.database:C:\\Standart-N\\base_g\\ZTRADE_G.FDB}") private val database: String,
    @Value("\${app.standardn-directory.user:}") private val user: String,
    @Value("\${app.standardn-directory.password:}") private val password: String,
) : CentralReceiptSource {
    private val log = LoggerFactory.getLogger(javaClass)

    override fun receipts(profiles: Collection<Long>, day: LocalDate): List<CentralReceipt> {
        if (!enabled || user.isBlank() || password.isBlank()) {
            throw StandardNSourceException("Standard-N read-only access is not configured")
        }
        val properties = Properties().apply {
            setProperty("user", user)
            setProperty("password", password)
            setProperty("encoding", "WIN1251")
            setProperty("connectionTimeout", "10")
        }
        val connection = try {
            connections.open("jdbc:firebirdsql://$host:$port/$database", properties).also { it.isReadOnly = true }
        } catch (e: Exception) {
            // The message may name the host and the database path: it stays in the server log.
            log.warn("Standard-N did not open: {}", e.message)
            throw StandardNSourceException("Standard-N did not open", e)
        }
        return try {
            connection.use { c -> profiles.sorted().flatMap { read(c, it, day) } }
        } catch (e: SQLException) {
            throw StandardNSourceException("Standard-N read failed", e)
        }
    }

    private fun read(connection: Connection, profile: Long, day: LocalDate): List<CentralReceipt> {
        val docs = LinkedHashMap<Long, Pair<CentralReceipt, MutableList<CentralReceiptLine>>>()
        connection.prepareStatement(RECEIPTS_SQL).use { statement ->
            statement.queryTimeout = QUERY_TIMEOUT_SECONDS
            statement.setLong(1, profile)
            // DOCDATE is the day of the shift: a receipt of this day may carry the day before.
            statement.setDate(2, Date.valueOf(day.minusDays(1)))
            statement.setDate(3, Date.valueOf(day.plusDays(1)))
            statement.executeQuery().use { rs ->
                while (rs.next()) {
                    val id = rs.getLong(1)
                    val (_, lines) = docs.getOrPut(id) {
                        val userId = rs.getLong(5).takeUnless { rs.wasNull() }
                        CentralReceipt(
                            profileId = profile,
                            documentId = id,
                            committedAt = rs.getTimestamp(2)?.toLocalDateTime(),
                            sum = rs.getBigDecimal(3) ?: BigDecimal.ZERO,
                            register = rs.getString(4)?.trim(),
                            userId = userId,
                            lines = emptyList(),
                        ) to ArrayList()
                    }
                    lines += CentralReceiptLine(
                        partId = rs.getLong(7),
                        quantity = rs.getBigDecimal(8) ?: BigDecimal.ZERO,
                        price = rs.getBigDecimal(9) ?: BigDecimal.ZERO,
                        sum = rs.getBigDecimal(10) ?: BigDecimal.ZERO,
                        partBarcode = rs.getString(11)?.trim(),
                        partBarcode1 = rs.getString(12)?.trim(),
                        wareBarcode = rs.getString(13)?.trim(),
                        makerBarcode = rs.getString(15)?.trim(),
                        name = rs.getString(14)?.trim(),
                    )
                }
            }
        }
        Thread.sleep(PAUSE_BETWEEN_PROFILES_MS)
        return docs.values
            .map { (receipt, lines) -> receipt.copy(lines = lines) }
            .filter { it.committedAt?.toLocalDate() == day }
    }

    private companion object {
        const val QUERY_TIMEOUT_SECONDS = 120
        const val PAUSE_BETWEEN_PROFILES_MS = 50L

        const val RECEIPTS_SQL = """
            select d.ID, d.COMMITDATE, d.SUMMA, d.DEVICE_NUM, s.USER_ID, dd.ID, dd.PART_ID, dd.QUANT, dd.PRICE, dd.SUMMA,
                   p.BARCODE, p.BARCODE1, w.BARCODE, w.SNAME, p.ORIG_BCODE_IZG, p.WARE_ID
            from DOCS d
            join DOC_DETAIL dd on dd.DOC_ID = d.ID and dd.G${'$'}PROFILE_ID = d.G${'$'}PROFILE_ID
            left join PARTS p on p.ID = dd.PART_ID and p.G${'$'}PROFILE_ID = dd.G${'$'}PROFILE_ID
            left join WARES w on w.ID = p.WARE_ID
            left join SESSIONS s on s.ID = d.AUDIT_ID and s.G${'$'}PROFILE_ID = d.G${'$'}PROFILE_ID
            where d.G${'$'}PROFILE_ID = ? and d.DOCDATE >= ? and d.DOCDATE < ? and d.DOC_TYPE = 3 and d.STATUS = 1
            order by d.ID, dd.ID
        """
    }
}
