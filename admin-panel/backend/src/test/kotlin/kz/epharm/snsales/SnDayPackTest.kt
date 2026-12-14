package kz.epharm.snsales

import java.math.BigDecimal
import java.time.LocalDate
import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

class SnDayPackTest {

    private fun line(profile: Long, ware: String?, supplier: String, type: Int, lines: Int, qty: String, sum: String) =
        SnLineGroup(profile, ware, supplier, type, lines, BigDecimal(qty), BigDecimal(sum))

    @Test
    fun `sales count up, returns net off, one element per product and supplier, biggest first`() {
        val groups = listOf(
            line(7, "W1", "INKAR", SnDayPack.SALE, 3, "-3", "-3000.50"),
            line(7, "W1", "INKAR", SnDayPack.RETURN, 1, "1", "1000.25"),
            line(7, "W2", "АТАМИРАС", SnDayPack.SALE, 1, "-0.5", "-5000"),
            line(7, null, "", SnDayPack.SALE, 1, "-1", "-10"),
            line(8, "W1", "АТАМИРАС", SnDayPack.SALE, 1, "-1", "-100"),
        )
        val sellers = SnDayPack.sellers(
            listOf(
                SnSellerGroup(7, 11, "880000000101", "Анна", SnDayPack.SALE, 4, BigDecimal("-8010.50")),
                SnSellerGroup(7, 11, null, "", SnDayPack.RETURN, 1, BigDecimal("1000.25")),
                SnSellerGroup(8, 0, null, "", SnDayPack.SALE, 1, BigDecimal("-100")),
            ),
        )
        val products = mapOf("W1" to 1, "W2" to 2)
        val suppliers = mapOf("INKAR" to 10, "АТАМИРАС" to 20, "" to 30)
        val rows = SnDayPack.profiles(groups, sellers, { products.getValue(it) }, { suppliers.getValue(it) })

        assertEquals(listOf(7L, 8L), rows.map { it.profileId })
        val p7 = rows[0]
        assertArrayEquals(intArrayOf(2, 1, SnDayPack.NO_PRODUCT), p7.productIds)
        assertArrayEquals(intArrayOf(20, 10, 30), p7.supplierIds)
        assertArrayEquals(longArrayOf(500_000, 200_025, 1_000), p7.sumTiyn)
        assertArrayEquals(longArrayOf(500, 2_000, 1_000), p7.qtyMilli)
        assertArrayEquals(intArrayOf(1, 3, 1), p7.lines)
        assertEquals(4, p7.receipts)
        assertEquals(801_050, p7.amountTiyn)
        assertEquals(1, p7.returns)
        assertEquals(100_025, p7.returnsTiyn)
        assertEquals(1, rows[1].receipts)
    }

    @Test
    fun `a seller row keeps the IIN and the name found on any of its documents`() {
        val s = SnDayPack.sellers(
            listOf(
                SnSellerGroup(7, 11, null, "", SnDayPack.RETURN, 1, BigDecimal("50")),
                SnSellerGroup(7, 11, "880000000101", "Анна", SnDayPack.SALE, 2, BigDecimal("-150")),
            ),
        ).single()
        assertEquals("880000000101", s.iin)
        assertEquals("Анна", s.name)
        assertEquals(15_000, s.amountTiyn)
        assertEquals(5_000, s.returnsTiyn)
    }

    @Test
    fun `the plan reads unfinished days first, then yesterday, then the history newest first`() {
        val today = LocalDate.of(2026, 12, 14)
        val first = today.minusDays(5)
        val y = today.minusDays(1)
        assertEquals(y, SnSalesPlan.next(today, first, emptyMap()))
        // Yesterday held and not final: it is read again only once it is the day before yesterday.
        assertEquals(y.minusDays(1), SnSalesPlan.next(today, first, mapOf(y to false)))
        assertEquals(y.minusDays(1), SnSalesPlan.next(today, first, mapOf(y to false, y.minusDays(1) to false)))
        val all = (1L..5L).associate { today.minusDays(it) to true }
        assertNull(SnSalesPlan.next(today, first, all))
        assertEquals(first, SnSalesPlan.next(today, first, all - first))
        // A day older than the window is never asked for.
        assertNull(SnSalesPlan.next(today, first, all + (first.minusDays(1) to false)))
    }

    @Test
    fun `share of ePharm is one decimal and null on an empty whole`() {
        assertEquals(63.0, SnShare.pct(2_412_965_650L, 3_827_530_135L))
        assertNull(SnShare.pct(1, 0))
        assertNull(SnShare.pct(1, null))
    }

    @Test
    fun `an unknown cut is refused, known ones keep their order`() {
        assertEquals(listOf(SnDim.supplier, SnDim.city), SnDim.parse("supplier, city,supplier", listOf(SnDim.day)))
        assertEquals(listOf(SnDim.day), SnDim.parse(" ", listOf(SnDim.day)))
        org.junit.jupiter.api.assertThrows<kz.epharm.shared.error.AppException> { SnDim.parse("drop table", emptyList()) }
    }
}
