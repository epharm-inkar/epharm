package kz.epharm.receipts.central

import com.fasterxml.jackson.databind.ObjectMapper
import java.math.BigDecimal
import java.math.RoundingMode
import java.security.MessageDigest
import java.sql.Timestamp
import java.time.LocalDate
import java.time.ZoneId
import org.slf4j.LoggerFactory
import org.springframework.jdbc.core.RowCallbackHandler
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate
import org.springframework.stereotype.Service
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate

/** What one import did, counts only (no names, no IIN): this goes to the server log. */
data class LostReceiptReport(
    val day: LocalDate,
    val read: Int,
    val arrived: Int,
    val tillWithoutEpharm: Int,
    val skipped: Map<String, Int>,
    val inserted: Int,
    val withSeller: Int,
    val tenge: Long,
)

/**
 * Moves the sale receipts a till with ePharm did not send from the central Standard-N database into `pos_sales`
 * (`capture_source = 'standardn-central-import'`). The rules are those of the hand-run import the owner approved on
 * 02.12.2026 («Да, перенеси») and that ran every day until 08.12 (knowledge/epharm/tools/sn-lost-receipts-build.py):
 * - only a till (pharmacy + fiscal register) that sent ePharm at least one receipt that day counts as a till with
 *   ePharm; a register without ePharm is never credited. [forcedProfiles]: a pharmacy whose single register runs ePharm
 *   but sends nothing, counted only when that profile had exactly one register that day; [allTills] (owner
 *   11.12.2026, `STANDARDN_CENTRAL_IMPORT_ALL_TILLS`): every register of every profile counts, so a second till without
 *   ePharm credits its sellers too; a receipt whose document id and sum already arrived under another pharmacy (a till
 *   linked to the wrong card) is not doubled;
 * - only whole sales (negative sum, every line sold), a profile of exactly one pharmacy, lines that add up to the
 *   document within 1 tenge;
 * - the sale id is the till's own, so a till that sends the receipt later meets this row and nothing is doubled;
 * - the seller as the server resolves it: the pharmacy's explicit mapping, else the one active card of the Standard-N
 *   directory person; otherwise the receipt stays without a seller (the directory backfill gives it one later).
 */
@Service
class LostReceiptImporter(
    private val jdbc: NamedParameterJdbcTemplate,
    private val source: CentralReceiptSource,
    private val mapper: ObjectMapper,
    transactions: PlatformTransactionManager,
) {
    private val log = LoggerFactory.getLogger(javaClass)
    private val tx = TransactionTemplate(transactions)

    fun import(
        day: LocalDate,
        forcedProfiles: Set<Long> = emptySet(),
        dryRun: Boolean = false,
        allTills: Boolean = false,
    ): LostReceiptReport {
        val from = Timestamp.from(day.atStartOfDay(ALMATY).toInstant())
        // A receipt printed late in the evening may reach the server after midnight.
        val until = Timestamp.from(day.plusDays(1).atTime(6, 0).atZone(ALMATY).toInstant())
        val window = MapSqlParameterSource().addValue("from", from).addValue("until", until)

        val pharmaciesOfProfile = jdbc.query(
            "SELECT id, standardn_profile_id FROM pharmacies WHERE standardn_profile_id IS NOT NULL ORDER BY id",
        ) { rs, _ -> rs.getLong(2) to rs.getString(1) }.groupBy({ it.first }, { it.second })
        val arrived = HashMap<String, MutableSet<Long>>()
        // Document id and sum of every receipt that arrived, whatever pharmacy it went to.
        val arrivedAnywhere = HashSet<Pair<Long, Long>>()
        jdbc.query(
            """SELECT pharmacy_id, source_document_id, total_amount FROM pos_sales
               WHERE printed_at >= :from AND printed_at < :until AND source_document_id IS NOT NULL""",
            window,
            RowCallbackHandler { rs ->
                arrived.getOrPut(rs.getString(1)) { HashSet() } += rs.getLong(2)
                arrivedAnywhere += rs.getLong(2) to rs.getLong(3)
            },
        )
        val profiles = if (allTills) pharmaciesOfProfile.keys
            else pharmaciesOfProfile.filterValues { ids -> ids.any { it in arrived } }.keys + forcedProfiles
        if (profiles.isEmpty()) return LostReceiptReport(day, 0, 0, 0, emptyMap(), 0, 0, 0)

        val docs = source.receipts(profiles, day)
        val catalogue = Catalogue.load(jdbc)
        val sellers = Sellers.load(jdbc)

        fun arrivedAlready(d: CentralReceipt) =
            pharmaciesOfProfile[d.profileId].orEmpty().any { d.documentId in arrived[it].orEmpty() }
        // A till: a profile's fiscal register. It runs ePharm when at least one of its receipts of the day arrived.
        val tillsOn = docs.filter(::arrivedAlready).map { it.profileId to it.register }.toSet()
        val forced = docs.groupBy { it.profileId }
            .filter { (profile, list) -> profile in forcedProfiles && list.map { it.register }.toSet().size == 1 }
            .map { (profile, list) -> profile to list.first().register }.toSet()
        if (forcedProfiles.isNotEmpty()) {
            log.info("Central receipts {}: forced single-register profiles {}, skipped (several registers or none) {}",
                day, forced.map { it.first }.sorted(), (forcedProfiles - forced.map { it.first }.toSet()).sorted())
        }

        val skipped = sortedMapOf<String, Int>()
        fun skip(reason: String) { skipped.merge(reason, 1, Int::plus) }
        var arrivedCount = 0
        var withoutEpharm = 0
        val rows = ArrayList<MapSqlParameterSource>()
        var withSeller = 0
        var tenge = 0L
        for (d in docs) {
            val ids = pharmaciesOfProfile[d.profileId] ?: continue
            val pharmacy = ids.first()
            if (arrivedAlready(d)) { arrivedCount++; continue }
            val till = d.profileId to d.register
            if (!allTills && till !in tillsOn && till !in forced) { withoutEpharm++; continue }
            if (ids.size > 1) { skip("two pharmacies of one profile"); continue }
            if (d.committedAt == null || d.sum.signum() >= 0 || d.lines.isEmpty() || d.lines.any { it.quantity.signum() >= 0 }) {
                skip("not a whole sale"); continue
            }
            val items = d.lines.map { catalogue.item(pharmacy, it) }
            val total = whole(d.lines.fold(BigDecimal.ZERO) { acc, l -> acc + l.sum.negate() })
            if ((BigDecimal.valueOf(total) + d.sum).abs() > BigDecimal.ONE) { skip("lines and document differ"); continue }
            if (allTills && (d.documentId to total) in arrivedAnywhere) { skip("arrived under another pharmacy"); continue }
            val user = d.userId?.toString()
            val explicit = user?.let { sellers.explicit[pharmacy to it] }
            val directory = if (explicit == null && d.userId != null) sellers.directory[pharmacy to d.userId] else null
            val who = explicit ?: directory
            val sourceName = when {
                explicit != null -> "standardn_explicit_mapping"
                directory != null -> "standardn_directory"
                d.userId != null -> "standardn_unmapped"
                else -> "unresolved"
            }
            rows += MapSqlParameterSource()
                .addValue("id", saleId(pharmacy, d.documentId))
                .addValue("pharmacist", who?.id ?: "")
                .addValue("name", who?.name)
                .addValue("user", user)
                .addValue("source", sourceName)
                .addValue("pharmacy", pharmacy)
                .addValue("doc", d.documentId)
                .addValue("total", total)
                .addValue("items", mapper.writeValueAsString(items))
                .addValue("printed", Timestamp.from(d.committedAt.atZone(ALMATY).toInstant()))
                .addValue("iin", if (directory != null && directory.iin?.matches(IIN) == true) directory.iin else null)
            if (who != null) withSeller++
            tenge += total
        }

        val inserted = if (dryRun || rows.isEmpty()) 0 else tx.execute {
            jdbc.batchUpdate(INSERT_SQL, rows.toTypedArray()).count { it > 0 }
        } ?: 0
        if (!dryRun && inserted < rows.size) skipped["already in ePharm"] = rows.size - inserted
        return LostReceiptReport(day, docs.size, arrivedCount, withoutEpharm, skipped, inserted, withSeller, tenge)
    }

    /** The parts the till itself reported for this pharmacy lately: its barcode, name and catalogue id win. */
    private class Catalogue(
        private val parts: Map<Pair<String, String>, Triple<String?, String, String?>>,
        private val productOfBarcode: Map<String, String?>,
    ) {
        fun item(pharmacy: String, line: CentralReceiptLine): Map<String, Any?> {
            val sku = line.partId.toString()
            val known = parts[pharmacy to sku]
            val barcode = known?.first
                ?: barcode(listOf(line.wareBarcode, line.makerBarcode, line.partBarcode1, line.partBarcode))
            return linkedMapOf(
                "qty" to quantity(line.quantity.negate()),
                "sku" to sku,
                "name" to (known?.second ?: line.name ?: ""),
                "price" to whole(line.price),
                "total" to whole(line.sum.negate()),
                "barcode" to barcode,
                "productId" to (known?.third ?: barcode?.let { productOfBarcode[it] }),
            )
        }

        companion object {
            fun load(jdbc: NamedParameterJdbcTemplate): Catalogue {
                val parts = HashMap<Pair<String, String>, Triple<String?, String, String?>>()
                jdbc.query(
                    """SELECT s.pharmacy_id, i->>'sku', coalesce(i->>'barcode', ''),
                              regexp_replace(coalesce(i->>'name', ''), '[[:space:]]+', ' ', 'g'), coalesce(i->>'productId', '')
                       FROM pos_sales s, jsonb_array_elements(s.items) i
                       WHERE s.printed_at > now() - interval '21 days' AND coalesce(i->>'sku', '') <> ''
                       ORDER BY s.printed_at""",
                    RowCallbackHandler { rs ->
                        parts[rs.getString(1) to rs.getString(2)] =
                            Triple(rs.getString(3).ifEmpty { null }, rs.getString(4), rs.getString(5).ifEmpty { null })
                    },
                )
                val votes = HashMap<String, HashMap<String?, Int>>()
                for ((barcode, _, product) in parts.values) {
                    if (barcode != null) votes.getOrPut(barcode) { HashMap() }.merge(product, 1, Int::plus)
                }
                return Catalogue(parts, votes.mapValues { (_, v) -> v.maxBy { it.value }.key })
            }
        }
    }

    private data class Seller(val id: String, val name: String?, val iin: String?)

    private class Sellers(val explicit: Map<Pair<String, String>, Seller>, val directory: Map<Pair<String, Long>, Seller>) {
        companion object {
            fun load(jdbc: NamedParameterJdbcTemplate): Sellers {
                val explicit = jdbc.query(
                    """SELECT m.pharmacy_id, m.external_user_id, ph.id, ph.name FROM posm_pharmacist_mappings m
                       JOIN pharmacists ph ON ph.id = m.pharmacist_id AND ph.status::text = 'active' AND ph.pharmacy_id = m.pharmacy_id
                       WHERE m.active""",
                ) { rs, _ -> (rs.getString(1) to rs.getString(2)) to Seller(rs.getString(3), rs.getString(4), null) }.toMap()
                // The shared login (-1) never gets a seller; a directory person with two active cards gets none either.
                val directory = jdbc.query(
                    """SELECT p.id, d.source_user_id, ph.id, ph.name, ph.iin,
                              count(*) OVER (PARTITION BY p.id, d.source_user_id)
                       FROM pharmacies p
                       JOIN standardn_pharmacist_directory d ON d.source_profile_id = p.standardn_profile_id
                       JOIN pharmacists ph ON ph.iin = d.iin AND ph.status::text = 'active'
                       WHERE d.source_user_id >= 0""",
                ) { rs, _ ->
                    if (rs.getInt(6) != 1) null
                    else (rs.getString(1) to rs.getLong(2)) to Seller(rs.getString(3), rs.getString(4), rs.getString(5))
                }.filterNotNull().toMap()
                return Sellers(explicit, directory)
            }
        }
    }

    companion object {
        val ALMATY: ZoneId = ZoneId.of("Asia/Almaty")
        private val IIN = Regex("^[0-9]{12}$")

        /** The id the till gives this receipt (ReceiptSaleId): pharmacy and Standard-N document. */
        fun saleId(pharmacy: String, document: Long): String {
            val hash = MessageDigest.getInstance("SHA-256").digest("$pharmacy|standardn-doc|$document".toByteArray())
            return "sale_" + hash.joinToString("") { "%02x".format(it) }.take(48)
        }

        /** A whole number of packs as an integer, a part of a pack as a fraction. */
        fun quantity(x: BigDecimal): Number = x.stripTrailingZeros().let { if (it.scale() <= 0) it.toLong() else it.toDouble() }

        /** Whole tenge, half away from zero, as the till rounds. */
        fun whole(x: BigDecimal): Long = x.setScale(0, RoundingMode.HALF_UP).toLong()

        /** The first barcode that looks like one (EAN-8, UPC-A, EAN-13, GTIN-14), else the first value at all. */
        fun barcode(values: List<String?>): String? {
            val present = values.mapNotNull { it?.trim()?.takeIf(String::isNotEmpty) }
            return present.firstOrNull { it.length in setOf(8, 12, 13, 14) && it.all { c -> c in '0'..'9' } } ?: present.firstOrNull()
        }

        private const val INSERT_SQL = """
            INSERT INTO pos_sales (id, pharmacist_id, pharmacist_name, reported_pharmacist_id, pharmacist_source, pharmacy_id,
                                   source_document_id, capture_source, total_amount, items, printed_at, created_at, seller_iin)
            SELECT :id, :pharmacist, :name, :user, :source, :pharmacy, :doc, 'standardn-central-import', :total,
                   CAST(:items AS jsonb), :printed, now(), :iin
            WHERE NOT EXISTS (SELECT 1 FROM pos_sales s WHERE s.pharmacy_id = :pharmacy AND s.source_document_id = :doc)
            ON CONFLICT (id) DO NOTHING
        """
    }
}
