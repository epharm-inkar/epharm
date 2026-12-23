package kz.epharm.dashboard.service

import java.time.LocalDate
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale
import kz.epharm.dashboard.dto.PharmacistReportDto
import kz.epharm.dashboard.dto.PharmacistReportRowDto
import kz.epharm.reporting.xlsx.ReportSheet
import kz.epharm.reporting.xlsx.ReportWorkbook
import org.apache.poi.ss.usermodel.FillPatternType
import org.apache.poi.ss.usermodel.IndexedColors
import org.apache.poi.ss.usermodel.VerticalAlignment
import org.apache.poi.ss.util.CellRangeAddress
import org.apache.poi.xssf.usermodel.XSSFCellStyle
import org.apache.poi.xssf.usermodel.XSSFSheet
import org.apache.poi.xssf.usermodel.XSSFWorkbook

/**
 * The report by pharmacist as Excel (Sasha, 04.12.2026): the same rows, columns and «Итого» as the page, the largest
 * turnover first, and a second sheet that says the period and how each figure is counted. 10.12.2026: the bonuses
 * each pharmacist earned in those days stand last.
 */
object PharmacistReportWorkbook {
    private const val SHEET = "Отчёт"
    private const val RULES = "Как считали"
    private val COLUMNS = listOf(
        "Фармацевт", "Аптека", "Город", "Активных дней за последние 30", "Продал, штук", "Продал на сумму, ₸",
        "Продал промо, штук", "Продал промо на сумму, ₸", "Показано наших рекомендаций",
        "Принято рекомендаций (засчитываем, если товар в том же чеке; лимита времени нет)",
        "Заработал бонусов, ₸", "Дивизион", "Дивизионер", "МАС",
    )
    private const val LAST_NUMBER = 10
    private val GROUP_FIGURES = listOf(
        "Фармацевтов", "Продал, штук", "Продал на сумму, ₸", "Продал промо, штук", "Продал промо на сумму, ₸",
        "Показано наших рекомендаций", "Принято рекомендаций", "Заработал бонусов, ₸",
    )
    private const val DIVISIONS = "По дивизионерам"
    private const val MANAGERS = "По МАС"
    private const val FIRST_NUMBER = 3
    private val MONEY = setOf(5, 7, 10)
    private val PACKS = setOf(4, 6)
    private val WIDTHS = listOf(30, 30, 14, 14, 12, 16, 12, 16, 16, 24, 14, 11, 24, 24)
    private val DAY = DateTimeFormatter.ofPattern("dd.MM.yyyy")
    private val STAMP = DateTimeFormatter.ofPattern("dd.MM.yyyy HH:mm")

    fun filename(report: PharmacistReportDto): String = "pharmacist-report-${report.from}-${report.to}.xlsx"

    fun render(report: PharmacistReportDto): ByteArray {
        val rows = report.rows.filter(::hasWork)
            .sortedWith(compareByDescending<PharmacistReportRowDto> { it.amount }.thenBy { it.name }.thenBy { it.id })
        val data = ReportSheet(SHEET, COLUMNS, rows.map {
            listOf(it.name, it.pharmacyName, it.city, it.activeDays, it.packs, it.amount, it.promoPacks, it.promoAmount,
                it.shown, it.accepted, it.bonus, it.division, it.director, it.manager)
        })
        val divisions = groups(rows, DIVISIONS, listOf("Дивизион", "Дивизионер"), { it.division ?: 0 }) { some ->
            listOf(some.first().division, common(some.map { it.director }).ifBlank { "Дивизион не указан" })
        }
        val managers = groups(rows, MANAGERS, listOf("МАС", "Дивизионер"), { it.manager }) { some ->
            listOf(some.first().manager.ifBlank { "МАС не указан" },
                some.groupBy { it.division ?: 0 }.toSortedMap().values.map { of -> common(of.map { it.director }) }
                    .filter { it.isNotBlank() }.distinct().joinToString())
        }
        return ReportWorkbook.render(listOf(data, divisions, managers, rules(report, rows.size))) { book ->
            decorate(book, book.getSheet(SHEET), rows)
            listOf(divisions, managers).forEach { decorateGroups(book, book.getSheet(it.name), it.rows.size) }
            book.getSheet(RULES).apply {
                setColumnWidth(0, 34 * 256)
                setColumnWidth(1, 110 * 256)
            }
            book.setActiveSheet(book.getSheetIndex(SHEET))
        }
    }

    /** The same rows added up by the head of the pharmacist's pharmacy, the largest turnover first. */
    private fun <K> groups(
        rows: List<PharmacistReportRowDto>, name: String, titles: List<String>,
        by: (PharmacistReportRowDto) -> K, of: (List<PharmacistReportRowDto>) -> List<Any?>,
    ): ReportSheet = ReportSheet(name, titles + GROUP_FIGURES, rows.groupBy(by).values
        .sortedByDescending { some -> some.sumOf { it.amount } }
        .map { some ->
            of(some) + listOf(some.size, some.sumOf { it.packs }, some.sumOf { it.amount }, some.sumOf { it.promoPacks },
                some.sumOf { it.promoAmount }, some.sumOf { it.shown }, some.sumOf { it.accepted }, some.sumOf { it.bonus })
        })

    private fun common(names: List<String>): String =
        names.groupingBy { it }.eachCount().maxWith(compareBy({ it.value }, { it.key })).key

    private fun decorateGroups(book: XSSFWorkbook, sheet: XSSFSheet, count: Int) {
        val format = book.createDataFormat()
        val number = book.createCellStyle().apply { dataFormat = format.getFormat("#,##0") }
        val money = book.createCellStyle().apply { dataFormat = format.getFormat("#,##0\" ₸\"") }
        val header = book.createCellStyle().apply {
            cloneStyleFrom(sheet.getRow(0).getCell(0).cellStyle)
            wrapText = true
            verticalAlignment = VerticalAlignment.CENTER
        }
        sheet.getRow(0).forEach { it.cellStyle = header }
        for (index in 1..count) GROUP_FIGURES.forEachIndexed { offset, title ->
            sheet.getRow(index).getCell(offset + 2).cellStyle = if (title.endsWith("₸")) money else number
        }
        sheet.setColumnWidth(0, 24 * 256)
        sheet.setColumnWidth(1, 28 * 256)
        GROUP_FIGURES.indices.forEach { sheet.setColumnWidth(it + 2, 17 * 256) }
    }

    private fun rules(report: PharmacistReportDto, people: Int): ReportSheet {
        val unknown = report.unknown
        val lines = listOfNotNull(
            "Период" to "${day(report.from)} - ${day(report.to)}",
            "Фармацевтов в отчёте" to "$people: у кого за период был чек, показ рекомендации или заработанный бонус",
            "Активный день" to "Была продажа, показ рекомендации или вход в кабинет. Считаются 30 дней до конца периода: " +
                "${day(report.activeFrom)} - ${day(report.activeTo)}",
            "Принятая рекомендация" to "Рекомендованный товар оказался в том же чеке, где её показали. Лимита по времени нет, " +
                "следующий чек уже не считается",
            "Продажи" to "Чеки, которые дошли до ePharm, без возвратов. Промо: товары активных промо в админке",
            "Заработал бонусов" to BONUS_RULE,
            "Дивизионеры и МАС" to "Фармацевт стоит у той аптеки, где у него больше всего чеков за период, со всеми своими цифрами",
            ("Без продавца" to "В строки не вошли: чеков ${num(unknown.receipts.toLong())} на ${num(unknown.amount)} ₸, " +
                "показов ${num(unknown.shown.toLong())}, принято ${num(unknown.accepted.toLong())}")
                .takeIf { unknown.receipts > 0 || unknown.shown > 0 },
            ("Неполные данные" to "Продажи ещё досчитываются, не готово дней: ${report.missingDays}")
                .takeIf { report.missingDays > 0 },
            "Сформирован" to "${ZonedDateTime.now(AnalyticsPeriod.ALMATY).format(STAMP)}, время Алматы",
        )
        return ReportSheet(RULES, listOf("Что", "Как считали"), lines.map { listOf(it.first, it.second) })
    }

    private fun decorate(book: XSSFWorkbook, sheet: XSSFSheet, rows: List<PharmacistReportRowDto>) {
        val format = book.createDataFormat()
        fun style(pattern: String, bold: Boolean = false): XSSFCellStyle = book.createCellStyle().apply {
            dataFormat = format.getFormat(pattern)
            if (bold) setFont(book.createFont().apply { this.bold = true })
        }
        val count = style("#,##0")
        val money = style("#,##0\" ₸\"")
        val packs = style("General")
        fun numberStyle(column: Int) = when (column) { in MONEY -> money; in PACKS -> packs; else -> count }

        sheet.getRow(0).apply {
            heightInPoints = 48f
            val header = book.createCellStyle().apply {
                cloneStyleFrom(getCell(0).cellStyle)
                wrapText = true
                verticalAlignment = VerticalAlignment.CENTER
            }
            forEach { it.cellStyle = header }
        }
        for (index in 1..rows.size) {
            val row = sheet.getRow(index)
            for (column in FIRST_NUMBER..LAST_NUMBER) row.getCell(column).cellStyle = numberStyle(column)
        }
        WIDTHS.forEachIndexed { column, width -> sheet.setColumnWidth(column, width * 256) }
        // Printed, it is one landscape page wide with the headings on every page.
        sheet.fitToPage = true
        sheet.printSetup.apply { landscape = true; fitWidth = 1; fitHeight = 0 }
        sheet.repeatingRows = CellRangeAddress(0, 0, 0, COLUMNS.lastIndex)

        // Below the filter range, after one empty row: sorting in Excel never moves it.
        val total = sheet.createRow(rows.size + 2)
        val totalFill: XSSFCellStyle.() -> Unit = {
            fillForegroundColor = IndexedColors.LIGHT_CORNFLOWER_BLUE.index
            fillPattern = FillPatternType.SOLID_FOREGROUND
        }
        val label = style("General", bold = true).apply(totalFill)
        val sums = listOf(
            rows.sumOf { it.packs }, rows.sumOf { it.amount }, rows.sumOf { it.promoPacks }, rows.sumOf { it.promoAmount },
            rows.sumOf { it.shown }, rows.sumOf { it.accepted }, rows.sumOf { it.bonus },
        )
        total.createCell(0).apply { setCellValue("Итого, фармацевтов: ${rows.size}"); cellStyle = label }
        (1..FIRST_NUMBER).forEach { total.createCell(it).cellStyle = label }
        sums.forEachIndexed { offset, value ->
            val column = FIRST_NUMBER + 1 + offset
            total.createCell(column).apply {
                setCellValue(value.toDouble())
                cellStyle = book.createCellStyle().apply {
                    cloneStyleFrom(numberStyle(column))
                    setFont(book.createFont().apply { bold = true })
                    totalFill()
                }
            }
        }
    }

    /** As on the page: a row of zeros stays out. */
    private fun hasWork(row: PharmacistReportRowDto) = row.receipts > 0 || row.shown > 0 || row.bonus != 0L

    private const val BONUS_RULE = "Сколько бонусов зачислено на баланс фармацевта в эти дни: премия за продажи " +
        "(за вычетом возвратов), бонусы за рекомендации, обучение и задания. Выплаты и ручные правки баланса не входят"

    private fun day(value: String): String = LocalDate.parse(value).format(DAY)
    private fun num(value: Long): String = String.format(Locale.ROOT, "%,d", value).replace(',', ' ')
}
