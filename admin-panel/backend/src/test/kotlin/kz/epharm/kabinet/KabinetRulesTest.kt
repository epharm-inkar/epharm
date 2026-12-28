package kz.epharm.kabinet

import java.time.Instant
import java.time.LocalDate
import kz.epharm.helper.HelperPlace
import kz.epharm.helper.HelperRole
import kz.epharm.helper.HelperScope
import kz.epharm.helper.HelperScopeDto
import kz.epharm.helper.HelperSignalDto
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class KabinetRulesTest {
    private fun place(id: Long, division: Int?, manager: String, city: String) =
        HelperPlace(id, "Аптека $id", city, "Абая, $id", division, division?.let { "Глава $it" }.orEmpty(), manager, "A")

    private val places = listOf(place(1, 4, "Ким А.", "Астана"), place(2, 4, "Ли Б.", "Астана"), place(3, 9, "Ли Б.", "Павлодар"), place(4, null, "", "Астана"))
    private val network = HelperScope(HelperScopeDto(HelperRole.director, null, "Вся сеть", "", 4), null)
    private val division = HelperScope(HelperScopeDto(HelperRole.division, "4", "Дивизион 4", "", 2), setOf(1, 2))

    private fun complaint(topic: String, text: String, hours: Long, status: String = "new", manager: String = "Ким А.", division: Int? = 4) = KabinetComplaintDto(
        HelperSignalDto("sig-1", "site", 1, "1", "Астана, Абая, 1", "2026-12-28T05:00:00Z", topic, text, status, "", "", "2026-12-28T05:00:00Z", emptyList()),
        KabinetTodo.urgent(topic, text), manager, division, hours, emptyList(),
    )

    @Test
    fun `health, an expired product and a court are urgent, everyday words are not`() {
        listOf("Просроченный товар", "Срок годности истёк в мае", "началась аллергия", "Пойду в суд", "напишу в прокуратуру").forEach { assertTrue(KabinetTodo.urgent("", it), it) }
        listOf("Грубость", "нагрубили на кассе", "Цена не как на сайте", "посуда для аптечки", "судя по отзывам", "суда больше не приду").forEach { assertFalse(KabinetTodo.urgent("", it), it) }
    }

    @Test
    fun `an urgent complaint goes to the manager and the division head at once and to the director after three hours alone`() {
        fun to(c: KabinetComplaintDto) = KabinetNotices.ladder(c, "https://x/kabinet/").map { it.role }
        assertEquals(listOf(HelperRole.manager, HelperRole.division), to(complaint("Просрочка", "просроченный сироп", 1)))
        assertEquals(listOf(HelperRole.manager, HelperRole.division, HelperRole.director), to(complaint("Просрочка", "просроченный сироп", 3)))
        assertEquals(listOf(HelperRole.manager, HelperRole.division), to(complaint("Просрочка", "просроченный сироп", 9, status = "in_work")))
        assertEquals(listOf(HelperRole.manager), to(complaint("Грубость", "нагрубили", 2)))
        assertEquals(listOf(HelperRole.manager, HelperRole.division), to(complaint("Грубость", "нагрубили", 24)))
        assertEquals(listOf(HelperRole.manager, HelperRole.division, HelperRole.director), to(complaint("Грубость", "нагрубили", 48)))
        // Nobody answers for the pharmacy: the director hears of it at once, not after two days.
        assertEquals(listOf(HelperRole.director), to(complaint("Грубость", "нагрубили", 0, manager = "", division = null)))
        assertEquals(listOf(HelperRole.division), to(complaint("Грубость", "нагрубили", 0, manager = "")))
    }

    @Test
    fun `nothing is sent between eight in the evening and nine in the morning`() {
        assertFalse(KabinetHours.allowed(Instant.parse("2026-12-28T03:59:00Z")))
        assertTrue(KabinetHours.allowed(Instant.parse("2026-12-28T04:00:00Z")))
        assertFalse(KabinetHours.allowed(Instant.parse("2026-12-28T15:00:00Z")))
        assertEquals(Instant.parse("2026-12-29T04:00:00Z"), KabinetHours.next(Instant.parse("2026-12-28T16:30:00Z")))
        assertEquals(Instant.parse("2026-12-28T04:00:00Z"), KabinetHours.next(Instant.parse("2026-12-27T20:30:00Z")))
    }

    @Test
    fun `phones are kept in one form`() {
        assertEquals("77011234567", KabinetNotices.normalize("8 (701) 123-45-67"))
        assertEquals("77011234567", KabinetNotices.normalize("+7 701 123 45 67"))
        assertEquals("77011234567", KabinetNotices.normalize("7011234567"))
        listOf("", "123", "+7 495 123 45 67", "+1 701 123 45 67 89").forEach { assertNull(KabinetNotices.normalize(it), it) }
    }

    @Test
    fun `kinds of choice add up inside the author's own pharmacies`() {
        fun ids(scope: HelperScope, choice: KabinetAudience) = KabinetTasks.pick(places, scope, choice).map { it.profileId }
        // A pharmacy without a division and a manager is not one of the network's (warehouses, closed ones).
        assertEquals(listOf(1L, 2L, 3L), ids(network, KabinetAudience()))
        assertEquals(listOf(1L, 2L), ids(division, KabinetAudience()))
        assertEquals(listOf(2L), ids(division, KabinetAudience(managers = listOf("Ли Б."), pharmacies = listOf(3))))
        assertEquals(listOf(1L, 2L, 3L), ids(network, KabinetAudience(divisions = listOf(4), cities = listOf("Павлодар"))))
        assertEquals(listOf("Ким А.", "Ли Б."), KabinetTasks.receivers("manager", places).map { it.title })
        assertEquals(listOf("Дивизион 4, Глава 4", "Дивизион 9, Глава 9"), KabinetTasks.receivers("division", places).map { it.title })
    }

    @Test
    fun `the next term of a repeated task is never in the past`() {
        val due = LocalDate.parse("2026-12-01")
        assertEquals(LocalDate.parse("2026-12-08"), KabinetTasks.next(due, "weekly", LocalDate.parse("2026-12-02")))
        assertEquals(LocalDate.parse("2026-12-29"), KabinetTasks.next(due, "weekly", LocalDate.parse("2026-12-28")))
        assertEquals(LocalDate.parse("2027-02-28"), KabinetTasks.next(LocalDate.parse("2027-01-31"), "monthly", LocalDate.parse("2027-02-01")))
    }

    @Test
    fun `the morning message is written only when there is something to do`() {
        val today = LocalDate.parse("2026-12-28")
        assertNull(KabinetNotices.digest(today, 0, 0, 0, emptyList(), 0, "https://x/"))
        val text = requireNotNull(KabinetNotices.digest(today, 2, 0, 1, emptyList(), 0, "https://x/"))
        assertTrue(text.contains("Жалобы не закрыты: 2") && text.contains("Просроченные задания: 1") && !text.contains("отзывы"))
    }

    @Test
    fun `a file is a picture by its first bytes, not by its name`() {
        assertEquals("jpeg", KabinetReportController.kind(byteArrayOf(-1, -40, -1, -32, 0)))
        assertEquals("png", KabinetReportController.kind(byteArrayOf(-119, 80, 78, 71, 13, 10, 26, 10, 0)))
        assertNull(KabinetReportController.kind("<svg onload=alert(1)>".toByteArray()))
        assertNull(KabinetReportController.kind(ByteArray(0)))
    }
}
