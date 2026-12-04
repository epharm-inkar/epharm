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
    private fun row(id: String, name: String, amount: Long, receipts: Int = 1, shown: Int = 0) = PharmacistReportRowDto(
        id = id, name = name, pharmacyName = "Аптека $name", city = "Алматы", activeDays = 3, receipts = receipts,
        packs = 2.5, amount = amount, promoPacks = 1.0, promoAmount = amount / 2, shown = shown, accepted = shown / 2,
    )

    private val report = PharmacistReportDto(
        from = "2026-11-04", to = "2026-12-03", activeFrom = "2026-11-04", activeTo = "2026-12-03", missingDays = 2,
        rows = listOf(
            row("a", "Анна", 5_000, shown = 4),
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
            // Zarina has neither a receipt nor a tip: a row of zeros stays out, as on the page.
            assertEquals(listOf("=Борис", "Анна", "Вера"), (1..3).map { sheet.getRow(it).getCell(0).stringCellValue })
            assertTrue(sheet.getRow(1).getCell(0).cellStyle.quotePrefixed, "a formula-like name stays text")
            assertEquals(12_000.0, sheet.getRow(1).getCell(5).numericCellValue)
            assertEquals(null, sheet.getRow(4) as Any?)
            val total = sheet.getRow(5)
            assertEquals("Итого, фармацевтов: 3", total.getCell(0).stringCellValue)
            assertEquals(17_000.0, total.getCell(5).numericCellValue)
            assertEquals(7.5, total.getCell(4).numericCellValue)
            assertEquals(10.0, total.getCell(8).numericCellValue)
            assertTrue(book.getFontAt(total.getCell(5).cellStyle.fontIndex).bold)
            assertEquals("#,##0\" ₸\"", sheet.getRow(1).getCell(5).cellStyle.dataFormatString)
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
        }
    }

    @Test
    fun `file name carries the period`() {
        assertEquals("pharmacist-report-2026-11-04-2026-12-03.xlsx", PharmacistReportWorkbook.filename(report))
    }
}
