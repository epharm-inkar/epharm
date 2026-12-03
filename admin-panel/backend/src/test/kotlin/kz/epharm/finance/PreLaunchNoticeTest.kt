package kz.epharm.finance

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

class PreLaunchNoticeTest {
    @Test
    fun `the explanation is there before the launch and gone after it`() {
        val before = PreLaunchNotice(active = true)
        assertEquals(PreLaunchNotice.TITLE, before.title)
        assertEquals(PreLaunchNotice.TEXT, before.text)
        val after = PreLaunchNotice(active = false)
        assertNull(after.title)
        assertNull(after.text)
    }

    @Test
    fun `no long dashes in what the pharmacist reads`() =
        listOf(PreLaunchNotice.TITLE, PreLaunchNotice.TEXT).forEach { assertFalse(it.contains('—') || it.contains('–')) }
}
