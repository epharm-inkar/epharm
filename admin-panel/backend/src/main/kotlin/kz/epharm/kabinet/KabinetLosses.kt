package kz.epharm.kabinet

import java.time.LocalDate
import java.util.concurrent.atomic.AtomicReference
import kz.epharm.helper.HelperAssortment
import kz.epharm.helper.HelperCore
import kz.epharm.helper.HelperReports
import kz.epharm.helper.HelperSales
import kz.epharm.helper.HelperScope
import kz.epharm.helper.HelperStock
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Transactional

/**
 * What the network does not earn on products most pharmacies sell. «Stopped»: the pharmacy sold it and had no sale in the
 * last week, the loss is what it took for it in a week before. «Missing»: never sold in four weeks, the loss is the median
 * week of a pharmacy that sells it. An estimate from above: some customers took a substitute.
 */
@Component
class KabinetLosses(private val reports: HelperReports, private val stock: HelperStock, private val sales: HelperSales) {
    private class Known(val to: LocalDate, val stockAt: String?, val core: HelperCore, val held: Map<Long, Set<Int>>)

    private val known = AtomicReference<Known?>()

    /** Whether the part shared by every view is counted for the last day of sales and the last read of the stock. */
    @Transactional(readOnly = true)
    fun ready(): Boolean {
        val to = sales.lastDay() ?: return true
        return known.get()?.let { it.to == to && it.stockAt == stock.readAt()?.toString() } ?: false
    }

    @Transactional(readOnly = true)
    fun warm() {
        read()
    }

    @Transactional(readOnly = true)
    fun of(scope: HelperScope): KabinetLossesDto? {
        val now = read() ?: return null
        return build(now.core, now.held.takeIf { now.stockAt != null }, now.stockAt, scope)
    }

    private fun read(): Known? {
        val core = reports.core() ?: return null
        val stockAt = stock.readAt()?.toString()
        return known.get()?.takeIf { it.to == core.to && it.stockAt == stockAt }
            ?: Known(core.to, stockAt, core, if (stockAt == null) emptyMap() else stock.heldProducts(core.products.keys)).also(known::set)
    }

    companion object {
        private const val WEEKS = 4
        private const val WEEKS_BEFORE = 3

        private class Hole(val profile: Long, val product: Int, val lostTiyn: Long, val empty: Boolean)

        /** What the pharmacy took for the product in a week before it stopped. */
        fun usual(sold: Pair<Long, Long>): Long = ((sold.first - sold.second) / WEEKS_BEFORE).coerceAtLeast(0)

        /** Pure, so the rule is tested without a database. [held] null: the stock has not been read. */
        fun build(core: HelperCore, held: Map<Long, Set<Int>>?, stockAt: String?, scope: HelperScope): KabinetLossesDto {
            val profiles = core.assessed.filter(scope::contains)
            val stopped = mutableListOf<Hole>()
            val missing = mutableListOf<Hole>()
            for (profile in profiles) {
                val gaps = HelperAssortment.gaps(core, profile) ?: continue
                val here = held?.get(profile).orEmpty()
                gaps.stopped.mapTo(stopped) { Hole(profile, it, usual(core.sold.getValue(profile).getValue(it)), held != null && it !in here) }
                gaps.missing.mapTo(missing) { Hole(profile, it, core.products.getValue(it).medianTiyn / WEEKS, held != null && it !in here) }
            }
            val stoppedBy = stopped.groupBy { it.profile }
            val missingBy = missing.groupBy { it.profile }
            return KabinetLossesDto(
                from = core.from.toString(), to = core.to.toString(), weekFrom = core.to.minusDays(HelperAssortment.RECENT_DAYS - 1).toString(),
                coreProducts = core.products.size, assessed = profiles.size, stockReadAt = stockAt,
                stoppedLost = sum(stopped), stoppedLostEmpty = sum(stopped.filter { it.empty }), missingLost = sum(missing),
                stopped = products(core, stopped, profiles.size), missing = products(core, missing, profiles.size),
                pharmacies = profiles.map { p ->
                    val s = stoppedBy[p].orEmpty()
                    val m = missingBy[p].orEmpty()
                    KabinetPharmacyLossDto(p, s.size, sum(s), m.size, sum(m))
                },
            )
        }

        private fun products(core: HelperCore, holes: List<Hole>, of: Int): List<KabinetLossDto> = holes.groupBy { it.product }.map { (id, list) ->
            val product = core.products.getValue(id)
            KabinetLossDto(id, product.name, product.manufacturer, list.size, of, sum(list), list.count { it.empty })
        }.sortedWith(compareByDescending<KabinetLossDto> { it.lost }.thenBy { it.name })

        private fun sum(holes: List<Hole>): Long = HelperReports.tenge(holes.sumOf { it.lostTiyn })
    }
}
