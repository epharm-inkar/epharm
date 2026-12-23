package kz.epharm.dashboard.service

import java.sql.Timestamp
import java.time.Clock
import java.time.LocalDate
import kotlin.math.roundToLong
import kz.epharm.dashboard.dto.PharmacistReportDto
import kz.epharm.dashboard.dto.PharmacistReportRowDto
import kz.epharm.dashboard.dto.PharmacistReportUnknownDto
import kz.epharm.dashboard.dto.SubstitutionPharmacyDto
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
 * block ([PromoProductsSql]). Sales come from the sums by day ([PharmacistSalesDaily]), never from the receipts. «Active» is the rule of the coverage chart: a sale, a tip shown or a cabinet sign-in.
 *
 * 10.12.2026, Sasha: «сюда колонку сколько заработала бонусов». Earned bonuses are the «earned» side of the wallet ledger
 * credited in those days ([EARNED]): the sales premium (less its corrections), tips, training and merch tasks.
 * Payouts and hand corrections of the balance are not earnings and carry `earned_delta_kzt = 0`.
 */
@Component
class PharmacistReportQuery(
    private val jdbc: NamedParameterJdbcTemplate,
    @Value("\${app.analytics.window-days:90}") private val windowDays: Long,
    private val clock: Clock = Clock.systemUTC(),
) {

    @Transactional(readOnly = true)
    fun between(from: LocalDate?, to: LocalDate?): PharmacistReportDto {
        jdbc.jdbcTemplate.execute(StatementLimit.PAGE)
        val period = AnalyticsPeriod.of(from, to, windowDays, clock)
        val active = AnalyticsPeriod(period.to.minusDays(ACTIVE_DAYS - 1), period.to)
        val places = placeCells(period)
        val activeDays = jdbc.query(ACTIVE, params(active)) { rs, _ ->
            rs.getString("pharmacist_id") to rs.getInt("days")
        }.toMap()

        val earned = jdbc.query(EARNED, params(period)) { rs, _ ->
            rs.getString("pharmacist_id") to rs.getLong("earned")
        }.toMap()

        val byPerson = places.filter { it.pharmacistId.isNotBlank() }.groupBy { it.pharmacistId }
        val people = people()
        val pharmacyOf = (byPerson.keys + activeDays.keys + earned.keys)
            .associateWith { id -> mainPharmacy(byPerson[id].orEmpty()) ?: people[id]?.pharmacyId }
        val pharmacies = pharmacies(pharmacyOf.values.filterNotNull().toSet())
        val rows = pharmacyOf.map { (id, pharmacyId) ->
            val cells = byPerson[id].orEmpty()
            val person = people[id]
            val pharmacy = pharmacies[pharmacyId]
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
                bonus = earned[id] ?: 0,
                division = pharmacy?.division,
                director = pharmacy?.director.orEmpty(),
                manager = pharmacy?.manager.orEmpty(),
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
            missingDays = missingDays(period),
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

    /** Days of the period that are still being computed: the page says so instead of showing less in silence. */
    private fun missingDays(period: AnalyticsPeriod): Int {
        val ready = jdbc.queryForObject(
            "SELECT COUNT(*) FROM pharmacist_sales_days WHERE day BETWEEN CAST(:firstDay AS date) AND CAST(:lastDay AS date)",
            params(period),
            Int::class.java,
        ) ?: 0
        return (period.days.toInt() - ready).coerceAtLeast(0)
    }

    private fun people(): Map<String, Person> =
        jdbc.query("SELECT id, name, pharmacy_id FROM pharmacists") { rs, _ ->
            rs.getString("id") to Person(rs.getString("name"), rs.getString("pharmacy_id"))
        }.toMap()

    private fun pharmacies(ids: Set<String>): Map<String, SubstitutionPharmacyDto> =
        PharmacyPlaces.pharmacies(jdbc, ids).associateBy { it.id }

    private companion object {
        const val ACTIVE_DAYS = 30L

        const val SALES = """
            SELECT pharmacist_id, pharmacy_id, MAX(reported_name) AS reported_name, SUM(receipts) AS receipts,
                   SUM(amount) AS amount, SUM(packs) AS packs, SUM(promo_packs) AS promo_packs,
                   SUM(promo_amount) AS promo_amount
            FROM pharmacist_sales_daily
            WHERE day BETWEEN CAST(:firstDay AS date) AND CAST(:lastDay AS date)
            GROUP BY 1, 2
        """

        val TIPS = """
            SELECT COALESCE(NULLIF(e.pharmacist_id, ''), s.pharmacist_id, '') AS pharmacist_id, e.pharmacy_id,
                   COUNT(*) AS shown, COUNT(*) FILTER (WHERE e.sold_at IS NOT NULL) AS accepted
            FROM recommendation_shows e
            LEFT JOIN pos_sales s ON s.id = e.sale_id
            WHERE e.shown_at >= :since AND e.shown_at < :until
            GROUP BY 1, 2
        """.trimIndent()

        /** Corrections of the premium are negative, so a sum of zero is a pharmacist with nothing earned. */
        val EARNED = """
            SELECT pharmacist_id, SUM(earned_delta_kzt) AS earned
            FROM pharmacist_wallet_entries
            WHERE created_at >= :since AND created_at < :until
            GROUP BY pharmacist_id
            HAVING SUM(earned_delta_kzt) <> 0
        """.trimIndent()

        val ACTIVE = """
            SELECT a.pharmacist_id, COUNT(*) AS days FROM (
                SELECT pharmacist_id, day
                FROM pharmacist_sales_daily
                WHERE pharmacist_id <> '' AND day BETWEEN CAST(:firstDay AS date) AND CAST(:lastDay AS date)
                UNION
                SELECT r.pharmacist_id, (r.shown_at AT TIME ZONE 'Asia/Almaty')::date
                FROM recommendation_shows r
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
