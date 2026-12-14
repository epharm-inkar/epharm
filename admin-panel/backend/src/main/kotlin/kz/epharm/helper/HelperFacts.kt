package kz.epharm.helper

import java.text.DecimalFormat
import java.text.DecimalFormatSymbols
import java.util.Locale
import kotlin.math.abs
import kotlin.math.roundToInt

/**
 * What the assistant knows about one view, cut down to the facts that matter, and the findings the rules draw from them.
 * Pure functions: the AI gets exactly these facts, and the rules are the answer when the AI is not connected or fails.
 */
object HelperFacts {

    fun pct(now: Long, before: Long): Double? =
        if (before <= 0) null else ((now - before) * 1000.0 / before).roundToInt() / 10.0

    fun money(tenge: Long): String {
        val abs = abs(tenge)
        val sign = if (tenge < 0) "−" else ""
        return when {
            abs >= 1_000_000_000 -> "$sign${one(abs / 1_000_000_000.0)} млрд ₸"
            abs >= 1_000_000 -> "$sign${one(abs / 1_000_000.0)} млн ₸"
            else -> "$sign${group(abs)} ₸"
        }
    }

    fun signed(p: Double?): String = when {
        p == null -> "нет сравнения"
        p > 0 -> "+${one(p)}%"
        p < 0 -> "−${one(-p)}%"
        else -> "0%"
    }

    private fun one(v: Double): String = DecimalFormat("0.#", DecimalFormatSymbols(Locale.forLanguageTag("ru"))).format(v)

    private fun group(v: Long): String =
        DecimalFormat("#,##0", DecimalFormatSymbols(Locale.forLanguageTag("ru")).apply { groupingSeparator = ' ' }).format(v)

    private fun label(p: HelperPharmacyDto): String =
        listOf("№ ${p.number}", p.city, p.address.ifBlank { p.name }).filter { it.isNotBlank() }.joinToString(", ")

    /** The facts as compact JSON-ready maps, for the AI prompt; nothing else about the network reaches the AI. */
    fun facts(r: HelperReportDto): Map<String, Any?> {
        val t = r.totals
        val pharmacies = r.pharmacies.filter { it.figures.amount > 0 || it.figures.amountBefore > 0 }
        val drops = pharmacies.filter { it.figures.amountBefore > 0 }
            .sortedBy { it.figures.amount - it.figures.amountBefore }.take(5)
        val growth = pharmacies.filter { it.figures.amountBefore > 0 }
            .sortedByDescending { it.figures.amount - it.figures.amountBefore }.take(3)
        val promoShare = { now: Long, total: Long -> if (total <= 0) null else (now * 1000.0 / total).roundToInt() / 10.0 }
        val lowPromo = pharmacies.filter { it.figures.amount > 0 }
            .sortedBy { it.figures.promoAmount.toDouble() / it.figures.amount }.take(3)
        return mapOf<String, Any?>(
            "view" to "${r.scope.title} (${r.scope.subtitle}), аптек: ${r.scope.pharmacies}",
            "period" to "${r.from}..${r.to} (${r.days} дн.) против ${r.previousFrom}..${r.previousTo}",
            "comparison_complete" to r.complete,
            "sales" to mapOf<String, Any?>(
                "amount" to money(t.amount), "growth" to signed(pct(t.amount, t.amountBefore)),
                "receipts" to t.receipts, "receipts_growth" to signed(pct(t.receipts, t.receiptsBefore)),
                "avg_check" to money(if (t.receipts > 0) t.amount / t.receipts else 0L),
                "avg_check_before" to money(if (t.receiptsBefore > 0) t.amountBefore / t.receiptsBefore else 0L),
            ),
            "promo" to mapOf<String, Any?>(
                "amount" to money(t.promoAmount), "growth" to signed(pct(t.promoAmount, t.promoAmountBefore)),
                "share_of_sales_pct" to promoShare(t.promoAmount, t.amount),
                "share_before_pct" to promoShare(t.promoAmountBefore, t.amountBefore),
                "top_products" to r.promoProducts.take(5).map { mapOf<String, Any?>("name" to it.name, "amount" to money(it.amount), "growth" to signed(pct(it.amount, it.amountBefore))) },
                "lowest_share_pharmacies" to if (pharmacies.size > 1) lowPromo.map {
                    mapOf<String, Any?>("pharmacy" to label(it), "manager" to it.manager, "share_pct" to promoShare(it.figures.promoAmount, it.figures.amount))
                } else emptyList<Map<String, Any?>>(),
            ),
            "pharmacies_falling_most" to if (pharmacies.size > 1) drops.map {
                mapOf<String, Any?>(
                    "pharmacy" to label(it), "manager" to it.manager, "amount" to money(it.figures.amount),
                    "change" to money(it.figures.amount - it.figures.amountBefore), "growth" to signed(pct(it.figures.amount, it.figures.amountBefore)),
                    "receipts_growth" to signed(pct(it.figures.receipts, it.figures.receiptsBefore)),
                )
            } else emptyList<Map<String, Any?>>(),
            "pharmacies_growing_most" to if (pharmacies.size > 1) growth.map {
                mapOf<String, Any?>("pharmacy" to label(it), "change" to money(it.figures.amount - it.figures.amountBefore), "growth" to signed(pct(it.figures.amount, it.figures.amountBefore)))
            } else emptyList<Map<String, Any?>>(),
            "products_growing" to r.risers.take(5).map { mapOf<String, Any?>("name" to it.name, "maker" to it.manufacturer, "change" to money(it.amount - it.amountBefore), "now" to money(it.amount)) },
            "products_falling" to r.fallers.take(5).map { mapOf<String, Any?>("name" to it.name, "maker" to it.manufacturer, "change" to money(it.amount - it.amountBefore), "now" to money(it.amount)) },
            "assortment_gaps" to r.gaps.missing.take(5).map {
                mapOf<String, Any?>("name" to it.name, "missing_in" to "${it.pharmacies} из ${it.of} аптек", "one_pharmacy_sells_weekly" to money(it.weeklyPerPharmacy))
            },
            "stopped_selling_last_week" to r.gaps.stopped.take(5).map {
                mapOf<String, Any?>("name" to it.name, "pharmacies" to "${it.pharmacies} из ${it.of}", "one_pharmacy_sold_weekly" to money(it.weeklyPerPharmacy))
            },
            "complaints_open" to r.signals.filter { it.status != "resolved" }.take(6).map {
                mapOf<String, Any?>("place" to it.place, "topic" to it.topic, "since" to it.receivedAt.take(10), "status" to it.status)
            },
        )
    }

    /** Findings by fixed rules, most material first, at most five. */
    fun rules(r: HelperReportDto): List<HelperFindingDto> {
        val out = mutableListOf<Pair<Double, HelperFindingDto>>()
        val t = r.totals
        val total = t.amount.coerceAtLeast(1)
        val growth = pct(t.amount, t.amountBefore)
        if (growth != null) {
            val check = if (t.receipts > 0) t.amount / t.receipts else 0L
            val checkBefore = if (t.receiptsBefore > 0) t.amountBefore / t.receiptsBefore else 0L
            val why = when {
                abs(pct(t.receipts, t.receiptsBefore) ?: 0.0) >= abs(pct(check, checkBefore) ?: 0.0) ->
                    "за счёт числа чеков (${signed(pct(t.receipts, t.receiptsBefore))})"
                else -> "за счёт среднего чека (${money(checkBefore)} → ${money(check)})"
            }
            out += 0.5 to HelperFindingDto(
                "trend",
                "Продажи ${signed(growth)} к прошлым ${r.days} дням",
                "${money(t.amount)} против ${money(t.amountBefore)}, $why.",
                if (growth < 0) "Посмотреть аптеки с самой большой просадкой ниже" else "Держать запас ходовых товаров",
                "pharmacies",
            )
        }
        r.pharmacies.filter { it.figures.amountBefore > 0 && r.pharmacies.size > 1 }
            .minByOrNull { it.figures.amount - it.figures.amountBefore }
            ?.takeIf { (pct(it.figures.amount, it.figures.amountBefore) ?: 0.0) <= -10.0 }
            ?.let { p ->
                val loss = p.figures.amountBefore - p.figures.amount
                out += loss.toDouble() / total * 10 to HelperFindingDto(
                    "drop",
                    "Аптека № ${p.number}: ${signed(pct(p.figures.amount, p.figures.amountBefore))}",
                    "${label(p)}: ${money(p.figures.amount)} против ${money(p.figures.amountBefore)}, чеков ${signed(pct(p.figures.receipts, p.figures.receiptsBefore))}.",
                    if (p.manager.isNotBlank()) "Созвониться с ${p.manager}: остатки, смены, не закрывалась ли аптека" else "Проверить остатки, смены и не закрывалась ли аптека",
                    "pharmacies",
                )
            }
        r.fallers.firstOrNull()?.let { f ->
            out += (f.amountBefore - f.amount).toDouble() / total * 8 to HelperFindingDto(
                "drop",
                "Просел ${f.name}",
                "${money(f.amount)} против ${money(f.amountBefore)} (${signed(pct(f.amount, f.amountBefore))}).",
                "Проверить, есть ли он на остатках и на витрине",
                "products",
            )
        }
        r.risers.firstOrNull()?.let { g ->
            out += (g.amount - g.amountBefore).toDouble() / total * 5 to HelperFindingDto(
                "growth",
                "Растёт ${g.name}",
                "${money(g.amount)} против ${money(g.amountBefore)}${pct(g.amount, g.amountBefore)?.let { " (${signed(it)})" } ?: ""}.",
                "Заказать с запасом, чтобы не кончился",
                "products",
            )
        }
        r.gaps.missing.firstOrNull()?.let { g ->
            val lost = g.pharmacies * g.weeklyPerPharmacy * r.days / 7
            out += lost.toDouble() / total * 6 to HelperFindingDto(
                "gap",
                "${g.name}: нет продаж в ${g.pharmacies} из ${g.of} аптек",
                "Его покупают в ${(r.gaps.coreShare * 100).roundToInt()}%+ аптек сети, одна аптека берёт за него около ${money(g.weeklyPerPharmacy)} в неделю.",
                "Завести в эти аптеки: № ${g.where.take(5).joinToString(", ")}",
                "gaps",
            )
        }
        r.gaps.stopped.firstOrNull()?.let { g ->
            out += (g.pharmacies * g.weeklyPerPharmacy).toDouble() / total * 6 to HelperFindingDto(
                "gap",
                "${g.name} перестал продаваться в ${g.pharmacies} аптеках",
                "Раньше продавался, за последнюю неделю ни одной продажи: похоже, кончился.",
                "Проверить остатки: № ${g.where.take(5).joinToString(", ")}",
                "gaps",
            )
        }
        val promoGrowth = pct(t.promoAmount, t.promoAmountBefore)
        if (t.promoAmount > 0) {
            val share = (t.promoAmount * 1000.0 / total).roundToInt() / 10.0
            out += 0.4 to HelperFindingDto(
                "promo",
                "Промо-товары ${signed(promoGrowth)}",
                "${money(t.promoAmount)}, ${one(share)}% всех продаж.",
                "Подтянуть аптеки с самой низкой долей промо (вкладка «Промо»)",
                "promo",
            )
        }
        val open = r.signals.filter { it.status != "resolved" }
        if (open.isNotEmpty()) {
            out += 0.45 to HelperFindingDto(
                "signal",
                "${open.size} ${plural(open.size, "жалоба", "жалобы", "жалоб")} без решения",
                open.take(2).joinToString("; ") { "${it.topic.lowercase()}: ${it.place}" } + ".",
                "Разобрать и отметить, что сделали",
                "signals",
            )
        }
        return out.sortedByDescending { it.first }.take(5).map { it.second }
    }

    fun headline(r: HelperReportDto): String {
        val g = pct(r.totals.amount, r.totals.amountBefore)
        return "${r.scope.title}: ${money(r.totals.amount)} за ${r.days} дн., ${signed(g)}"
    }

    fun plural(n: Int, one: String, few: String, many: String): String {
        val m10 = n % 10
        val m100 = n % 100
        return when {
            m10 == 1 && m100 != 11 -> one
            m10 in 2..4 && m100 !in 12..14 -> few
            else -> many
        }
    }
}
