package kz.epharm.pharmacists.service

import kz.epharm.pharmacists.entity.PharmacistStatus
import kz.epharm.posm.self.StandardNAccountService
import kz.epharm.posm.service.StandardNDirectoryPerson
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service

data class StandardNSellerBackfillResult(val people: Int, val receipts: Int)

/**
 * Receipts that reached ePharm without a seller get one as soon as the Standard-N directory can name the person.
 *
 * A till reports the Standard-N USER_ID of the cashier; the seller is the directory person with that USER_ID in the
 * pharmacy's profile. When the user had no IIN in Standard-N, the receipt stays without a seller. Division managers
 * then enter the IIN, but until 08.12.2026 those earlier receipts got their seller only from a hand-run SQL
 * (knowledge/epharm/tools/ink209-recount-2911.sql, 2 014 + 2 162 receipts on 08.12). This runs the same rules after
 * every directory sync:
 * - only receipts of the last [windowDays] days without a seller, with a numeric USER_ID (the shared login -1 never
 *   gets a seller, INK-209), and no retired staff binding for that user on that till;
 * - the card comes from [StandardNAccountService.ensure]: an existing card by IIN, a pending one taken over, or a new
 *   one in the pharmacy where the person sold most; blocked cards stay without receipts.
 * Idempotent: a second run finds nothing.
 */
@Service
class StandardNSellerBackfill(
    private val jdbc: JdbcTemplate,
    private val accounts: StandardNAccountService,
    @Value("\${app.standardn-directory.seller-backfill.enabled:true}") private val enabled: Boolean,
    @Value("\${app.standardn-directory.seller-backfill.window-days:14}") private val windowDays: Int,
) {
    private val log = LoggerFactory.getLogger(javaClass)

    private data class Candidate(val pharmacyId: String, val iin: String, val fullName: String, val sourceStatus: Int)

    fun run(): StandardNSellerBackfillResult {
        if (!enabled) return StandardNSellerBackfillResult(0, 0)
        val candidates = jdbc.query(
            "SELECT s.pharmacy_id, d.iin, d.full_name, d.source_status $CANDIDATES",
            { rs, _ -> Candidate(rs.getString(1), rs.getString(2), rs.getString(3) ?: "", rs.getInt(4)) },
            windowDays,
        )
        if (candidates.isEmpty()) return StandardNSellerBackfillResult(0, 0)
        var people = 0
        var receipts = 0
        candidates.groupBy { it.iin }.forEach { (iin, sales) ->
            // The pharmacy where the person sold most; ties go to the smaller id so that a rerun picks the same one.
            val home = sales.groupingBy { it.pharmacyId }.eachCount().entries
                .sortedWith(compareByDescending<Map.Entry<String, Int>> { it.value }.thenBy { it.key }).first().key
            val named = sales.firstOrNull { it.pharmacyId == home && it.fullName.isNotBlank() } ?: sales.first()
            val card = runCatching { accounts.ensure(StandardNDirectoryPerson(iin, named.fullName, named.sourceStatus), home) }
                .onFailure { log.warn("Seller backfill: no card for a directory person at {}: {}", home, it.message) }
                .getOrNull()
            if (card == null || card.status != PharmacistStatus.active) return@forEach
            val updated = jdbc.update(
                """
                UPDATE pos_sales x SET pharmacist_id = ?, pharmacist_name = ?, pharmacist_source = 'standardn_directory',
                    seller_iin = ?
                WHERE x.id IN (SELECT s.id $CANDIDATES AND d.iin = ?) AND COALESCE(x.pharmacist_id, '') = ''
                """.trimIndent(),
                card.id, card.name, iin, windowDays, iin,
            )
            if (updated > 0) { people++; receipts += updated }
        }
        if (receipts > 0) log.info("Seller backfill: {} receipts of the last {} days got {} sellers from the Standard-N directory",
            receipts, windowDays, people)
        return StandardNSellerBackfillResult(people, receipts)
    }

    private companion object {
        /** FROM/WHERE shared by the read and the update; the only parameter is the window in days. */
        val CANDIDATES = """
            FROM pos_sales s
            JOIN pharmacies p ON p.id = s.pharmacy_id
            JOIN standardn_pharmacist_directory d ON d.source_profile_id = p.standardn_profile_id
             AND s.reported_pharmacist_id ~ '^[0-9]{1,15}$' AND d.source_user_id = s.reported_pharmacist_id::bigint
            WHERE s.printed_at > now() - make_interval(days => ?)
              AND COALESCE(s.pharmacist_id, '') = ''
              AND d.iin ~ '^[0-9]{12}$'
              AND NOT EXISTS (SELECT 1 FROM posm_source_staff_bindings b WHERE b.pharmacy_id = s.pharmacy_id
                  AND b.device_id = s.device_id AND b.native_user_id = s.reported_pharmacist_id AND b.state <> 'active')
        """.trimIndent()
    }
}
