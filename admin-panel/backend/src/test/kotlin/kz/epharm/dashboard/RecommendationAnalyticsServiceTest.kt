package kz.epharm.dashboard

import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import kz.epharm.catalog.repository.ProductRepository
import kz.epharm.dashboard.service.RecommendationAnalyticsService
import kz.epharm.pharmacies.repository.PharmacyRepository
import kz.epharm.pharmacists.repository.PharmacistRepository
import kz.epharm.posm.repository.RecommendationEventRepository
import kz.epharm.posm.repository.RecommendationLogRow
import kz.epharm.posm.repository.ShowTotalsRow
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import java.time.Instant

class RecommendationAnalyticsServiceTest {
    private val events = mockk<RecommendationEventRepository>()
    private val pharmacies = mockk<PharmacyRepository>()
    private val pharmacists = mockk<PharmacistRepository>()
    private val service = RecommendationAnalyticsService(
        events, pharmacies, pharmacists, mockk<ProductRepository>(), 90,
    )

    @Test
    fun `sales remain visible for unresolved or missing pharmacist profiles on later pages`() {
        val at = Instant.parse("2026-11-16T10:00:00Z")
        fun sale(id: String, internalId: String, reportedId: String?, name: String?) =
            object : RecommendationLogRow {
                override val id = id
                override val eventType = "sale"
                override val eventAt = at
                override val title = "Recorded item"
                override val triggerSku: String? = null
                override val triggerName: String? = null
                override val pharmacyId = "pharmacy"
                override val pharmacistId = internalId
                override val pharmacistName: String? = null
                override val reportedPharmacistId = reportedId
                override val reportedPharmacistName = name
                override val pharmacistSource = "standardn_unmapped"
                override val amount = 100L
                override val converted = false
                override val secondsToSale: Int? = null
                override val units = 1.0
                override val saleId = id
                override val receiptStatus: String? = null
            }
        totals(shown = 0, converted = 0, seconds = emptyList())
        every { events.countJournalRowsBetween(any(), any()) } returns 53L
        every { events.findJournalRowsBetween(any(), any(), 50, 50L) } returns listOf(
            sale("unmapped", "", "native-17", "Saved cashier name"),
            sale("removed_profile", "old-person", "native-18", "Historical cashier name"),
            sale("unknown", "", null, null),
        )
        every { pharmacies.findAllById(any<Set<String>>()) } returns emptyList()
        every { pharmacists.findAllById(any<Set<String>>()) } returns emptyList()

        val result = service.analytics(page = 1, size = 50)

        assertEquals(1, result.page)
        assertEquals(2, result.totalPages)
        assertEquals(53L, result.totalElements)
        assertEquals(listOf("unmapped", "removed_profile", "unknown"), result.log.map { it.id })
        assertEquals(listOf("Saved cashier name", "Historical cashier name", "—"), result.log.map { it.pharmacistName })
        assertEquals("native-17", result.log.first().pharmacistId)
        assertEquals(300L, result.log.sumOf { it.amount })
    }

    @Test
    fun `a long period estimates the journal length instead of reading every receipt`() {
        totals(shown = 1_000, converted = 10, seconds = emptyList(), receipts = 900_000L)
        every { events.averageLinesOfLatestReceipts(any(), any()) } returns 2.0
        every { events.findJournalRowsBetween(any(), any(), any(), any()) } returns emptyList()

        val result = service.analytics(page = 0, size = 50)

        assertEquals(1_801_000L, result.totalElements)
        assertEquals(true, result.totalEstimated)
        verify(exactly = 0) { events.countJournalRowsBetween(any(), any()) }
    }

    private fun totals(shown: Long, converted: Long, seconds: List<Int>, receipts: Long? = null) {
        every { events.showTotalsBetween(any(), any()) } returns object : ShowTotalsRow {
            override val shown = shown
            override val converted = converted
            override val revenue = 0L
        }
        every { events.secondsToSaleBetween(any(), any()) } returns seconds
        every { events.computedReceipts(any(), any()) } returns receipts
    }

    private fun analytics(intervals: List<Int?>) = run {
        totals(intervals.size.toLong(), intervals.size.toLong(), intervals.filterNotNull().filter { it >= 0 })
        every { events.countJournalRowsBetween(any(), any()) } returns 0L
        every { events.findJournalRowsBetween(any(), any(), any(), any()) } returns emptyList()
        service.analytics(page = 0, size = 50)
    }

    @Test
    fun `even sample median averages the two middle values without integer overflow`() {
        assertEquals(20, analytics(listOf(10, 30)).medianSecondsToSale)
        assertEquals(21, analytics(listOf(10, 31)).medianSecondsToSale)
        assertEquals(Int.MAX_VALUE, analytics(listOf(Int.MAX_VALUE, Int.MAX_VALUE)).medianSecondsToSale)
    }

    @Test
    fun `odd sample median uses sorted middle and missing durations remain unknown`() {
        assertEquals(30, analytics(listOf(90, 10, 30, null)).medianSecondsToSale)
        val unknown = analytics(listOf(null, null))
        assertEquals(2, unknown.converted)
        assertNull(unknown.medianSecondsToSale)
        assertNull(unknown.avgSecondsToSale)
        assertEquals(0, unknown.convertedUnder2m)
    }

    @Test
    fun `negative legacy durations do not inflate fast sales or corrupt time statistics`() {
        val result = analytics(listOf(-30, 30, 120, 121, null))
        assertEquals(5, result.converted)
        assertEquals(2, result.convertedUnder2m)
        assertEquals(90, result.avgSecondsToSale)
        assertEquals(120, result.medianSecondsToSale)
        assertEquals(listOf(0, 2, 1, 0), result.buckets.map { it.count })
    }
}
