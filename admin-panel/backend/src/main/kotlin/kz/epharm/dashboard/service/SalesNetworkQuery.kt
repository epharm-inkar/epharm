package kz.epharm.dashboard.service

import java.sql.Date
import java.time.Clock
import java.time.LocalDate
import kz.epharm.dashboard.dto.SalesCoverageDto
import kz.epharm.dashboard.dto.SalesNetworkCellDto
import kz.epharm.dashboard.dto.SalesNetworkDayDto
import kz.epharm.dashboard.dto.SalesNetworkDto
import kz.epharm.dashboard.dto.SalesNetworkFiguresDto
import kz.epharm.dashboard.dto.SubstitutionPharmacyDto
import kz.epharm.mobile.earn.BonusNameKey
import kz.epharm.snsales.SnSalesQuery
import kz.epharm.snsales.SnShare
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate
import org.springframework.stereotype.Component

/**
 * Sales, receipts and promo of the whole network from the Standard-N sales held by `SnSalesJob` (INK-527, owner
 * 14.12.2026: «Алматы за 30 дней +65%… ну это же неправда»). ePharm lost whole days of receipts in November (03–14.11 and
 * 18–24.11 almost nothing came), so its own figures cannot carry a growth; Standard-N has every receipt of every till.
 * A promo product is matched as on the tills: by any of its barcodes, or by the name key of a promo without barcodes.
 */
@Component
class SalesNetworkQuery(
    private val jdbc: NamedParameterJdbcTemplate,
    private val clock: Clock = Clock.systemUTC(),
) {
    /** Runs inside the caller's read-only transaction. Null when the server holds no Standard-N day of the period. */
    fun network(period: AnalyticsPeriod): SalesNetworkDto? {
        jdbc.jdbcTemplate.execute(SLOW)
        val yesterday = LocalDate.now(clock.withZone(AnalyticsPeriod.ALMATY)).minusDays(1)
        if (period.from.isAfter(yesterday)) return null
        val now = AnalyticsPeriod(period.from, minOf(period.to, yesterday))
        val before = SalesReportQuery.previousOf(now)
        val nowRows = rows(now)
        if (nowRows.isEmpty()) return null
        val beforeRows = rows(before)
        val held = heldDays(now)
        val heldBefore = heldDays(before)
        val nowByPharmacy = byProfile(nowRows)
        val beforeByPharmacy = byProfile(beforeRows)
        val profiles = nowByPharmacy.keys + beforeByPharmacy.keys
        val places = places(profiles)
        val cells = profiles.map { profile ->
            SalesNetworkCellDto(
                pharmacyId = places[profile]?.id ?: "sn:$profile",
                now = nowByPharmacy[profile] ?: SalesNetworkFiguresDto(),
                before = beforeByPharmacy[profile] ?: SalesNetworkFiguresDto(),
            )
        }.sortedBy { it.pharmacyId }
        val byDay = nowRows.groupBy { it.day }
        val daily = now.dates().filter { it in byDay }.map { day ->
            val f = byDay.getValue(day).fold(SalesNetworkFiguresDto()) { acc, r -> acc + r.figures }
            SalesNetworkDayDto(day.toString(), f.receipts, f.amount, f.promoAmount)
        }
        return SalesNetworkDto(
            from = now.from.toString(),
            to = now.to.toString(),
            previousFrom = before.from.toString(),
            previousTo = before.to.toString(),
            days = now.days.toInt(),
            heldDays = held,
            previousHeldDays = heldBefore,
            complete = held == now.days.toInt() && heldBefore == before.days.toInt(),
            cells = cells,
            daily = daily,
            pharmacies = profiles.mapNotNull { places[it] }.distinctBy { it.id }.sortedBy { it.id },
        )
    }

    /** The share of the Standard-N receipts that reached ePharm from its own tills, by the hourly coverage job. */
    fun coverage(period: AnalyticsPeriod): SalesCoverageDto {
        val before = SalesReportQuery.previousOf(period)
        return SalesCoverageDto(nowPct = share(period), beforePct = share(before))
    }

    private fun share(period: AnalyticsPeriod): Double? =
        jdbc.query(
            "SELECT SUM(epharm_receipts) e, SUM(sn_receipts) s FROM standardn_daily_coverage WHERE day BETWEEN :from AND :to",
            params(period),
        ) { rs, _ -> SnShare.pct(rs.getObject("e"), rs.getObject("s")) }.firstOrNull()

    private data class Row(val day: LocalDate, val profileId: Long, val figures: SalesNetworkFiguresDto)

    private fun rows(period: AnalyticsPeriod): List<Row> =
        jdbc.query(ROWS, params(period)) { rs, _ ->
            Row(
                day = rs.getDate("day").toLocalDate(),
                profileId = rs.getLong("profile_id"),
                figures = SalesNetworkFiguresDto(
                    receipts = rs.getInt("receipts"),
                    amount = Math.round(rs.getLong("amount_tiyn") / 100.0),
                    promoAmount = Math.round(rs.getLong("promo_tiyn") / 100.0),
                ),
            )
        }

    private fun byProfile(rows: List<Row>): Map<Long, SalesNetworkFiguresDto> =
        rows.groupBy { it.profileId }.mapValues { (_, r) -> r.fold(SalesNetworkFiguresDto()) { acc, x -> acc + x.figures } }

    private fun heldDays(period: AnalyticsPeriod): Int =
        jdbc.queryForObject("SELECT COUNT(*) FROM sn_sales_days WHERE day BETWEEN :from AND :to", params(period), Int::class.java) ?: 0

    private fun places(profiles: Set<Long>): Map<Long, SubstitutionPharmacyDto> {
        if (profiles.isEmpty()) return emptyMap()
        return jdbc.query(
            "WITH ${SnSalesQuery.PLACE} SELECT place.*, COALESCE(m.manager, '') AS manager FROM place " +
                "LEFT JOIN pharmacy_managers m ON m.standardn_profile_id = place.profile_id WHERE place.profile_id IN (:ids)",
            MapSqlParameterSource("ids", profiles),
        ) { rs, _ ->
            val profile = rs.getLong("profile_id")
            profile to SubstitutionPharmacyDto(
                id = rs.getString("pharmacy_id") ?: "sn:$profile",
                name = rs.getString("pharmacy_name").orEmpty(),
                city = rs.getString("city").orEmpty(),
                division = rs.getObject("division")?.let { (it as Number).toInt() },
                director = rs.getString("director").orEmpty(),
                manager = rs.getString("manager").orEmpty(),
            )
        }.toMap()
    }

    private fun params(period: AnalyticsPeriod) =
        MapSqlParameterSource("from", Date.valueOf(period.from)).addValue("to", Date.valueOf(period.to))

    private companion object {
        /** Unpacking a month of products takes more than a page gets on a busy server. */
        const val SLOW = "SET LOCAL statement_timeout = '60s'"

        val ROWS = """
            WITH ${PromoProductsSql.CTE},
            pp AS (
                SELECT COALESCE(array_agg(pr.id), '{}') AS ids
                FROM sn_products pr
                WHERE pr.barcodes && ARRAY(SELECT bc FROM promo)
                   OR 'name:' || ${BonusNameKey.sql("pr.name")} IN (SELECT bc FROM promo)
            )
            SELECT s.day, s.profile_id, s.receipts, s.amount_tiyn,
                   (SELECT COALESCE(SUM(u.a), 0) FROM unnest(s.product_ids, s.sum_tiyn) AS u(p, a) WHERE u.p = ANY(pp.ids))
                       AS promo_tiyn
            FROM sn_sales_day s CROSS JOIN pp
            WHERE s.day BETWEEN :from AND :to
        """.trimIndent()
    }
}
