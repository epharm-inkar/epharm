package kz.epharm.kabinet

import java.sql.Date
import java.time.LocalDate
import java.util.concurrent.ConcurrentHashMap
import kz.epharm.helper.HelperAssortment
import kz.epharm.helper.HelperCore
import kz.epharm.helper.HelperDirectory
import kz.epharm.helper.HelperPlace
import kz.epharm.helper.HelperReports
import kz.epharm.helper.HelperScope
import kz.epharm.helper.HelperStock
import kz.epharm.shared.error.AppException
import kz.epharm.shared.error.ErrorCode
import org.springframework.http.HttpStatus
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional

/** One product in one pharmacy by week, the last week first, tiyn. */
data class KabinetProductSale(val weeks: Map<Int, Long>, val last: LocalDate?)

/** One product across the pharmacies of the view: who stopped selling it, who never did, what that costs in a week. */
@Service
class KabinetProducts(
    private val jdbc: JdbcTemplate,
    private val reports: HelperReports,
    private val stock: HelperStock,
    private val directory: HelperDirectory,
) {
    private class Known(val sales: Map<Long, KabinetProductSale>, val stock: Map<Long, Long>)

    private val known = ConcurrentHashMap<String, Known>()

    @Transactional(readOnly = true)
    fun product(scope: HelperScope, id: Int): KabinetProductDto {
        val (name, manufacturer) = stock.product(id) ?: throw AppException(ErrorCode.NOT_FOUND, "Нет такого товара", HttpStatus.NOT_FOUND)
        val core = reports.core() ?: throw AppException(ErrorCode.NOT_FOUND, "Продажи Стандарт-Н ещё не загружены", HttpStatus.NOT_FOUND)
        val stockAt = stock.readAt()?.toString()
        val key = "${core.to}|$stockAt|$id"
        val read = known[key] ?: Known(sales(id, core.to), if (stockAt == null) emptyMap() else stock.stockOf(id, null)).also {
            if (known.size > KEPT) known.clear()
            known[key] = it
        }
        val rows = directory.places().filter { scope.contains(it.profileId) }
            .map { row(it, id, core, read.sales[it.profileId], read.stock[it.profileId] ?: 0) }
        return KabinetProductDto(
            productId = id, name = name, manufacturer = manufacturer, core = id in core.products,
            weekFrom = core.to.minusDays(DAYS - 1).toString(), to = core.to.toString(), stockReadAt = stockAt,
            weeks = (WEEKS - 1 downTo 0).map { w ->
                val end = core.to.minusDays(w * DAYS)
                KabinetWeekDto(end.minusDays(DAYS - 1).toString(), end.toString(), HelperReports.tenge(rows.sumOf { read.sales[it.profileId]?.weeks?.get(w) ?: 0 }))
            },
            lost = rows.sumOf { it.lost },
            pharmacies = rows.sortedWith(compareByDescending<KabinetProductRowDto> { it.lost }.thenByDescending { it.usual }.thenBy { it.profileId }),
        )
    }

    private fun sales(product: Int, to: LocalDate): Map<Long, KabinetProductSale> {
        jdbc.execute("SET LOCAL statement_timeout = '60s'")
        val found = mutableMapOf<Long, KabinetProductSale>()
        jdbc.query(SALES, { rs ->
            val old = found[rs.getLong("profile_id")]
            val last = rs.getDate("last_sale")?.toLocalDate()
            found[rs.getLong("profile_id")] = KabinetProductSale(
                old?.weeks.orEmpty() + (rs.getInt("w") to rs.getLong("a")), listOfNotNull(old?.last, last).maxOrNull(),
            )
        }, Date.valueOf(to), Date.valueOf(to.minusDays(WEEKS * DAYS - 1)), Date.valueOf(to), product)
        return found
    }

    companion object {
        private const val DAYS = 7L
        private const val WEEKS = 8
        private const val KEPT = 200

        private const val SALES = """
            SELECT s.profile_id, (?::date - s.day) / 7 AS w, sum(u.a) AS a, max(s.day) FILTER (WHERE u.a > 0) AS last_sale
              FROM sn_sales_day s CROSS JOIN LATERAL unnest(s.product_ids, s.sum_tiyn) AS u(p, a)
             WHERE s.day BETWEEN ? AND ? AND u.p = ?
             GROUP BY 1, 2"""

        /** The same rule as in the list of losses, so the page and the list never disagree about a pharmacy. */
        fun row(place: HelperPlace, product: Int, core: HelperCore, sale: KabinetProductSale?, stockMilli: Long): KabinetProductRowDto {
            val week = sale?.weeks?.get(0) ?: 0
            val usual = ((1..3).sumOf { sale?.weeks?.get(it) ?: 0 } / 3).coerceAtLeast(0)
            val gaps = if (product in core.products) HelperAssortment.gaps(core, place.profileId) else null
            val state = when {
                gaps != null && product in gaps.stopped -> "stopped"
                gaps != null && product in gaps.missing -> "missing"
                week > 0 -> "sells"
                product !in core.products && usual > 0 -> "stopped"
                else -> "rare"
            }
            val lost = when (state) {
                "stopped" -> usual
                "missing" -> core.products.getValue(product).medianTiyn / 4
                else -> 0
            }
            return KabinetProductRowDto(
                place.profileId, place.city, place.address.ifBlank { place.name }, place.division, place.manager, state,
                stockMilli / 1000.0, sale?.last?.toString(), HelperReports.tenge(week), HelperReports.tenge(usual), HelperReports.tenge(lost),
            )
        }
    }
}
