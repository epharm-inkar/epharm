package kz.epharm.coverage

import java.time.LocalDate
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class StandardNSellerReceiptsMathTest {
    private val day = LocalDate.of(2026, 12, 12)
    private val aIin = "900101300111"
    private val bIin = "910202400222"

    private fun doc(profile: Long, id: Long, user: Long?, iin: String?, on: LocalDate = day) =
        StandardNTillDoc(on, profile, 1, id, user, iin)

    @Test
    fun `each receipt counts for its own Standard-N user, matched by profile and receipt number`() {
        // ePharm got 500 and 501 on A, 502 on B, and nothing of 503; 600 in profile 202 is another receipt.
        val ePharm = mapOf((201L to 500L) to aIin, (201L to 501L) to aIin, (201L to 502L) to bIin, (202L to 600L) to "")
        val rows = StandardNCoverageMath.sellerReceipts(
            day, day,
            listOf(
                doc(201, 500, 7, aIin), doc(201, 501, 7, aIin), doc(201, 503, 7, aIin),
                doc(201, 502, 8, " $aIin "), // user 8's IIN is A's: the receipt went to B, so not on the same person
                doc(202, 600, 7, null),      // user without an IIN: counted, never recognised
                doc(202, 601, null, null),   // no user: left out
            ),
        ) { profile, id -> ePharm[profile to id] }

        assertEquals(
            listOf(
                SellerReceiptsDay(day, 201, 7, aIin, receipts = 3, epharmReceipts = 2, ownNameReceipts = 2),
                SellerReceiptsDay(day, 201, 8, aIin, receipts = 1, epharmReceipts = 1, ownNameReceipts = 0),
                SellerReceiptsDay(day, 202, 7, null, receipts = 1, epharmReceipts = 1, ownNameReceipts = 0),
            ),
            rows,
        )
    }

    @Test
    fun `the day is the Standard-N shift day and receipts outside the range are left out`() {
        val rows = StandardNCoverageMath.sellerReceipts(
            day, day,
            listOf(doc(201, 1, 7, aIin, day.minusDays(1)), doc(201, 2, 7, aIin)),
        ) { _, _ -> aIin }
        assertEquals(listOf(SellerReceiptsDay(day, 201, 7, aIin, 1, 1, 1)), rows)
        assertEquals(emptyList<SellerReceiptsDay>(), StandardNCoverageMath.sellerReceipts(day, day, emptyList()) { _, _ -> null })
    }
}
