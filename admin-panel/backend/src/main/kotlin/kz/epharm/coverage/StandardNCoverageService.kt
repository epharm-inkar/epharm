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
    /** Standard-N tills (workstations) that sold that day; 0 before tills were first read (11.12.2026). */
    val snTills: Int = 0,
    /** Of them, those whose own receipts reached ePharm from the till itself. */
    val coveredTills: Int = 0,
)

/** A till that sold in Standard-N on [StandardNTillsDto.day] while ePharm got none of its receipts. */
data class StandardNTillGapDto(
    val profileId: Long,
    /** Standard-N workstation id (SESSIONS.WS_ID) of the till. */
    val wsId: Long,
    /** Names of the ePharm pharmacy cards bound to the profile (they carry the address), null when ePharm has none. */
    val pharmacy: String?,
    val city: String?,
    val receipts: Int,
    /** true when another till of the same pharmacy did send ePharm its receipts that day. */
    val otherTillCovered: Boolean,
)

/** Tills of one day: how many sold, how many ePharm covered and the list of those it did not. */
data class StandardNTillsDto(
    val day: LocalDate?,
    val tills: Int,
    val coveredTills: Int,
    val without: List<StandardNTillGapDto>,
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

    /**
     * Replaces the stored tills of [from]..[to] with [docs]: receipts per day, profile and till, and how many of them
     * ePharm got from the till itself (same DOCS.ID in `pos_sales.source_document_id`, the central import not counted).
     * The same match per Standard-N user goes to `standardn_daily_seller_receipts`, with how many of those receipts
     * ePharm put on a pharmacist with the user's IIN. ePharm receipts are looked up a day around the range: a till clock
     * can be hours off, and a shift that stays open past midnight keeps the date it was opened on.
     */
    @Transactional
    fun storeTills(from: LocalDate, to: LocalDate, docs: List<StandardNTillDoc>) {
        // profile -> DOCS.ID -> IIN of the pharmacist ePharm put the receipt on ("" when none).
        val own = HashMap<Long, MutableMap<Long, String>>()
        jdbc.query(
            """SELECT p.standardn_profile_id, s.source_document_id, ph.iin
               FROM pos_sales s JOIN pharmacies p ON p.id = s.pharmacy_id
               LEFT JOIN pharmacists ph ON ph.id = s.pharmacist_id
               WHERE s.printed_at >= :from AND s.printed_at < :until
                 AND s.source_document_id IS NOT NULL AND p.standardn_profile_id IS NOT NULL
                 AND coalesce(s.capture_source, '') <> '$CENTRAL_IMPORT'""",
            MapSqlParameterSource()
                .addValue("from", Timestamp.from(from.minusDays(1).atStartOfDay(ALMATY).toInstant()))
                .addValue("until", Timestamp.from(to.plusDays(2).atStartOfDay(ALMATY).toInstant())),
            // DOCS.ID repeats across profiles, so the match is by profile and DOCS.ID together.
            RowCallbackHandler { rs ->
                val iin = normalIin(rs.getString(3)).orEmpty()
                own.getOrPut(rs.getLong(1)) { HashMap() }.merge(rs.getLong(2), iin) { old, new -> old.ifEmpty { new } }
            },
        )
        val rows = StandardNCoverageMath.tills(from, to, docs) { profile, doc -> own[profile]?.containsKey(doc) == true }
        val range = MapSqlParameterSource().addValue("from", Date.valueOf(from)).addValue("to", Date.valueOf(to))
        jdbc.update("DELETE FROM standardn_daily_tills WHERE day BETWEEN :from AND :to", range)
        if (rows.isNotEmpty()) {
            jdbc.batchUpdate(
                """INSERT INTO standardn_daily_tills (day, profile_id, ws_id, receipts, epharm_receipts)
                   VALUES (:day, :profile, :ws, :receipts, :ep)""",
                rows.map {
                    MapSqlParameterSource()
                        .addValue("day", Date.valueOf(it.day)).addValue("profile", it.profileId)
                        .addValue("ws", it.wsId).addValue("receipts", it.receipts).addValue("ep", it.epharmReceipts)
                }.toTypedArray(),
            )
        }
        storeSellerReceipts(from, to, StandardNCoverageMath.sellerReceipts(from, to, docs) { profile, doc -> own[profile]?.get(doc) })
    }

    private fun storeSellerReceipts(from: LocalDate, to: LocalDate, rows: List<SellerReceiptsDay>) {
        val range = MapSqlParameterSource().addValue("from", Date.valueOf(from)).addValue("to", Date.valueOf(to))
        jdbc.update("DELETE FROM standardn_daily_seller_receipts WHERE day BETWEEN :from AND :to", range)
        if (rows.isEmpty()) return
        jdbc.batchUpdate(
            """INSERT INTO standardn_daily_seller_receipts
                   (day, profile_id, user_id, iin, receipts, epharm_receipts, own_name_receipts)
               VALUES (:day, :profile, :user, :iin, :receipts, :ep, :own)""",
            rows.map {
                MapSqlParameterSource()
                    .addValue("day", Date.valueOf(it.day)).addValue("profile", it.profileId).addValue("user", it.userId)
                    .addValue("iin", it.iin?.take(32)).addValue("receipts", it.receipts)
                    .addValue("ep", it.epharmReceipts).addValue("own", it.ownNameReceipts)
            }.toTypedArray(),
        )
    }

    /** The first day with receipts matched per seller, or null before they were first read (13.12.2026). */
    fun firstStoredSellerReceiptDay(): LocalDate? =
        jdbc.queryForObject("SELECT min(day) FROM standardn_daily_seller_receipts", MapSqlParameterSource(), Date::class.java)
            ?.toLocalDate()

    /** The first day with stored tills, or null before tills were first read. */
    fun firstStoredTillDay(): LocalDate? =
        jdbc.queryForObject("SELECT min(day) FROM standardn_daily_tills", MapSqlParameterSource(), Date::class.java)
            ?.toLocalDate()

    /**
     * Tills of [day] (default: the last finished day with tills, else the last one) and those ePharm got nothing from,
     * busiest first.
     */
    @Transactional(readOnly = true)
    fun tills(day: LocalDate?, today: LocalDate): StandardNTillsDto {
        val picked = day ?: jdbc.queryForObject(
            """SELECT coalesce(max(day) FILTER (WHERE day < :today), max(day)) FROM standardn_daily_tills""",
            MapSqlParameterSource().addValue("today", Date.valueOf(today)), Date::class.java,
        )?.toLocalDate() ?: return StandardNTillsDto(null, 0, 0, emptyList())
        val params = MapSqlParameterSource().addValue("day", Date.valueOf(picked))
        val totals = jdbc.queryForList(
            "SELECT count(*) AS n, count(*) FILTER (WHERE epharm_receipts > 0) AS c FROM standardn_daily_tills WHERE day = :day",
            params,
        ).first()
        val without = jdbc.query(
            """SELECT t.profile_id, t.ws_id, t.receipts,
                      (SELECT string_agg(p.name, ' / ' ORDER BY p.name)
                       FROM pharmacies p WHERE p.standardn_profile_id = t.profile_id AND p.active) AS pharmacy,
                      (SELECT min(p.city) FROM pharmacies p WHERE p.standardn_profile_id = t.profile_id AND p.active) AS city,
                      EXISTS (SELECT 1 FROM standardn_daily_tills o
                              WHERE o.day = t.day AND o.profile_id = t.profile_id AND o.epharm_receipts > 0) AS other
               FROM standardn_daily_tills t
               WHERE t.day = :day AND t.epharm_receipts = 0
               ORDER BY t.receipts DESC, t.profile_id, t.ws_id""",
            params,
        ) { rs, _ ->
            StandardNTillGapDto(
                profileId = rs.getLong(1),
                wsId = rs.getLong(2),
                receipts = rs.getInt(3),
                pharmacy = rs.getString(4),
                city = rs.getString(5),
                otherTillCovered = rs.getBoolean(6),
            )
        }
        return StandardNTillsDto(
            day = picked,
            tills = (totals["n"] as Number).toInt(),
            coveredTills = (totals["c"] as Number).toInt(),
            without = without,
        )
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

        overrideWithMatchedReceipts(windowStart, to, epProfiles, epIins)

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
        jdbc.update(
            """UPDATE standardn_daily_coverage c SET sn_tills = t.n, covered_tills = t.covered
               FROM (SELECT day, count(*) AS n, count(*) FILTER (WHERE epharm_receipts > 0) AS covered
                     FROM standardn_daily_tills WHERE day BETWEEN :from AND :to GROUP BY day) t
               WHERE c.day = t.day""",
            range,
        )
    }

    /**
     * Where Standard-N receipts were matched to ePharm one by one (DOCS.ID), the day of a receipt is its Standard-N shift
     * day, not the day ePharm printed it: pharmacies and their ePharm receipts come from `standardn_daily_tills`, the
     * recognised IINs from `standardn_daily_seller_receipts` (receipts ePharm put on the same person). Days without such
     * rows keep the print-day figures already in the maps.
     */
    private fun overrideWithMatchedReceipts(
        from: LocalDate,
        to: LocalDate,
        epProfiles: MutableMap<LocalDate, MutableMap<Long, Int>>,
        epIins: MutableMap<LocalDate, MutableSet<String>>,
    ) {
        val range = MapSqlParameterSource().addValue("from", Date.valueOf(from)).addValue("to", Date.valueOf(to))
        val tillProfiles = HashMap<LocalDate, MutableMap<Long, Int>>()
        jdbc.query(
            """SELECT day, profile_id, sum(epharm_receipts) FROM standardn_daily_tills
               WHERE day BETWEEN :from AND :to GROUP BY day, profile_id""",
            range,
            RowCallbackHandler { rs ->
                val n = rs.getInt(3)
                val day = tillProfiles.getOrPut(rs.getDate(1).toLocalDate()) { HashMap() }
                if (n > 0) day[rs.getLong(2)] = n
            },
        )
        tillProfiles.forEach { (day, profiles) -> epProfiles[day] = profiles }
        val matchedIins = HashMap<LocalDate, MutableSet<String>>()
        jdbc.query(
            """SELECT day, iin, own_name_receipts FROM standardn_daily_seller_receipts
               WHERE day BETWEEN :from AND :to AND user_id <> $SHARED_LOGIN""",
            range,
            RowCallbackHandler { rs ->
                val day = matchedIins.getOrPut(rs.getDate(1).toLocalDate()) { HashSet() }
                if (rs.getInt(3) > 0) normalIin(rs.getString(2))?.let { day += it }
            },
        )
        matchedIins.forEach { (day, iins) -> epIins[day] = iins }
    }

    /** Stored coverage rows of [from]..[to], in order. */
    @Transactional(readOnly = true)
    fun between(from: LocalDate, to: LocalDate): List<StandardNCoverageDayDto> = jdbc.query(
        """SELECT day, sn_pharmacies, covered_pharmacies, sn_receipts, epharm_receipts, sn_sellers, recognized,
                  sn_sellers_30d, recognized_30d, complete, sn_tills, covered_tills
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
            snTills = rs.getInt(11),
            coveredTills = rs.getInt(12),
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
/** One till of one day: its Standard-N receipts and how many of them ePharm got from the till. */
internal data class TillDay(val day: LocalDate, val profileId: Long, val wsId: Long, val receipts: Int, val epharmReceipts: Int)

/** One Standard-N user of one shift day in one profile: receipts, those ePharm got, those it put on the same person. */
internal data class SellerReceiptsDay(
    val day: LocalDate,
    val profileId: Long,
    val userId: Long,
    val iin: String?,
    val receipts: Int,
    val epharmReceipts: Int,
    val ownNameReceipts: Int,
)

internal object StandardNCoverageMath {
    /**
     * Receipts per day, profile and Standard-N user of [from]..[to]. [ePharmIin] gives, for a receipt ePharm got from the
     * till, the IIN of the pharmacist it was put on ("" when none), and null when ePharm did not get it. Receipts without
     * a user are left out.
     */
    fun sellerReceipts(
        from: LocalDate,
        to: LocalDate,
        docs: List<StandardNTillDoc>,
        ePharmIin: (profile: Long, doc: Long) -> String?,
    ): List<SellerReceiptsDay> =
        docs.filter { !it.day.isBefore(from) && !it.day.isAfter(to) && it.userId != null }
            .groupBy { Triple(it.day, it.profileId, it.userId!!) }
            .map { (key, same) ->
                val iin = same.firstNotNullOfOrNull { StandardNCoverageService.normalIin(it.iin) }
                val got = same.map { ePharmIin(it.profileId, it.docId) }
                SellerReceiptsDay(
                    day = key.first, profileId = key.second, userId = key.third, iin = iin,
                    receipts = same.size,
                    epharmReceipts = got.count { it != null },
                    ownNameReceipts = if (iin == null) 0 else got.count { it == iin },
                )
            }
            .sortedWith(compareBy({ it.day }, { it.profileId }, { it.userId }))

    /** Receipts per day, profile and till of [from]..[to]; [ownReceipt] says whether ePharm got that DOCS.ID itself. */
    fun tills(
        from: LocalDate,
        to: LocalDate,
        docs: List<StandardNTillDoc>,
        ownReceipt: (profile: Long, doc: Long) -> Boolean,
    ): List<TillDay> =
        docs.filter { !it.day.isBefore(from) && !it.day.isAfter(to) }
            .groupBy { Triple(it.day, it.profileId, it.wsId) }
            .map { (key, same) ->
                TillDay(key.first, key.second, key.third, same.size, same.count { ownReceipt(it.profileId, it.docId) })
            }
            .sortedWith(compareBy({ it.day }, { it.profileId }, { it.wsId }))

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
