package kz.epharm.coverage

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

/** A cash-desk user who sold in a Standard-N profile on a day, with the IIN Standard-N keeps for them. */
data class StandardNDaySeller(
    val day: LocalDate,
    val profileId: Long,
    val userId: Long,
    val iin: String?,
    val receipts: Int,
)

/** Who sold at INKAR cash desks, from the central Standard-N database. Read only. */
fun interface StandardNSalesSource {
    /** Every seller of every profile for the days [from]..[to] (shift days, DOCDATE). Failure: [StandardNSourceException]. */
    fun sellers(from: LocalDate, to: LocalDate): List<StandardNDaySeller>
}

/**
 * One sale receipt (DOC_TYPE 3) of a Standard-N profile, with the workstation (till) it was sold at and the session's
 * user with the IIN Standard-N keeps for them (null when the receipt has none).
 */
data class StandardNTillDoc(
    val day: LocalDate,
    val profileId: Long,
    val wsId: Long,
    val docId: Long,
    val userId: Long? = null,
    val iin: String? = null,
)

/** Which till sold each receipt at INKAR cash desks, from the central Standard-N database. Read only. */
fun interface StandardNTillsSource {
    /** Every sale receipt of the days [from]..[to] with its till (SESSIONS.WS_ID). Failure: [StandardNSourceException]. */
    fun tillDocs(from: LocalDate, to: LocalDate): List<StandardNTillDoc>
}

/** Same switch and read-only credentials as the pharmacist directory; same query as `tools/sn-daily.py`. */
@Component
class FirebirdStandardNSalesSource(
    private val connections: StandardNDirectoryConnectionFactory,
    @Value("\${app.standardn-directory.enabled:false}") private val enabled: Boolean,
    @Value("\${app.standardn-directory.host:INKSTDN}") private val host: String,
    @Value("\${app.standardn-directory.port:3050}") private val port: Int,
    @Value("\${app.standardn-directory.database:C:\\Standart-N\\base_g\\ZTRADE_G.FDB}") private val database: String,
    @Value("\${app.standardn-directory.user:}") private val user: String,
    @Value("\${app.standardn-directory.password:}") private val password: String,
) : StandardNSalesSource, StandardNTillsSource {
    private val log = LoggerFactory.getLogger(javaClass)

    override fun sellers(from: LocalDate, to: LocalDate): List<StandardNDaySeller> =
        read(SELLERS_SQL, from, to) { rs ->
            StandardNDaySeller(
                day = rs.getDate(1).toLocalDate(),
                profileId = rs.getLong(2),
                userId = rs.getLong(3),
                iin = rs.getString(4)?.trim()?.ifEmpty { null },
                receipts = rs.getInt(5),
            )
        }

    override fun tillDocs(from: LocalDate, to: LocalDate): List<StandardNTillDoc> =
        read(TILL_DOCS_SQL, from, to) { rs ->
            StandardNTillDoc(
                day = rs.getDate(1).toLocalDate(),
                profileId = rs.getLong(2),
                wsId = rs.getLong(3),
                docId = rs.getLong(4),
                userId = rs.getLong(5).takeUnless { rs.wasNull() },
                iin = rs.getString(6)?.trim()?.ifEmpty { null },
            )
        }

    private fun <T> read(sql: String, from: LocalDate, to: LocalDate, row: (ResultSet) -> T): List<T> {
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
            log.warn("Standard-N did not open: {}", e.message)
            throw StandardNSourceException("Standard-N did not open", e)
        }
        return try {
            connection.use { c ->
                c.prepareStatement(sql).use { statement ->
                    statement.queryTimeout = QUERY_TIMEOUT_SECONDS
                    statement.setDate(1, Date.valueOf(from))
                    statement.setDate(2, Date.valueOf(to.plusDays(1)))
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

    private companion object {
        const val QUERY_TIMEOUT_SECONDS = 300

        // Sale receipts (DOC_TYPE 3) by shift day, profile and the session's user; the IIN from USERS.
        const val SELLERS_SQL = """
            select x.D, x.P, s.USER_ID, u.INN, sum(x.N)
            from (select cast(d.DOCDATE as date) as D, d.G${'$'}PROFILE_ID as P, d.AUDIT_ID as A, count(*) as N
                  from DOCS d
                  where d.DOCDATE >= ? and d.DOCDATE < ? and d.DOC_TYPE = 3
                  group by 1, 2, 3) x
            join SESSIONS s on s.ID = x.A and s.G${'$'}PROFILE_ID = x.P
            left join USERS u on u.ID = s.USER_ID and u.G${'$'}PROFILE_ID = s.G${'$'}PROFILE_ID
            group by 1, 2, 3, 4
        """

        // Every sale receipt with the till (workstation) and user of the session that printed it, and the user's IIN as in
        // SELLERS_SQL; tested on prod 11.12.2026 without the user:
        // about 40 000 rows a day, 23 s for a day with the container start. WORKSTATIONS is not joined: in the central
        // database it does not match by profile, so its names came back empty.
        const val TILL_DOCS_SQL = """
            select cast(d.DOCDATE as date), d.G${'$'}PROFILE_ID, s.WS_ID, d.ID, s.USER_ID, u.INN
            from DOCS d
            join SESSIONS s on s.ID = d.AUDIT_ID and s.G${'$'}PROFILE_ID = d.G${'$'}PROFILE_ID
            left join USERS u on u.ID = s.USER_ID and u.G${'$'}PROFILE_ID = s.G${'$'}PROFILE_ID
            where d.DOCDATE >= ? and d.DOCDATE < ? and d.DOC_TYPE = 3 and s.WS_ID is not null
        """
    }
}
