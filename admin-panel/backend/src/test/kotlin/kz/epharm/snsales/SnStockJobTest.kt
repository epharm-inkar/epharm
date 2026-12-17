package kz.epharm.snsales

import io.mockk.every
import io.mockk.mockk
import java.math.BigDecimal
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class SnStockJobTest {

    @Test
    fun `pack sums one product per profile, drops unknown wares, empty profiles and minus lots`() {
        val ids = mapOf("W-A" to 2, "W-B" to 1, "W-A2" to 2)
        val snapshot = SnStockSnapshot.Builder()
            .add(7, "W-A", BigDecimal("1.5"))
            .add(7, " W-A2 ", BigDecimal("2"))
            .add(7, "W-B", BigDecimal("3"))
            .add(7, "W-UNKNOWN", BigDecimal("9"))
            .add(5, "W-UNKNOWN", BigDecimal("1"))
            .add(7, "W-B", BigDecimal("-1"))
            .add(7, "", BigDecimal("4"))
            .build()
        assertEquals(5, snapshot.size)
        val rows = SnStockJob.pack(snapshot) { ids[it] }
        assertEquals(1, rows.size)
        assertEquals(7L, rows[0].profileId)
        assertArrayEquals(intArrayOf(1, 2), rows[0].productIds)
        assertArrayEquals(longArrayOf(3000, 3500), rows[0].qtyMilli)
    }

    @Test
    fun `reads only in the day hours and when the snapshot is old`() {
        val store = mockk<SnStockStore>()
        val job = SnStockJob(mockk(), mockk(), store, true, 6, 7, 21)
        val almaty = ZoneId.of("Asia/Almaty")
        val morning = Instant.parse("2026-12-17T03:00:00Z") // 08:00 in Almaty (UTC+5)
        val night = Instant.parse("2026-12-16T20:00:00Z") // 01:00 in Almaty
        job.clock = Clock.fixed(night, almaty)
        every { store.readAt() } returns null
        assertFalse(job.due())
        job.clock = Clock.fixed(morning, almaty)
        assertTrue(job.due())
        every { store.readAt() } returns morning.minus(Duration.ofHours(2))
        assertFalse(job.due())
        every { store.readAt() } returns morning.minus(Duration.ofHours(7))
        assertTrue(job.due())
    }
}
