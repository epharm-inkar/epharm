package kz.epharm.coverage

import java.sql.Date
import java.sql.Timestamp
import java.time.LocalDate
import java.time.ZoneId
import org.springframework.jdbc.core.RowCallbackHandler
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional

/** One day of real coverage: the base is what sold that day in the central Standard-N database. */
data class StandardNCoverageDayDto(
    val date: LocalDate,
    /** Standard-N profiles (pharmacies) with at least one sale receipt that day. */
    val snPharmacies: Int,
    /** Of them, those whose tills sent ePharm their own receipts that day. */
    val coveredPharmacies: Int,
    val snReceipts: Int,
    /** ePharm's own receipts of those pharmacies that day (the central import not counted). */
    val epharmReceipts: Int,
    /** People who sold that day (one per IIN; without an IIN one per pharmacy and user; the shared login -1 left out). */
    val snSellers: Int,
    /** Of them, ePharm recognised on its own receipts that day. */
    val recognized: Int,
    /** People who sold in the 30 days up to this day: fired people leave the base after a month, holidays stay in it. */
    val snSellers30d: Int,
    val recognized30d: Int,
    /** false for today: the day is not over and Standard-N is read once an hour. */
    val complete: Boolean,
)

/**
 * The coverage the owner asked for on 09.12.2026: «почему 537 аптек… почему 1 039». The dashboard divided by every
 * pharmacy card (closed ones and warehouses too) and every pharmacist card (fired people, managers and duplicates too).
 * Here the base is Standard-N: [StandardNSalesSource] rows are kept in `standardn_daily_sellers`, and each day's figures
 * go to `standardn_daily_coverage` so the dashboard reads a few rows.
 */
@Service
class StandardNCoverageService(private val jdbc: NamedParameterJdbcTemplate) {

    /** Replaces the stored sellers of [from]..[to] with [rows] (rows of other days are ignored). */
    @Transactional
    fun storeSellers(from: LocalDate, to: LocalDate, rows: List<StandardNDaySeller>) {
        val range = MapSqlParameterSource().addValue("from", Date.valueOf(from)).addValue("to", Date.valueOf(to))
        jdbc.update("DELETE FROM standardn_daily_sellers WHERE day BETWEEN :from AND :to", range)
        val batch = rows.filter { !it.day.isBefore(from) && !it.day.isAfter(to) }
            .groupBy { Triple(it.day, it.profileId, it.userId) }
            .map { (key, same) ->
                MapSqlParameterSource()
                    .addValue("day", Date.valueOf(key.first))
                    .addValue("profile", key.second)
                    .addValue("user", key.third)
                    .addValue("iin", same.firstNotNullOfOrNull { it.iin }?.take(32))
                    .addValue("receipts", same.sumOf { it.receipts })
            }
        if (batch.isNotEmpty()) {
            jdbc.batchUpdate(
                """INSERT INTO standardn_daily_sellers (day, profile_id, user_id, iin, receipts)
                   VALUES (:day, :profile, :user, :iin, :receipts)""",
                batch.toTypedArray(),
            )
        }
    }

    /** The first day with stored Standard-N sellers, or null before the first read. */
    fun firstStoredDay(): LocalDate? =
        jdbc.queryForObject("SELECT min(day) FROM standardn_daily_sellers", MapSqlParameterSource(), Date::class.java)
            ?.toLocalDate()

    /** Recomputes the coverage rows of [from]..[to]; [today] marks its own row incomplete. */
    @Transactional
    fun recompute(from: LocalDate, to: LocalDate, today: LocalDate) {
        val windowStart = from.minusDays(WINDOW_DAYS - 1)
        val sn = HashMap<LocalDate, MutableMap<Long, Int>>()        // day -> profile -> receipts
        val snPeople = HashMap<LocalDate, MutableSet<String>>()     // day -> person keys
        val snIins = HashMap<LocalDate, MutableSet<String>>()       // day -> IINs
        jdbc.query(
            "SELECT day, profile_id, user_id, iin, receipts FROM standardn_daily_sellers WHERE day BETWEEN :from AND :to",
            MapSqlParameterSource().addValue("from", Date.valueOf(windowStart)).addValue("to", Date.valueOf(to)),
            RowCallbackHandler { rs ->
                val day = rs.getDate(1).toLocalDate()
                val profile = rs.getLong(2)
                val user = rs.getLong(3)
                val iin = normalIin(rs.getString(4))
                sn.getOrPut(day) { HashMap() }.merge(profile, rs.getInt(5), Int::plus)
                if (user != SHARED_LOGIN) {
                    snPeople.getOrPut(day) { HashSet() } += iin ?: "u:$profile:$user"
                    if (iin != null) snIins.getOrPut(day) { HashSet() } += iin
                }
            },
        )
        val epProfiles = HashMap<LocalDate, MutableMap<Long, Int>>() // day -> profile -> own ePharm receipts
        val epIins = HashMap<LocalDate, MutableSet<String>>()        // day -> IINs on ePharm's own receipts
        val window = MapSqlParameterSource()
            .addValue("from", Timestamp.from(windowStart.atStartOfDay(ALMATY).toInstant()))
            .addValue("until", Timestamp.from(to.plusDays(1).atStartOfDay(ALMATY).toInstant()))
        jdbc.query(
            """SELECT (s.printed_at AT TIME ZONE 'Asia/Almaty')::date AS day, p.standardn_profile_id, count(*)
               FROM pos_sales s JOIN pharmacies p ON p.id = s.pharmacy_id
               WHERE s.printed_at >= :from AND s.printed_at < :until AND p.standardn_profile_id IS NOT NULL
                 AND coalesce(s.capture_source, '') <> '$CENTRAL_IMPORT'
               GROUP BY 1, 2""",
            window,
            RowCallbackHandler { rs ->
                epProfiles.getOrPut(rs.getDate(1).toLocalDate()) { HashMap() }[rs.getLong(2)] = rs.getInt(3)
            },
        )
        jdbc.query(
            """SELECT DISTINCT (s.printed_at AT TIME ZONE 'Asia/Almaty')::date AS day, ph.iin
               FROM pos_sales s JOIN pharmacists ph ON ph.id = s.pharmacist_id
               WHERE s.printed_at >= :from AND s.printed_at < :until AND s.pharmacist_id <> ''
                 AND coalesce(s.capture_source, '') <> '$CENTRAL_IMPORT' AND ph.iin IS NOT NULL""",
            window,
            RowCallbackHandler { rs ->
                normalIin(rs.getString(2))?.let { epIins.getOrPut(rs.getDate(1).toLocalDate()) { HashSet() } += it }
            },
        )

        val rows = StandardNCoverageMath.days(from, to, today, sn, snPeople, snIins, epProfiles, epIins)
        val range = MapSqlParameterSource().addValue("from", Date.valueOf(from)).addValue("to", Date.valueOf(to))
        jdbc.update("DELETE FROM standardn_daily_coverage WHERE day BETWEEN :from AND :to", range)
        if (rows.isNotEmpty()) {
            jdbc.batchUpdate(
                """INSERT INTO standardn_daily_coverage (day, sn_pharmacies, covered_pharmacies, sn_receipts,
                       epharm_receipts, sn_sellers, recognized, sn_sellers_30d, recognized_30d, complete)
                   VALUES (:day, :snPh, :covPh, :snR, :epR, :snS, :rec, :snS30, :rec30, :complete)""",
                rows.map {
                    MapSqlParameterSource()
                        .addValue("day", Date.valueOf(it.date)).addValue("snPh", it.snPharmacies)
                        .addValue("covPh", it.coveredPharmacies).addValue("snR", it.snReceipts)
                        .addValue("epR", it.epharmReceipts).addValue("snS", it.snSellers)
                        .addValue("rec", it.recognized).addValue("snS30", it.snSellers30d)
                        .addValue("rec30", it.recognized30d).addValue("complete", it.complete)
                }.toTypedArray(),
            )
        }
    }

    /** Stored coverage rows of [from]..[to], in order. */
    @Transactional(readOnly = true)
    fun between(from: LocalDate, to: LocalDate): List<StandardNCoverageDayDto> = jdbc.query(
        """SELECT day, sn_pharmacies, covered_pharmacies, sn_receipts, epharm_receipts, sn_sellers, recognized,
                  sn_sellers_30d, recognized_30d, complete
           FROM standardn_daily_coverage WHERE day BETWEEN :from AND :to ORDER BY day""",
        MapSqlParameterSource().addValue("from", Date.valueOf(from)).addValue("to", Date.valueOf(to)),
    ) { rs, _ ->
        StandardNCoverageDayDto(
            date = rs.getDate(1).toLocalDate(),
            snPharmacies = rs.getInt(2),
            coveredPharmacies = rs.getInt(3),
            snReceipts = rs.getInt(4),
            epharmReceipts = rs.getInt(5),
            snSellers = rs.getInt(6),
            recognized = rs.getInt(7),
            snSellers30d = rs.getInt(8),
            recognized30d = rs.getInt(9),
            complete = rs.getBoolean(10),
        )
    }

    companion object {
        val ALMATY: ZoneId = ZoneId.of("Asia/Almaty")
        const val WINDOW_DAYS = 30L
        const val SHARED_LOGIN = -1L
        const val CENTRAL_IMPORT = "standardn-central-import"

        /** A Kazakh IIN is 12 digits; anything else (empty, a typo, 13 digits) is no IIN. */
        fun normalIin(raw: String?): String? = raw?.trim()?.takeIf { it.length == 12 && it.all(Char::isDigit) }
    }
}

/** The arithmetic of the coverage rows, apart from the database so that it can be tested on plain data. */
internal object StandardNCoverageMath {
    fun days(
        from: LocalDate,
        to: LocalDate,
        today: LocalDate,
        sn: Map<LocalDate, Map<Long, Int>>,
        snPeople: Map<LocalDate, Set<String>>,
        snIins: Map<LocalDate, Set<String>>,
        epProfiles: Map<LocalDate, Map<Long, Int>>,
        epIins: Map<LocalDate, Set<String>>,
    ): List<StandardNCoverageDayDto> {
        val out = ArrayList<StandardNCoverageDayDto>()
        var day = from
        while (!day.isAfter(to)) {
            val profiles = sn[day].orEmpty()
            if (profiles.isNotEmpty()) {
                val ep = epProfiles[day].orEmpty()
                val windowDays = (0 until StandardNCoverageService.WINDOW_DAYS).map { day.minusDays(it) }
                val people30 = windowDays.flatMapTo(HashSet()) { snPeople[it].orEmpty() }
                val iins30 = windowDays.flatMapTo(HashSet()) { snIins[it].orEmpty() }
                val seen30 = windowDays.flatMapTo(HashSet()) { epIins[it].orEmpty() }
                out += StandardNCoverageDayDto(
                    date = day,
                    snPharmacies = profiles.size,
                    coveredPharmacies = profiles.keys.count { (ep[it] ?: 0) > 0 },
                    snReceipts = profiles.values.sum(),
                    epharmReceipts = profiles.keys.sumOf { ep[it] ?: 0 },
                    snSellers = snPeople[day].orEmpty().size,
                    recognized = snIins[day].orEmpty().count { it in epIins[day].orEmpty() },
                    snSellers30d = people30.size,
                    recognized30d = iins30.count { it in seen30 },
                    complete = day.isBefore(today),
                )
            }
            day = day.plusDays(1)
        }
        return out
    }
}
