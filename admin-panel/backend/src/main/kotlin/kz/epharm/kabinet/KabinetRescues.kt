package kz.epharm.kabinet

import java.sql.Timestamp
import java.time.Clock
import java.time.LocalDate
import kz.epharm.dashboard.service.AnalyticsPeriod.Companion.ALMATY
import kz.epharm.helper.HelperPlace
import kz.epharm.helper.HelperScope
import kz.epharm.shared.error.AppException
import kz.epharm.shared.error.ErrorCode
import org.springframework.http.HttpStatus
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional

/**
 * «Спасённые продажи»: the product was not on the shelf, the pharmacist ordered it from another pharmacy of the network and
 * the customer paid. The sale belongs to the pharmacy and the pharmacist who kept the customer, not to the one with the box.
 */
@Service
class KabinetRescues(private val jdbc: JdbcTemplate) {
    var clock: Clock = Clock.systemUTC()

    @Transactional(readOnly = true)
    fun list(scope: HelperScope, places: Map<Long, HelperPlace>, days: Int): KabinetRescuesDto {
        if (days !in PERIODS) invalid("Период: 7, 28 или 90 дней")
        val today = LocalDate.now(clock.withZone(ALMATY))
        val from = today.minusDays(days - 1L)
        val items = jdbc.query("SELECT * FROM kabinet_rescues WHERE created_at >= ? ORDER BY created_at DESC", { rs, _ ->
            val profile = rs.getLong("standardn_profile_id")
            val other = (rs.getObject("from_profile_id") as? Number)?.toLong()
            KabinetRescueDto(
                rs.getString("id"), profile, rs.getString("pharmacist_id"), rs.getString("pharmacist"), rs.getString("product"), rs.getLong("amount"),
                rs.getString("way"), other, other?.let(places::get)?.let(::name).orEmpty(), rs.getString("status"), rs.getTimestamp("created_at").toInstant().toString(),
            )
        }, Timestamp.from(from.atStartOfDay(ALMATY).toInstant()))
        val connected = jdbc.queryForObject("SELECT EXISTS (SELECT 1 FROM kabinet_rescues)", Boolean::class.java) == true
        return KabinetRescuesDto(connected, from.toString(), today.toString(), items.filter { scope.contains(it.profileId) })
    }

    /** Paid ones since [from]: how many and for how much, tenge. */
    fun byPharmacist(from: LocalDate): Map<String, Pair<Int, Long>> = jdbc.query(
        "SELECT pharmacist_id, count(*), sum(amount) FROM kabinet_rescues WHERE status IN ('paid', 'done') AND pharmacist_id <> '' AND created_at >= ? GROUP BY 1",
        { rs, _ -> rs.getString(1) to (rs.getInt(2) to rs.getLong(3)) }, Timestamp.from(from.atStartOfDay(ALMATY).toInstant()),
    ).toMap()

    /** The order page of the tills tells about each order and again when it is paid, handed over or called off. */
    @Transactional
    fun save(request: KabinetBridgeRescueRequest) {
        val id = request.id?.trim().orEmpty()
        if (!ID.matches(id) || request.profileId == null) invalid("Нужны id заказа и аптека")
        val amount = request.amount?.takeIf { it in 0..MAX_AMOUNT } ?: invalid("Сумма заказа в тенге")
        val way = request.way?.takeIf { it in WAYS } ?: invalid("Способ: pickup или courier")
        val status = request.status?.takeIf { it in STATUSES } ?: invalid("Состояние: waiting, paid, done или cancelled")
        val at = request.createdAt?.let { runCatching { KabinetReviews.time(it) }.getOrNull() } ?: Timestamp.from(clock.instant())
        jdbc.update(
            """
            INSERT INTO kabinet_rescues (id, standardn_profile_id, pharmacist_id, pharmacist, product, amount, way, from_profile_id, status, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (id) DO UPDATE SET amount = EXCLUDED.amount, way = EXCLUDED.way, from_profile_id = EXCLUDED.from_profile_id,
                product = EXCLUDED.product, status = EXCLUDED.status, updated_at = EXCLUDED.updated_at
            """.trimIndent(),
            id, request.profileId, request.pharmacistId?.trim().orEmpty().take(64), request.pharmacist?.trim().orEmpty().take(255),
            request.product?.trim().orEmpty().take(500), amount, way, request.fromProfileId, status, at, Timestamp.from(clock.instant()),
        )
    }

    private fun name(p: HelperPlace): String = listOf(p.city, p.address.ifBlank { p.name }).filter { it.isNotBlank() }.joinToString(", ")

    private companion object {
        val PERIODS = setOf(7, 28, 90)
        val WAYS = setOf("pickup", "courier")
        val STATUSES = setOf("waiting", "paid", "done", "cancelled")
        val ID = Regex("[A-Za-z0-9_-]{1,64}")
        const val MAX_AMOUNT = 100_000_000L

        fun invalid(message: String): Nothing = throw AppException(ErrorCode.VALIDATION_FAILED, message, HttpStatus.BAD_REQUEST)
    }
}
