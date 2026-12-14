package kz.epharm.helper

import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.module.kotlin.registerKotlinModule
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows

class HelperFactsTest {
    private val mapper = ObjectMapper().registerKotlinModule()

    @Test
    fun `growth and money read as people say them`() {
        assertEquals(12.5, HelperFacts.pct(1125, 1000))
        assertEquals(null, HelperFacts.pct(10, 0))
        assertEquals("+12,5%", HelperFacts.signed(12.5))
        assertEquals("−3%", HelperFacts.signed(-3.0))
        assertEquals("3,8 млрд ₸", HelperFacts.money(3_827_530_135))
        assertEquals("1,2 млн ₸", HelperFacts.money(1_234_567))
        assertEquals("45 300 ₸", HelperFacts.money(45_300))
        assertEquals("жалобы", HelperFacts.plural(3, "жалоба", "жалобы", "жалоб"))
        assertEquals("жалоб", HelperFacts.plural(11, "жалоба", "жалобы", "жалоб"))
        assertEquals("жалоба", HelperFacts.plural(21, "жалоба", "жалобы", "жалоб"))
    }

    @Test
    fun `an AI answer keeps known kinds and tabs, no long dashes, at most five findings`() {
        val answer = """
            Вот разбор:
            {"headline": "Сеть +4% — тянет Парацетамол",
             "findings": [
               {"kind": "growth", "title": "Парацетамол +200%", "text": "3 000 ₸ в день — в № 248", "action": "Заказать с запасом", "tab": "products"},
               {"kind": "weird", "title": "Нурофен нет в № 316", "text": "Сеть продаёт", "action": "Завести", "tab": "nowhere"},
               {"kind": "drop", "title": "", "text": "пусто", "action": "", "tab": "pharmacies"}
             ]}
        """.trimIndent()
        val (headline, findings) = HelperBriefs.parse(answer, mapper)
        assertEquals("Сеть +4% - тянет Парацетамол", headline)
        assertEquals(2, findings.size)
        assertEquals("trend", findings[1].kind)
        assertEquals("pharmacies", findings[1].tab)
        assertFalse(findings.any { it.text.contains('—') })
    }

    @Test
    fun `an answer that is not the JSON asked for is refused, so the rules answer`() {
        assertThrows<HelperAiException> { HelperBriefs.parse("Извините, не могу", mapper) }
        assertThrows<HelperAiException> { HelperBriefs.parse("""{"findings": [{"title": "один", "text": "вывод"}]}""", mapper) }
    }

    @Test
    fun `a pharmacy that never sold a core product misses it, one that sold and went quiet stopped it`() {
        val core = HelperCore(
            from = java.time.LocalDate.parse("2026-11-16"),
            to = java.time.LocalDate.parse("2026-12-13"),
            assessed = setOf(1L, 2L, 3L),
            products = mapOf(
                10 to HelperCoreProduct(10, "Парацетамол", "", 3, 28_000_00),
                20 to HelperCoreProduct(20, "Нурофен", "", 2, 14_000_00),
            ),
            sold = mapOf(
                1L to mapOf(10 to (28_000_00L to 7_000_00L), 20 to (14_000_00L to 3_500_00L)),
                2L to mapOf(10 to (21_000_00L to 0L)),
                3L to mapOf(10 to (1_000_00L to 0L), 20 to (14_000_00L to 3_500_00L)),
            ),
        )
        val two = requireNotNull(HelperAssortment.gaps(core, 2L))
        assertEquals(listOf(20), two.missing)
        assertEquals(listOf(10), two.stopped)
        // Sold a little and went quiet: not enough to call it stopped.
        assertTrue(requireNotNull(HelperAssortment.gaps(core, 3L)).stopped.isEmpty())
        assertEquals(null, HelperAssortment.gaps(core, 9L))
    }
}
