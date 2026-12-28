package kz.epharm.kabinet

import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import java.time.Instant
import java.time.LocalDate
import kz.epharm.helper.HelperCore
import kz.epharm.helper.HelperCoreProduct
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
import org.mockito.Mockito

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

    /** Two products most pharmacies sell; the median pharmacy takes 400 ₸ of the first and 80 ₸ of the second in four weeks. */
    private val core = HelperCore(
        LocalDate.parse("2026-11-30"), LocalDate.parse("2026-12-27"), setOf(1, 2, 3),
        mapOf(10 to HelperCoreProduct(10, "Арбидол", "Отисифарм", 3, 40_000), 20 to HelperCoreProduct(20, "Уголь", "Химфарм", 2, 8_000)),
        mapOf(1L to mapOf(10 to (90_000L to 0L), 20 to (8_000L to 2_000L)), 2L to mapOf(10 to (40_000L to 10_000L)), 3L to mapOf(10 to (3_000L to 0L), 20 to (8_000L to 2_000L))),
    )

    @Test
    fun `a stopped product costs what the pharmacy itself took for it, one never sold costs the median`() {
        val all = KabinetLosses.build(core, mapOf(1L to setOf(20), 2L to setOf(10)), "2026-12-28T05:00:00Z", network)
        // № 1 took 900 ₸ in three weeks and nothing in the last one: 300 ₸ a week. № 3 sold too little to call it stopped.
        assertEquals(listOf(Triple(10, 1, 300L)), all.stopped.map { Triple(it.productId, it.pharmacies, it.lost) })
        assertEquals(listOf(Triple(20, 1, 20L)), all.missing.map { Triple(it.productId, it.pharmacies, it.lost) })
        assertEquals(listOf(300L, 300L, 20L, 1L), listOf(all.stoppedLost, all.stoppedLostEmpty, all.missingLost, all.stopped.single().empty.toLong()))
        assertEquals(all.stoppedLost, all.pharmacies.sumOf { it.stoppedLost })
        val four = KabinetLosses.build(core, null, null, division)
        assertEquals(listOf(2, 0), listOf(four.assessed, four.stopped.single().empty), "without the stock nothing is called empty")
        assertEquals(0, KabinetLosses.build(core, null, null, HelperScope(HelperScopeDto(HelperRole.pharmacy, "4", "", "", 1), setOf(4))).assessed)
    }

    @Test
    fun `the page of a product says the same about a pharmacy as the list of losses`() {
        fun row(id: Long, vararg weeks: Pair<Int, Long>) = KabinetProducts.row(place(id, 4, "Ким А.", "Астана"), 10, core, KabinetProductSale(weeks.toMap(), null), 0)
        assertEquals("stopped" to 300L, row(1, 1 to 30_000, 2 to 30_000, 3 to 30_000).let { it.state to it.lost })
        assertEquals("sells" to 0L, row(2, 0 to 10_000, 1 to 10_000).let { it.state to it.lost })
        assertEquals("rare" to 0L, row(3, 2 to 3_000).let { it.state to it.lost })
        val missing = KabinetProducts.row(place(2, 4, "", ""), 20, core, null, 5_000)
        assertEquals(Triple("missing", 20L, 5.0), Triple(missing.state, missing.lost, missing.stock))
        // Not one of the core products: stopped as soon as a usual sale did not happen.
        assertEquals("stopped", KabinetProducts.row(place(1, 4, "", ""), 99, core, KabinetProductSale(mapOf(1 to 9_000L), null), 0).state)
    }

    @Test
    fun `a personal task reaches the people chosen by pharmacy and by name, never someone else's`() {
        val staff = listOf(KabinetPerson("a", "Асель", 1), KabinetPerson("b", "Болат", 2), KabinetPerson("c", "Вера", 3), KabinetPerson("d", "Гость", 4))
        fun ids(scope: HelperScope, choice: KabinetAudience) = KabinetTasks.people(staff, places, scope, choice).map { it.pharmacist }
        assertEquals(listOf("a", "b", "c"), ids(network, KabinetAudience()))
        assertEquals(listOf("b"), ids(division, KabinetAudience(pharmacists = listOf("b", "c"))))
        assertEquals(listOf("a", "b"), ids(division, KabinetAudience(managers = listOf("Ким А."), pharmacists = listOf("b"))))
        assertEquals("Асель, № 1, Астана, Абая, 1", KabinetTasks.people(staff, places, division, KabinetAudience(pharmacies = listOf(1))).single().title)
    }

    @Test
    fun `an identity number in place of a name is never shown`() {
        listOf("000000000000", "Иванова 000000000000", "  ", "", null, "-").forEach { assertEquals(KabinetStaff.NAMELESS, KabinetStaff.shownName(it)) }
        assertEquals("Ким Анна", KabinetStaff.shownName(" Ким Анна "))
        assertEquals("Ким Анна 2", KabinetStaff.shownName("Ким Анна 2"))
    }

    @Test
    fun `the shared part is counted once and only a few views are counted at a time`() {
        val ready = AtomicBoolean(false)
        val warmed = AtomicInteger()
        val losses = Mockito.mock(KabinetLosses::class.java)
        Mockito.`when`(losses.ready()).thenAnswer { ready.get() }
        Mockito.doAnswer { warmed.incrementAndGet(); Thread.sleep(50); ready.set(true); null }.`when`(losses).warm()
        val gate = KabinetGate(losses)
        val now = AtomicInteger()
        val most = AtomicInteger()
        val pool = Executors.newFixedThreadPool(20)
        val done = (1..20).map { n ->
            pool.submit<Int> { gate.run("view$n") { most.accumulateAndGet(now.incrementAndGet(), ::maxOf); Thread.sleep(20); now.decrementAndGet(); n } }
        }.map { it.get(20, TimeUnit.SECONDS) }
        pool.shutdown()
        assertEquals((1..20).toList(), done)
        assertEquals(1, warmed.get())
        assertTrue(most.get() in 1..KabinetGate.SLOTS)
        runCatching { gate.run("view1") { error("no database") } }
        assertEquals("free again", gate.run("view1") { "free again" })
    }
}
