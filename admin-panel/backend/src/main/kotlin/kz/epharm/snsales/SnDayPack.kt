package kz.epharm.snsales

import java.math.BigDecimal
import java.math.RoundingMode

/** One stored row of sn_sales_day before it is written: the arrays are parallel, one element per product x supplier. */
data class SnProfileDay(
    val profileId: Long,
    val receipts: Int,
    val amountTiyn: Long,
    val returns: Int,
    val returnsTiyn: Long,
    val productIds: IntArray,
    val supplierIds: IntArray,
    val lines: IntArray,
    val qtyMilli: LongArray,
    val sumTiyn: LongArray,
)

/** Receipts and returns of one user of one profile, sales positive. */
data class SnSellerDay(
    val profileId: Long,
    val userId: Long,
    val iin: String?,
    val name: String,
    val receipts: Int,
    val amountTiyn: Long,
    val returns: Int,
    val returnsTiyn: Long,
)

/**
 * Turns what Standard-N returned for one day into the compact rows. Standard-N writes sales with a negative quantity and
 * sum and returns with a positive one, so a line's figures are negated: sales count up, returns count down. A product x
 * supplier is one element per profile whatever the document type. Lines without a batch (no product) are kept under
 * product id 0 so the day still adds up to the receipts.
 */
object SnDayPack {
    const val SALE = 3
    const val RETURN = 9
    const val NO_PRODUCT = 0

    fun profiles(
        lines: List<SnLineGroup>,
        sellers: List<SnSellerDay>,
        productId: (String) -> Int,
        supplierId: (String) -> Int,
    ): List<SnProfileDay> {
        val totals = sellers.groupBy { it.profileId }
        return lines.groupBy { it.profileId }.toSortedMap().map { (profile, groups) ->
            val merged = LinkedHashMap<Pair<Int, Int>, Acc>()
            for (g in groups) {
                val key = (g.wareUuid?.let(productId) ?: NO_PRODUCT) to supplierId(g.supplier)
                merged.getOrPut(key) { Acc() }.add(g)
            }
            val ordered = merged.entries.sortedByDescending { it.value.sum }
            val people = totals[profile].orEmpty()
            SnProfileDay(
                profileId = profile,
                receipts = people.sumOf { it.receipts },
                amountTiyn = people.sumOf { it.amountTiyn },
                returns = people.sumOf { it.returns },
                returnsTiyn = people.sumOf { it.returnsTiyn },
                productIds = ordered.map { it.key.first }.toIntArray(),
                supplierIds = ordered.map { it.key.second }.toIntArray(),
                lines = ordered.map { it.value.lines }.toIntArray(),
                qtyMilli = ordered.map { it.value.qty }.toLongArray(),
                sumTiyn = ordered.map { it.value.sum }.toLongArray(),
            )
        }
    }

    /** One row per profile and user; a user that sold and returned has both figures in one row. */
    fun sellers(groups: List<SnSellerGroup>): List<SnSellerDay> =
        groups.groupBy { it.profileId to it.userId }.toSortedMap(compareBy({ it.first }, { it.second })).map { (key, g) ->
            val sales = g.filter { it.docType == SALE }
            val returns = g.filter { it.docType == RETURN }
            SnSellerDay(
                profileId = key.first,
                userId = key.second,
                iin = g.firstNotNullOfOrNull { it.iin },
                name = g.firstOrNull { it.name.isNotEmpty() }?.name.orEmpty(),
                receipts = sales.sumOf { it.docs },
                amountTiyn = sales.sumOf { tiyn(it.sum.negate()) },
                returns = returns.sumOf { it.docs },
                returnsTiyn = returns.sumOf { tiyn(it.sum) },
            )
        }

    fun tiyn(tenge: BigDecimal): Long = tenge.movePointRight(2).setScale(0, RoundingMode.HALF_UP).toLong()

    fun milli(quantity: BigDecimal): Long = quantity.movePointRight(3).setScale(0, RoundingMode.HALF_UP).toLong()

    private class Acc {
        var lines = 0
        var qty = 0L
        var sum = 0L

        fun add(g: SnLineGroup) {
            // Sales (3) carry negative figures, returns (9) positive: negating both nets returns off the sales.
            if (g.docType == SALE) lines += g.lines
            qty += milli(g.quantity.negate())
            sum += tiyn(g.sum.negate())
        }
    }
}
