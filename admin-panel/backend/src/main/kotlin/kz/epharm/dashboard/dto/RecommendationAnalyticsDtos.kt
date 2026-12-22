package kz.epharm.dashboard.dto

import java.time.Instant

/**
 * Аналитика «Показы и продажи» (Задача 1 + 1.2) для дашборда HQ.
 * KPI конверсии показ→продажа + время до продажи + единый журнал событий из двух таблиц
 * (recommendation_events = показы, pos_sales = продажи), всё с точным временем.
 */
data class RecommendationAnalyticsDto(
    val windowDays: Long,
    val shown: Int,                    // всего показано рекомендаций за период
    val converted: Int,                // из них закрыто продажей рекомендованного товара
    val convRate: Double,              // converted / shown, %
    val convertedUnder2m: Int,         // продано в пределах 2 минут после показа (Задача 1)
    val avgSecondsToSale: Int?,        // среднее время до продажи, сек (Задача 1.2)
    val medianSecondsToSale: Int?,     // медиана времени до продажи, сек
    val attributedRevenue: Long,       // сумма expected_amount по проданным рекомендациям
    val buckets: List<TimeBucketDto>,  // распределение времени до продажи
    val log: List<LogEntryDto>,        // единый журнал: показы + продажи, свежие первыми
    val page: Int,                     // текущая страница, 0-based
    val pageSize: Int,
    val totalElements: Long,           // строки после разворачивания чеков в позиции
    val totalPages: Int,
    val from: String = "",
    val to: String = "",
    val totalEstimated: Boolean = false, // длинный период: число строк журнала приблизительное
)

/** Корзина распределения времени до продажи (например «< 30 сек», «30 сек – 2 мин»). */
data class TimeBucketDto(val label: String, val count: Int)

/**
 * Одна строка журнала — показ рекомендации ИЛИ продажа (чек). Простой лог из двух наших таблиц
 * с точным временем; на фронте рисуется одной таблицей.
 */
data class LogEntryDto(
    val id: String,
    val type: String,             // "show" (показ) | "sale" (позиция чека)
    val at: Instant,              // точное время события
    val title: String,            // что: РЕКОМЕНДОВАННЫЙ товар (показ) / товар-позиция чека (продажа)
    val triggerName: String?,     // что ВЫБРАЛ покупатель — товар-триггер (только для показа)
    val pharmacyId: String,
    val pharmacyName: String,
    val pharmacistId: String,
    val pharmacistName: String,
    val amount: Long,             // показ: expected_amount; продажа: сумма ЭТОЙ позиции (item.total)
    val converted: Boolean,       // показ: продан ли рекомендованный товар
    val secondsToSale: Int?,      // показ/позиция: через сколько секунд после показа продан
    val units: Double? = null,    // продажа: количество единиц ЭТОЙ позиции (qty); null для показа
    // id чека (pos_sales.id) — связь позиций одного чека между собой и с бэком:
    // пригодится для проверки валидности чека и агрегатной аналитики. null для показов.
    val saleId: String? = null,
    // Источник продавца: posm_internal / standardn_name_match / standardn_unmapped /
    // unresolved / legacy. null для показов старого формата.
    val pharmacistSource: String? = null,
    // Only an explicit captured refund is labelled; missing legacy evidence stays unknown.
    val receiptStatus: String? = null,
)
