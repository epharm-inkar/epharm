package kz.epharm.coverage

import java.time.LocalDate
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class StandardNTillsMathTest {
    private val day = LocalDate.of(2026, 12, 10)
    private fun doc(profile: Long, ws: Long, id: Long, on: LocalDate = day) = StandardNTillDoc(on, profile, ws, id)

    @Test
    fun `each till of a pharmacy is counted apart and matched by profile and receipt number`() {
        val own = setOf(201L to 500L)
        val rows = StandardNCoverageMath.tills(
            day, day,
            listOf(
                doc(201, 2, 600), doc(201, 1, 500), doc(201, 1, 501), doc(201, 2, 601),
                doc(202, 7, 500), // the same DOCS.ID in another profile is another receipt
            ),
        ) { profile, id -> (profile to id) in own }

        assertEquals(
            listOf(
                TillDay(day, 201, 1, receipts = 2, epharmReceipts = 1),
                TillDay(day, 201, 2, receipts = 2, epharmReceipts = 0),
                TillDay(day, 202, 7, receipts = 1, epharmReceipts = 0),
            ),
            rows,
        )
    }

    @Test
    fun `receipts outside the range are left out and no receipts give no tills`() {
        val rows = StandardNCoverageMath.tills(day, day, listOf(doc(201, 1, 1, day.minusDays(1)), doc(201, 1, 2))) { _, _ -> false }
        assertEquals(listOf(TillDay(day, 201, 1, 1, 0)), rows)
        assertEquals(emptyList<TillDay>(), StandardNCoverageMath.tills(day, day, emptyList()) { _, _ -> true })
    }
}
