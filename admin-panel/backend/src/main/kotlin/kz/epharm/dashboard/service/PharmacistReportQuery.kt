package kz.epharm.dashboard.service

import java.sql.Timestamp
import java.time.Clock
import java.time.LocalDate
import kotlin.math.roundToLong
import kz.epharm.dashboard.dto.PharmacistReportDto
import kz.epharm.dashboard.dto.PharmacistReportRowDto
import kz.epharm.dashboard.dto.PharmacistReportUnknownDto
import org.springframework.beans.factory.annotation.Value
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Transactional

/**
 * 03.12.2026, Sasha: «Имя фармацевта | сколько дней был активен за последние 30 дней | сколько продал в штуках | в
 * обороте | промо в шт | промо в обороте | показов наших рекомендаций | принято», with dates from and to.
 *
 * A tip is counted as on the Analytics page (every tip shown, `sold_at` = the product is in the same receipt, no time
 * limit); a tip without a seller takes the seller of the receipt that closed it. Promo products are those of the promo
 * block ([PromoProductsSql]). «Active» is the rule of the coverage chart: a sale, a tip shown or a cabinet sign-in.
 */
@Component
class PharmacistReportQuery(
    private val jdbc: NamedParameterJdbcTemplate,
    @Value("\${app.analytics.window-days:90}") private val windowDays: Long,
    private val clock: Clock = Clock.systemUTC(),
) {

    @Transactional(readOnly = true)
    fun between(from: LocalDate?, to: LocalDate?): PharmacistReportDto {
        val period = AnalyticsPeriod.of(from, to, windowDays, clock)
        val active = AnalyticsPeriod(period.to.minusDays(ACTIVE_DAYS - 1), period.to)
        val places = placeCells(period)
        val activeDays = jdbc.query(ACTIVE, params(active)) { rs, _ ->
            rs.getString("pharmacist_id") to rs.getInt("days")
        }.toMap()

        val byPerson = places.filter { it.pharmacistId.isNotBlank() }.groupBy { it.pharmacistId }
        val people = people()
        val pharmacies = pharmacies()
        val rows = (byPerson.keys + activeDays.keys).map { id ->
            val cells = byPerson[id].orEmpty()
            val person = people[id]
            val pharmacy = pharmacies[mainPharmacy(cells) ?: person?.pharmacyId]
            PharmacistReportRowDto(
                id = id,
                name = person?.name ?: cells.firstNotNullOfOrNull { it.reportedName } ?: id,
                pharmacyName = pharmacy?.name.orEmpty(),
                city = pharmacy?.city.orEmpty(),
                activeDays = activeDays[id] ?: 0,
                receipts = cells.sumOf { it.receipts },
                packs = cells.sumOf { it.packs },
                amount = cells.sumOf { it.amount },
                promoPacks = cells.sumOf { it.promoPacks },
                promoAmount = cells.sumOf { it.promoAmount }.roundToLong(),
                shown = cells.sumOf { it.shown },
                accepted = cells.sumOf { it.accepted },
            )
        }
        val unknown = places.filter { it.pharmacistId.isBlank() }
        return PharmacistReportDto(
            from = period.from.toString(),
            to = period.to.toString(),
            activeFrom = active.from.toString(),
            activeTo = active.to.toString(),
            rows = rows.sortedWith(
                compareByDescending<PharmacistReportRowDto> { it.accepted }
                    .thenByDescending { it.shown }.thenByDescending { it.amount }.thenBy { it.name }.thenBy { it.id },
            ),
            unknown = PharmacistReportUnknownDto(
                receipts = unknown.sumOf { it.receipts },
                amount = unknown.sumOf { it.amount },
                shown = unknown.sumOf { it.shown },
                accepted = unknown.sumOf { it.accepted },
            ),
        )
    }

    /** What one pharmacist did in one pharmacy: the pharmacy of the row is the one with most receipts, then tips. */
    private data class Cell(
        val pharmacistId: String,
        val pharmacyId: String,
        val reportedName: String? = null,
        val receipts: Int = 0,
        val amount: Long = 0,
        val packs: Double = 0.0,
        val promoPacks: Double = 0.0,
        val promoAmount: Double = 0.0,
        val shown: Int = 0,
        val accepted: Int = 0,
    )

    private data class Person(val name: String, val pharmacyId: String?)
    private data class Pharmacy(val name: String, val city: String)

    private fun params(period: AnalyticsPeriod) = MapSqlParameterSource()
        .addValue("since", Timestamp.from(period.since))
        .addValue("until", Timestamp.from(period.until))
        .addValue("firstDay", period.from.toString())
        .addValue("lastDay", period.to.toString())

    private fun placeCells(period: AnalyticsPeriod): List<Cell> =
        jdbc.query(SALES, params(period)) { rs, _ ->
            Cell(
                pharmacistId = rs.getString("pharmacist_id"),
                pharmacyId = rs.getString("pharmacy_id"),
                reportedName = rs.getString("reported_name"),
                receipts = rs.getInt("receipts"),
                amount = rs.getLong("amount"),
                packs = rs.getDouble("packs"),
                promoPacks = rs.getDouble("promo_packs"),
                promoAmount = rs.getDouble("promo_amount"),
            )
        } + jdbc.query(TIPS, params(period)) { rs, _ ->
            Cell(
                pharmacistId = rs.getString("pharmacist_id"),
                pharmacyId = rs.getString("pharmacy_id"),
                shown = rs.getInt("shown"),
                accepted = rs.getInt("accepted"),
            )
        }

    private fun mainPharmacy(cells: List<Cell>): String? =
        cells.groupBy { it.pharmacyId }.filterKeys { it.isNotBlank() }
            .maxWithOrNull(
                compareBy({ it.value.sumOf { c -> c.receipts } }, { it.value.sumOf { c -> c.shown } }, { it.key }),
            )?.key

    private fun people(): Map<String, Person> =
        jdbc.query("SELECT id, name, pharmacy_id FROM pharmacists") { rs, _ ->
            rs.getString("id") to Person(rs.getString("name"), rs.getString("pharmacy_id"))
        }.toMap()

    private fun pharmacies(): Map<String, Pharmacy> =
        jdbc.query("SELECT id, name, CASE WHEN city = '—' THEN '' ELSE city END AS city FROM pharmacies") { rs, _ ->
            rs.getString("id") to Pharmacy(rs.getString("name"), rs.getString("city").orEmpty())
        }.toMap()

    private companion object {
        const val ACTIVE_DAYS = 30L

        // One pass over the receipts of the period: they are the bulk of the work. Promo or not is decided once per
        // product, not per line: the name key is a regexp, and a month holds about a million lines of a few thousand
        // products. Receipts without a seller are only counted, so their lines stay unread; a receipt without lines is
        // still a receipt.
        val SALES = """
            WITH ${PromoProductsSql.CTE}, lines AS MATERIALIZED (
                SELECT s.pharmacist_id, s.pharmacy_id, s.pharmacist_name, s.total_amount, COALESCE(i.line, 1) AS line,
                       COALESCE(i.it ->> 'barcode', '') AS barcode, COALESCE(i.it ->> 'name', '') AS name,
                       COALESCE((i.it ->> 'qty')::numeric, 0) AS qty, COALESCE((i.it ->> 'total')::numeric, 0) AS total
                FROM pos_sales s
                LEFT JOIN LATERAL jsonb_array_elements(
                    CASE WHEN s.pharmacist_id = '' THEN '[]'::jsonb ELSE s.items END
                ) WITH ORDINALITY AS i(it, line) ON TRUE
                WHERE s.printed_at >= :since AND s.printed_at < :until AND ${PromoProductsSql.notRefund("s")}
            ), promo_products AS (
                SELECT p.barcode, p.name FROM (SELECT DISTINCT barcode, name FROM lines) p
                WHERE ${PromoProductsSql.isPromo("p.barcode", "p.name")}
            )
            SELECT l.pharmacist_id, l.pharmacy_id, MAX(NULLIF(l.pharmacist_name, '')) AS reported_name,
                   COUNT(*) FILTER (WHERE l.line = 1) AS receipts,
                   COALESCE(SUM(l.total_amount) FILTER (WHERE l.line = 1), 0) AS amount,
                   SUM(l.qty) AS packs,
                   COALESCE(SUM(l.qty) FILTER (WHERE pp.name IS NOT NULL), 0) AS promo_packs,
                   COALESCE(SUM(l.total) FILTER (WHERE pp.name IS NOT NULL), 0) AS promo_amount
            FROM lines l
            LEFT JOIN promo_products pp ON pp.barcode = l.barcode AND pp.name = l.name
            GROUP BY 1, 2
        """.trimIndent()

        val TIPS = """
            SELECT COALESCE(NULLIF(e.pharmacist_id, ''), s.pharmacist_id, '') AS pharmacist_id, e.pharmacy_id,
                   COUNT(*) AS shown, COUNT(*) FILTER (WHERE e.sold_at IS NOT NULL) AS accepted
            FROM recommendation_events e
            LEFT JOIN pos_sales s ON s.id = e.sale_id
            WHERE e.shown_at >= :since AND e.shown_at < :until
            GROUP BY 1, 2
        """.trimIndent()

        // A sale of the day is one probe of the (pharmacist_id, printed_at) index per person and day. LIMIT 1 keeps it a
        // probe: an EXISTS is turned into a join that reads every receipt of the 30 days.
        val ACTIVE = """
            WITH days AS (
                SELECT d::date AS day, d::date::timestamp AT TIME ZONE 'Asia/Almaty' AS since,
                       (d::date + 1)::timestamp AT TIME ZONE 'Asia/Almaty' AS until
                FROM generate_series(CAST(:firstDay AS date), CAST(:lastDay AS date), INTERVAL '1 day') d
            )
            SELECT a.pharmacist_id, COUNT(*) AS days FROM (
                SELECT p.id AS pharmacist_id, d.day
                FROM pharmacists p
                CROSS JOIN days d
                CROSS JOIN LATERAL (SELECT 1 FROM pos_sales s
                                    WHERE s.pharmacist_id = p.id AND s.pharmacist_id <> ''
                                      AND s.printed_at >= d.since AND s.printed_at < d.until
                                    LIMIT 1) sale
                UNION
                SELECT r.pharmacist_id, (r.shown_at AT TIME ZONE 'Asia/Almaty')::date
                FROM recommendation_events r
                WHERE r.pharmacist_id <> '' AND r.shown_at >= :since AND r.shown_at < :until
                UNION
                SELECT t.pharmacist_id, (t.created_at AT TIME ZONE 'Asia/Almaty')::date
                FROM mobile_refresh_tokens t
                WHERE t.created_at >= :since AND t.created_at < :until
            ) a
            GROUP BY a.pharmacist_id
        """.trimIndent()
    }
}
