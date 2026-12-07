package kz.epharm.pharmacists.service

import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Service

data class PharmacistHomePharmacyMove(
    val pharmacistId: String,
    val fromPharmacyId: String?,
    val toPharmacyId: String,
    val receipts: Int,
)

/**
 * A pharmacist's card follows the pharmacy where she sells (owner, 07.12.2026: «Дистрибутив ePharm же привязан к
 * аптеке, а не к человеку… такого быть не должно»).
 *
 * The card's pharmacy used to be set once, at registration, and never changed. Receipts were always credited by the
 * till, so money was right, but a pharmacist who moved to another pharmacy kept seeing the old address in the till's
 * «Мой кабинет» window and in the cabinet (30.11: Doszhanova and 5 more fixed by hand; 07.12: Zheksembekova, Kaskelen ->
 * Uzynagash, 7 days of receipts in the new pharmacy).
 *
 * A card moves to pharmacy X when, in the last [windowDays] days:
 * - X is the pharmacy with most of her receipts, on at least [minDays] different days (Almaty);
 * - her card's pharmacy has none of her receipts (someone working in two pharmacies keeps her card);
 * - X is active and the Standard-N directory has her IIN in X's profile. This guards against a till installed with
 *   another pharmacy's kit: its receipts carry the wrong pharmacy, and the directory would not confirm her there.
 *
 * One UPDATE, idempotent: a second run moves nobody. Every move is logged.
 */
@Service
class PharmacistHomePharmacySync(
    private val jdbc: JdbcTemplate,
    @Value("\${app.pharmacists.home-pharmacy.enabled:true}") private val enabled: Boolean,
    @Value("\${app.pharmacists.home-pharmacy.window-days:7}") private val windowDays: Int,
    @Value("\${app.pharmacists.home-pharmacy.min-days:2}") private val minDays: Int,
) {
    private val log = LoggerFactory.getLogger(javaClass)

    @Scheduled(
        cron = "\${app.pharmacists.home-pharmacy.cron:0 41 * * * *}",
        zone = "Asia/Almaty",
    )
    fun scheduledRun() {
        if (!enabled) return
        runCatching { run() }
            .onFailure { log.warn("Pharmacist home pharmacy sync failed, the next run repeats it: {}", it.message) }
    }

    fun run(): List<PharmacistHomePharmacyMove> {
        val moves = jdbc.query(MOVE_SQL, { rs, _ ->
            PharmacistHomePharmacyMove(
                pharmacistId = rs.getString("id"),
                fromPharmacyId = rs.getString("from_pharmacy_id"),
                toPharmacyId = rs.getString("to_pharmacy_id"),
                receipts = rs.getInt("receipts"),
            )
        }, windowDays, minDays)
        moves.forEach {
            log.info(
                "Pharmacist {} moved to the pharmacy where she sells: {} -> {} ({} receipts in {} days)",
                it.pharmacistId, it.fromPharmacyId, it.toPharmacyId, it.receipts, windowDays,
            )
        }
        return moves
    }

    private companion object {
        val MOVE_SQL = """
            WITH s AS (
                SELECT pharmacist_id AS pid, pharmacy_id AS aid, COUNT(*) AS n,
                       COUNT(DISTINCT (printed_at AT TIME ZONE 'Asia/Almaty')::date) AS days
                FROM pos_sales
                WHERE printed_at > now() - make_interval(days => ?)
                  AND COALESCE(pharmacist_id, '') <> '' AND pharmacy_id IS NOT NULL
                GROUP BY 1, 2
            ),
            top AS (SELECT DISTINCT ON (pid) pid, aid, n, days FROM s ORDER BY pid, n DESC, aid),
            moves AS (
                SELECT p.id AS pid, p.pharmacy_id AS from_id, ph.id AS to_id, ph.name, ph.city, t.n
                FROM pharmacists p
                JOIN top t ON t.pid = p.id
                JOIN pharmacies ph ON ph.id = t.aid AND ph.active
                WHERE p.status = 'active'
                  AND p.pharmacy_id IS DISTINCT FROM t.aid
                  AND t.days >= ?
                  AND NOT EXISTS (SELECT 1 FROM s WHERE s.pid = p.id AND s.aid = p.pharmacy_id)
                  AND EXISTS (
                      SELECT 1 FROM standardn_pharmacist_directory d
                      WHERE d.iin = p.iin AND d.source_profile_id = ph.standardn_profile_id
                  )
            )
            UPDATE pharmacists p
            SET pharmacy_id = m.to_id, pharmacy_name = m.name, city = COALESCE(m.city, p.city), updated_at = now()
            FROM moves m
            WHERE p.id = m.pid
            RETURNING p.id, m.from_id AS from_pharmacy_id, m.to_id AS to_pharmacy_id, m.n AS receipts
        """.trimIndent()
    }
}
