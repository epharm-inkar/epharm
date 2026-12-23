package kz.epharm.dashboard

import java.io.ByteArrayInputStream
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import kz.epharm.dashboard.dto.PharmacistReportDto
import kz.epharm.dashboard.dto.PharmacistReportRowDto
import kz.epharm.dashboard.dto.PharmacistReportUnknownDto
import kz.epharm.dashboard.service.PharmacistReportWorkbook
import org.apache.poi.xssf.usermodel.XSSFWorkbook
import org.junit.jupiter.api.Test

class PharmacistReportWorkbookTest {
    private fun row(id: String, name: String, amount: Long, receipts: Int = 1, shown: Int = 0, bonus: Long = 0) =
        PharmacistReportRowDto(
            id = id, name = name, pharmacyName = "Аптека $name", city = "Алматы", activeDays = 3, receipts = receipts,
            packs = 2.5, amount = amount, promoPacks = 1.0, promoAmount = amount / 2, shown = shown, accepted = shown / 2,
            bonus = bonus, division = if (name == "Вера") null else 4, director = if (name == "Вера") "" else "Глава Четыре",
            manager = if (name == "Анна") "Первая А. А." else if (name == "Вера") "" else "Вторая Б. Б.",
        )

    private val report = PharmacistReportDto(
        from = "2026-11-04", to = "2026-12-03", activeFrom = "2026-11-04", activeTo = "2026-12-03", missingDays = 2,
        rows = listOf(
            row("a", "Анна", 5_000, shown = 4, bonus = 1_200),
            // Only a bonus in those days (the premium of an earlier sale): she is in the report too.
            row("g", "Галина", 0, receipts = 0, shown = 0, bonus = 300),
            row("b", "=Борис", 12_000),
            row("z", "Зарина", 0, receipts = 0, shown = 0),
            row("v", "Вера", 0, receipts = 0, shown = 6),
        ),
        unknown = PharmacistReportUnknownDto(receipts = 3, amount = 900, shown = 1, accepted = 0),
    )

    private fun open(): XSSFWorkbook = XSSFWorkbook(ByteArrayInputStream(PharmacistReportWorkbook.render(report)))

    @Test
    fun `sheet holds Sasha's columns, rows with work by turnover, and the total below`() {
        open().use { book ->
            val sheet = book.getSheet("Отчёт")
            val header = sheet.getRow(0).map { it.stringCellValue }
            assertEquals("Фармацевт", header[0])
            assertEquals("Активных дней за последние 30", header[3])
            assertEquals("Продал на сумму, ₸", header[5])
            assertTrue(header[9].startsWith("Принято рекомендаций (засчитываем, если товар в том же чеке"))
            assertEquals("Заработал бонусов, ₸", header[10])
            // Zarina has neither a receipt, a tip nor a bonus: a row of zeros stays out, as on the page.
            assertEquals(
                listOf("=Борис", "Анна", "Вера", "Галина"),
                (1..4).map { sheet.getRow(it).getCell(0).stringCellValue },
            )
            assertEquals(1_200.0, sheet.getRow(2).getCell(10).numericCellValue)
            assertEquals("#,##0\" ₸\"", sheet.getRow(2).getCell(10).cellStyle.dataFormatString)
            assertTrue(sheet.getRow(1).getCell(0).cellStyle.quotePrefixed, "a formula-like name stays text")
            assertEquals(12_000.0, sheet.getRow(1).getCell(5).numericCellValue)
            assertEquals(null, sheet.getRow(5) as Any?)
            val total = sheet.getRow(6)
            assertEquals("Итого, фармацевтов: 4", total.getCell(0).stringCellValue)
            assertEquals(17_000.0, total.getCell(5).numericCellValue)
            assertEquals(10.0, total.getCell(4).numericCellValue)
            assertEquals(1_500.0, total.getCell(10).numericCellValue)
            assertEquals(10.0, total.getCell(8).numericCellValue)
            assertTrue(book.getFontAt(total.getCell(5).cellStyle.fontIndex).bold)
            assertEquals("#,##0\" ₸\"", sheet.getRow(1).getCell(5).cellStyle.dataFormatString)
        }
    }

    @Test
    fun `division heads and managers get their own sheets with the same sums`() {
        open().use { book ->
            assertEquals(listOf("Отчёт", "По дивизионерам", "По МАС", "Как считали"), (0..3).map(book::getSheetName))
            val divisions = book.getSheet("По дивизионерам")
            assertEquals("Глава Четыре", divisions.getRow(1).getCell(1).stringCellValue)
            assertEquals(3.0, divisions.getRow(1).getCell(2).numericCellValue)
            assertEquals(17_000.0, divisions.getRow(1).getCell(4).numericCellValue)
            assertEquals("Дивизион не указан", divisions.getRow(2).getCell(1).stringCellValue)
            val managers = book.getSheet("По МАС")
            assertEquals(listOf("Вторая Б. Б.", "Первая А. А.", "МАС не указан"), (1..3).map { managers.getRow(it).getCell(0).stringCellValue })
            assertEquals("Вторая Б. Б.", book.getSheet("Отчёт").getRow(1).getCell(13).stringCellValue)
        }
    }

    @Test
    fun `second sheet says the period and how each figure is counted`() {
        open().use { book ->
            val sheet = book.getSheet("Как считали")
            val text = (0..sheet.lastRowNum).joinToString("\n") { i ->
                sheet.getRow(i).joinToString(" | ") { it.toString() }
            }
            assertTrue("04.11.2026 - 03.12.2026" in text) { text }
            assertTrue("не готово дней: 2" in text) { text }
            assertTrue("чеков 3 на 900 ₸" in text) { text }
            assertTrue("Выплаты и ручные правки баланса не входят" in text) { text }
        }
    }

    @Test
    fun `file name carries the period`() {
        assertEquals("pharmacist-report-2026-11-04-2026-12-03.xlsx", PharmacistReportWorkbook.filename(report))
    }
}
