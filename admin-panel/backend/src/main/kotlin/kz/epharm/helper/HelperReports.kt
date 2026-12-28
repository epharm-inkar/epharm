package kz.epharm.helper

import java.time.LocalDate
import java.util.concurrent.ConcurrentHashMap
import kz.epharm.dashboard.service.AnalyticsPeriod
import kz.epharm.shared.error.AppException
import kz.epharm.shared.error.ErrorCode
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional

/**
 * The report of one view: the sales of its pharmacies this period against the one before, what grows and what falls, what the
 * network sells and these pharmacies do not, promo products, complaints. Sales change once a day (the morning read of
 * Standard-N), so the heavy part is kept per view and last day; complaints are read fresh every time.
 */
@Service
class HelperReports(
    private val directory: HelperDirectory,
    private val sales: HelperSales,
    private val assortment: HelperAssortment,
    private val signals: HelperSignals,
    private val stock: HelperStock,
) {
    private val cache = ConcurrentHashMap<String, Cached>()
    private val cores = ConcurrentHashMap<LocalDate, HelperCore>()
    private val promos = ConcurrentHashMap<LocalDate, Set<Int>>()
    private val productCache = ConcurrentHashMap<String, HelperProductReportDto>()

    private data class Cached(val report: HelperReportDto, val places: Map<Long, HelperPlace>)

    @Transactional(readOnly = true)
    fun people(): HelperPeopleDto = directory.people(directory.places(), sales.lastDay()?.toString())

    @Transactional(readOnly = true)
    fun scope(role: HelperRole, id: String?): HelperScope = directory.scope(role, id, directory.places())

    @Transactional(readOnly = true)
    fun report(role: HelperRole, id: String?, days: Int): HelperReportDto {
        if (days !in ALLOWED_DAYS) {
            throw AppException(ErrorCode.VALIDATION_FAILED, "Период: 7 или 28 дней", HttpStatus.BAD_REQUEST)
        }
        val to = sales.lastDay()
            ?: throw AppException(ErrorCode.NOT_FOUND, "Продажи Стандарт-Н ещё не загружены", HttpStatus.NOT_FOUND)
        val places = directory.places()
        val scope = directory.scope(role, id, places)
        val stockAt = stock.readAt()
        val key = "${scope.key}|$days|$to|$stockAt"
        val cached = cache[key] ?: build(scope, days, to, places, stockAt?.toString()).also {
            if (cache.size > MAX_CACHED) cache.keys.filter { k -> !k.endsWith("|$to") }.forEach { k -> cache.remove(k) }
            cache[key] = it
        }
        return withSignals(cached, scope)
    }

    private fun withSignals(cached: Cached, scope: HelperScope): HelperReportDto {
        val list = signals.list(scope)
        val open = list.filter { it.status != "resolved" && it.profileId != null }.groupingBy { it.profileId ?: 0L }.eachCount()
        return cached.report.copy(
            signals = list,
            pharmacies = cached.report.pharmacies.map { it.copy(openSignals = open[it.profileId] ?: 0) },
        )
    }

    private fun build(scope: HelperScope, days: Int, to: LocalDate, all: List<HelperPlace>, stockAt: String?): Cached {
        val now = AnalyticsPeriod(to.minusDays(days - 1L), to)
        val before = AnalyticsPeriod(now.from.minusDays(days.toLong()), now.from.minusDays(1))
        val places = all.filter { scope.contains(it.profileId) }.associateBy { it.profileId }
        val profiles = scope.profiles
        val rows = sales.days(before.from, now.to, profiles)
        val promo = promos.getOrPut(to) { sales.promoProducts() }
        val promoByPharmacy = sales.promoByPharmacy(now, before, profiles, promo)
        val products = sales.products(now, before, profiles)
        val core = core(to)

        val byPharmacy = rows.groupBy { it.profileId }
        val pharmacies = (places.keys + byPharmacy.keys).distinct().mapNotNull { profile ->
            val place = places[profile] ?: return@mapNotNull null
            val list = byPharmacy[profile].orEmpty()
            val (nowRows, beforeRows) = list.partition { !it.day.isBefore(now.from) }
            val promoPair = promoByPharmacy[profile] ?: (0L to 0L)
            val gaps = HelperAssortment.gaps(core, profile)
            HelperPharmacyDto(
                profileId = profile,
                number = place.number,
                name = place.name,
                city = place.city,
                address = place.address,
                division = place.division,
                director = place.director,
                manager = place.manager,
                category = place.category,
                figures = HelperFiguresDto(
                    amount = tenge(nowRows.sumOf { it.amountTiyn }),
                    receipts = nowRows.sumOf { it.receipts },
                    promoAmount = tenge(promoPair.first),
                    amountBefore = tenge(beforeRows.sumOf { it.amountTiyn }),
                    receiptsBefore = beforeRows.sumOf { it.receipts },
                    promoAmountBefore = tenge(promoPair.second),
                ),
                missing = gaps?.missing?.size ?: 0,
                stopped = gaps?.stopped?.size ?: 0,
                openSignals = 0,
            )
        }.sortedByDescending { it.figures.amount }

        val byDay = rows.groupBy { it.day }
        val daily = now.dates().map { day ->
            HelperDayDto(
                day = day.toString(),
                amount = tenge(byDay[day].orEmpty().sumOf { it.amountTiyn }),
                receipts = byDay[day].orEmpty().sumOf { it.receipts },
                amountBefore = tenge(byDay[day.minusDays(days.toLong())].orEmpty().sumOf { it.amountTiyn }),
            )
        }
        val totals = pharmacies.fold(HelperFiguresDto()) { acc, p ->
            HelperFiguresDto(
                amount = acc.amount + p.figures.amount,
                receipts = acc.receipts + p.figures.receipts,
                promoAmount = acc.promoAmount + p.figures.promoAmount,
                amountBefore = acc.amountBefore + p.figures.amountBefore,
                receiptsBefore = acc.receiptsBefore + p.figures.receiptsBefore,
                promoAmountBefore = acc.promoAmountBefore + p.figures.promoAmountBefore,
            )
        }
        val productDtos = products.map { it.toDto(it.productId in promo) }
        val risers = productDtos.filter { it.amount > it.amountBefore }.sortedByDescending { it.amount - it.amountBefore }.take(MOVERS)
        val fallers = productDtos.filter { it.amount < it.amountBefore }.sortedBy { it.amount - it.amountBefore }.take(MOVERS)
        val promoList = productDtos.filter { it.promo }.sortedByDescending { it.amount }.take(PROMO_PRODUCTS)
        val held = if (stockAt == null) emptyMap() else {
            stock.pharmaciesWithStock((risers + fallers + promoList).map { it.productId }.toSet(), places.keys)
        }
        fun HelperProductDto.withStock() = if (stockAt == null) this else copy(stockPharmacies = held[productId] ?: 0)
        val report = HelperReportDto(
            scope = scope.dto,
            days = days,
            from = now.from.toString(),
            to = now.to.toString(),
            previousFrom = before.from.toString(),
            previousTo = before.to.toString(),
            complete = sales.heldDays(before.from, now.to) == days * 2,
            totals = totals,
            daily = daily,
            pharmacies = pharmacies,
            risers = risers.map { it.withStock() },
            fallers = fallers.map { it.withStock() },
            promoProducts = promoList.map { it.withStock() },
            gaps = gaps(core, places.keys),
            signals = emptyList(),
            stockReadAt = stockAt,
        )
        return Cached(report, places)
    }

    /** One product across the pharmacies of the view: stock now, last sale, sales of both periods. */
    @Transactional(readOnly = true)
    fun product(role: HelperRole, id: String?, days: Int, productId: Int): HelperProductReportDto {
        if (days !in ALLOWED_DAYS) {
            throw AppException(ErrorCode.VALIDATION_FAILED, "Период: 7 или 28 дней", HttpStatus.BAD_REQUEST)
        }
        val to = sales.lastDay()
            ?: throw AppException(ErrorCode.NOT_FOUND, "Продажи Стандарт-Н ещё не загружены", HttpStatus.NOT_FOUND)
        val (name, manufacturer) = stock.product(productId)
            ?: throw AppException(ErrorCode.NOT_FOUND, "Нет такого товара", HttpStatus.NOT_FOUND)
        val places = directory.places()
        val scope = directory.scope(role, id, places)
        val stockAt = stock.readAt()
        val key = "${scope.key}|$days|$to|$stockAt|$productId"
        productCache[key]?.let { return it }
        val now = AnalyticsPeriod(to.minusDays(days - 1L), to)
        val before = AnalyticsPeriod(now.from.minusDays(days.toLong()), now.from.minusDays(1))
        val mine = places.filter { scope.contains(it.profileId) }
        val ids = mine.map { it.profileId }.toSet()
        val held = if (stockAt == null) emptyMap() else stock.stockOf(productId, ids)
        val sold = stock.salesOf(productId, before.from, now.from, now.to, ids)
        val rows = mine.map { place ->
            val sale = sold[place.profileId]
            HelperProductPharmacyDto(
                profileId = place.profileId,
                number = place.number,
                name = place.name,
                city = place.city,
                address = place.address,
                division = place.division,
                manager = place.manager,
                stock = (held[place.profileId] ?: 0L) / 1000.0,
                lastSale = sale?.lastSale?.toString(),
                amount = tenge(sale?.nowTiyn ?: 0),
                amountBefore = tenge(sale?.beforeTiyn ?: 0),
                quantity = Math.round((sale?.nowQtyMilli ?: 0) / 1000.0),
            )
        }.sortedWith(compareByDescending<HelperProductPharmacyDto> { it.amountBefore - it.amount }.thenBy { it.profileId })
        val promo = promos.getOrPut(to) { sales.promoProducts() }
        val report = HelperProductReportDto(
            scope = scope.dto,
            productId = productId,
            name = name,
            manufacturer = manufacturer,
            promo = productId in promo,
            days = days,
            from = now.from.toString(),
            to = now.to.toString(),
            previousFrom = before.from.toString(),
            previousTo = before.to.toString(),
            amount = rows.sumOf { it.amount },
            amountBefore = rows.sumOf { it.amountBefore },
            quantity = rows.sumOf { it.quantity },
            stockReadAt = stockAt?.toString(),
            pharmacies = rows,
        )
        if (productCache.size > MAX_CACHED) productCache.clear()
        productCache[key] = report
        return report
    }

    /** What most pharmacies sell, by the last closed day; null before the first read of the sales. */
    @Transactional(readOnly = true)
    fun core(): HelperCore? = sales.lastDay()?.let(::core)

    private fun core(to: LocalDate): HelperCore {
        cores[to]?.let { return it }
        val built = assortment.core(to)
        cores.keys.filter { it != to }.forEach { day -> cores.remove(day) }
        cores[to] = built
        return built
    }

    private fun gaps(core: HelperCore, profiles: Set<Long>): HelperGapsDto {
        val judged = profiles.filter { it in core.assessed }
        val perPharmacy = judged.associateWith { HelperAssortment.gaps(core, it) ?: HelperPharmacyGaps(emptyList(), emptyList()) }
        fun aggregate(pick: (HelperPharmacyGaps) -> List<Int>): List<HelperGapDto> =
            perPharmacy.flatMap { (profile, g) -> pick(g).map { it to profile } }
                .groupBy({ it.first }, { it.second })
                .mapNotNull { (product, where) ->
                    val p = core.products[product] ?: return@mapNotNull null
                    HelperGapDto(
                        productId = product,
                        name = p.name,
                        manufacturer = p.manufacturer,
                        pharmacies = where.size,
                        of = judged.size,
                        weeklyPerPharmacy = tenge(p.medianTiyn / (HelperAssortment.WINDOW_DAYS / HelperAssortment.RECENT_DAYS)),
                        where = where.sorted().take(WHERE_SHOWN).map { it.toString() },
                    )
                }
                .sortedByDescending { it.pharmacies * it.weeklyPerPharmacy }
                .take(GAPS)
        return HelperGapsDto(
            from = core.from.toString(),
            to = core.to.toString(),
            coreShare = HelperAssortment.CORE_SHARE,
            coreProducts = core.products.size,
            missing = aggregate { it.missing },
            stopped = aggregate { it.stopped },
        )
    }

    private fun HelperProductRow.toDto(promo: Boolean) = HelperProductDto(
        productId = productId,
        name = name,
        manufacturer = manufacturer,
        amount = tenge(nowTiyn),
        amountBefore = tenge(beforeTiyn),
        quantity = Math.round(nowQtyMilli / 1000.0),
        promo = promo,
    )

    companion object {
        val ALLOWED_DAYS = setOf(7, 28)
        const val MOVERS = 8
        const val PROMO_PRODUCTS = 15
        const val GAPS = 12
        const val WHERE_SHOWN = 12
        const val MAX_CACHED = 300

        fun tenge(tiyn: Long): Long = Math.round(tiyn / 100.0)
    }
}
