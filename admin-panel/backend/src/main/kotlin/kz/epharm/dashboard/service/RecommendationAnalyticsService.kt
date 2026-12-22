package kz.epharm.dashboard.service

import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import kotlin.math.roundToInt
import kotlin.math.roundToLong
import kz.epharm.catalog.repository.ProductRepository
import kz.epharm.dashboard.dto.LogEntryDto
import kz.epharm.dashboard.dto.RecommendationAnalyticsDto
import kz.epharm.dashboard.dto.TimeBucketDto
import kz.epharm.pharmacies.repository.PharmacyRepository
import kz.epharm.pharmacists.repository.PharmacistRepository
import kz.epharm.posm.repository.RecommendationEventRepository
import org.springframework.beans.factory.annotation.Value
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional

/**
 * Аналитика «Показы и продажи» (Задача 1 + 1.2): KPI конверсии показ→продажа и времени до продажи
 * + единый журнал событий из ДВУХ таблиц (recommendation_events = показы, pos_sales = продажи),
 * всё с точным временем. РЕАЛЬНЫЕ данные за окно `app.analytics.window-days`. Имена
 * аптек/фармацевтов резолвятся точечно только для отображаемой страницы.
 */
@Service
class RecommendationAnalyticsService(
    private val eventRepository: RecommendationEventRepository,
    private val pharmacyRepository: PharmacyRepository,
    private val pharmacistRepository: PharmacistRepository,
    private val productRepository: ProductRepository,
    @Value("\${app.analytics.window-days:90}") private val windowDays: Long,
    private val clock: Clock = Clock.systemUTC(),
) {

    /** Промежуточная запись журнала до резолва имён. */
    private data class Raw(
        val id: String,
        val type: String,
        val at: Instant,
        val title: String,
        val triggerSku: String?,
        val triggerName: String?,
        val pharmacyId: String,
        val pharmacistId: String,
        val pharmacistName: String?, // снимок имени продавца из Standard-N; только для продаж
        val reportedPharmacistId: String?,
        val reportedPharmacistName: String?,
        val pharmacistSource: String?,
        val amount: Long,
        val converted: Boolean,
        val secondsToSale: Int?,
        val units: Double?,        // продажа: количество единиц ЭТОЙ позиции (qty); null для показа
        val saleId: String?,       // id чека (pos_sales.id); null для показов
        val receiptStatus: String?,
    )

    /** Совместимость внутренних вызовов/старых тестов: `limit` означает первую страницу. */
    fun analytics(limit: Int): RecommendationAnalyticsDto = analytics(page = 0, size = limit)

    fun analytics(page: Int, size: Int): RecommendationAnalyticsDto = analytics(page, size, null, null)

    /** The same period as the rest of the Analytics page (01.12.2026): Almaty days, both ends included. */
    @Transactional(readOnly = true)
    fun analytics(page: Int, size: Int, from: LocalDate?, to: LocalDate?): RecommendationAnalyticsDto {
        val requestedPage = page.coerceAtLeast(0)
        val safeSize = size.coerceIn(1, MAX_PAGE_SIZE)
        val period = AnalyticsPeriod.of(from, to, windowDays, clock)
        val since = period.since
        val until = period.until
        // ── KPI из показов (атрибуция показ→продажа) ─────────────────────────────
        val totals = eventRepository.showTotalsBetween(since, until)
        val shown = totals.shown.toInt()
        val converted = totals.converted.toInt()
        // Missing/invalid legacy timing is not a zero-second sale. Preserve the sale count,
        // but only measured nonnegative intervals participate in time statistics.
        val secs = eventRepository.secondsToSaleBetween(since, until).sorted()
        val convRate = if (shown > 0) round1(converted * 100.0 / shown) else 0.0
        val under2m = secs.count { it <= TWO_MIN }
        val avg = if (secs.isNotEmpty()) secs.average().roundToInt() else null
        val median = when {
            secs.isEmpty() -> null
            secs.size % 2 == 1 -> secs[secs.size / 2]
            else -> ((secs[secs.size / 2 - 1].toLong() + secs[secs.size / 2]) / 2.0).roundToInt()
        }
        val revenue = totals.revenue

        // ── Единый журнал: PostgreSQL возвращает только запрошенную страницу ────
        // Counting the lines of a long period reads every receipt (over 50 s for a month on 22.12.2026), so past
        // EXACT_RECEIPTS the total is an estimate: receipts of the daily sums × lines of the latest receipts.
        val receipts = eventRepository.computedReceipts(period.from.toString(), period.to.toString())
        val totalEstimated = receipts != null && receipts > EXACT_RECEIPTS
        val totalElements = if (totalEstimated) {
            shown + (receipts!! * eventRepository.averageLinesOfLatestReceipts(since, until)).roundToLong()
        } else {
            eventRepository.countJournalRowsBetween(since, until)
        }
        val totalPages = if (totalElements == 0L) 0 else
            ((totalElements - 1L) / safeSize + 1L).coerceAtMost(Int.MAX_VALUE.toLong()).toInt()
        val safePage = if (totalPages == 0) 0 else requestedPage.coerceAtMost(totalPages - 1)
        val rows = eventRepository.findJournalRowsBetween(
            since = since,
            until = until,
            pageSize = safeSize,
            rowOffset = safePage.toLong() * safeSize,
        ).map { row ->
            Raw(
                id = row.id,
                type = row.eventType,
                at = row.eventAt,
                title = row.title,
                triggerSku = row.triggerSku,
                triggerName = row.triggerName,
                pharmacyId = row.pharmacyId,
                pharmacistId = row.pharmacistId,
                pharmacistName = row.pharmacistName,
                reportedPharmacistId = row.reportedPharmacistId,
                reportedPharmacistName = row.reportedPharmacistName,
                pharmacistSource = row.pharmacistSource,
                amount = row.amount,
                converted = row.converted,
                secondsToSale = row.secondsToSale,
                units = row.units,
                saleId = row.saleId,
                receiptStatus = row.receiptStatus,
            )
        }

        val pharmacyNames = namesByIds(rows.map { it.pharmacyId }) { ids ->
            pharmacyRepository.findAllById(ids).associate { it.id to it.name }
        }
        val pharmacistNames = namesByIds(rows.map { it.pharmacistId }) { ids ->
            pharmacistRepository.findAllById(ids).associate { it.id to it.name }
        }
        // triggerSku — productId товара-триггера («что выбрал покупатель»); резолвим в имя.
        val triggerNames = namesByIds(rows.mapNotNull { it.triggerSku }) { ids ->
            productRepository.findAllById(ids).associate { it.id to it.name }
        }

        val log = rows.map { r ->
            LogEntryDto(
                id = r.id,
                type = r.type,
                at = r.at,
                title = r.title,
                triggerName = r.triggerName?.takeIf(String::isNotBlank)
                    ?: r.triggerSku?.let { triggerNames[it] },
                pharmacyId = r.pharmacyId,
                pharmacyName = pharmacyNames[r.pharmacyId] ?: r.pharmacyId.ifBlank { "—" },
                pharmacistId = r.pharmacistId.ifBlank { r.reportedPharmacistId.orEmpty() },
                // Внутренний справочник приоритетен. Если Standard-N USER_ID ещё не сопоставлен,
                // показываем сохранённое кассой имя; сырой id остаётся последним fallback.
                pharmacistName = pharmacistNames[r.pharmacistId]
                    ?: r.pharmacistName?.takeIf { it.isNotBlank() }
                    ?: r.reportedPharmacistName?.takeIf { it.isNotBlank() }
                    ?: r.reportedPharmacistId?.takeIf { it.isNotBlank() }
                    ?: r.pharmacistId.ifBlank { "—" },
                amount = r.amount,
                converted = r.converted,
                secondsToSale = r.secondsToSale,
                units = r.units,
                saleId = r.saleId,
                pharmacistSource = r.pharmacistSource,
                receiptStatus = r.receiptStatus,
            )
        }

        return RecommendationAnalyticsDto(
            windowDays = windowDays,
            shown = shown,
            converted = converted,
            convRate = convRate,
            convertedUnder2m = under2m,
            avgSecondsToSale = avg,
            medianSecondsToSale = median,
            attributedRevenue = revenue,
            buckets = buildBuckets(secs),
            log = log,
            page = safePage,
            pageSize = safeSize,
            totalElements = totalElements,
            totalEstimated = totalEstimated,
            totalPages = totalPages,
            from = period.from.toString(),
            to = period.to.toString(),
        )
    }

    /** Точечный резолв id→имя; пустой вход → пустая мапа (не дёргаем БД зря). */
    private fun namesByIds(ids: List<String>, load: (Set<String>) -> Map<String, String>): Map<String, String> {
        val unique = ids.filter { it.isNotBlank() }.toSet()
        return if (unique.isEmpty()) emptyMap() else load(unique)
    }

    /** Распределение времени до продажи по фиксированным корзинам (по секундам). */
    private fun buildBuckets(secsSorted: List<Int>): List<TimeBucketDto> = listOf(
        TimeBucketDto("< 30 сек", secsSorted.count { it < 30 }),
        TimeBucketDto("30 сек – 2 мин", secsSorted.count { it in 30..TWO_MIN }),
        TimeBucketDto("2 – 10 мин", secsSorted.count { it in (TWO_MIN + 1)..TEN_MIN }),
        TimeBucketDto("> 10 мин", secsSorted.count { it > TEN_MIN }),
    )

    private fun round1(v: Double): Double = Math.round(v * 10.0) / 10.0

    private companion object {
        private const val TWO_MIN = 120
        private const val TEN_MIN = 600
        private const val MAX_PAGE_SIZE = 100
        private const val EXACT_RECEIPTS = 20_000L
    }
}
