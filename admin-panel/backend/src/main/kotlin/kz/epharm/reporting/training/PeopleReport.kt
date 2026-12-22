package kz.epharm.reporting.training

import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter
import kz.epharm.dashboard.service.AnalyticsPeriod.Companion.ALMATY
import kz.epharm.reporting.xlsx.ReportSheet
import kz.epharm.reporting.xlsx.ReportWorkbook
import org.apache.poi.ss.usermodel.FillPatternType
import org.apache.poi.ss.usermodel.IndexedColors
import org.apache.poi.xssf.usermodel.XSSFCellStyle
import org.apache.poi.xssf.usermodel.XSSFWorkbook

/**
 * «Отчёты» of the training section (INK-705, 22.12.2026). Dana makes her own table: one course, a period, whose rows
 * (passed, started, not started), which columns and which sheets. The page shows exactly the sheets the file gets:
 * both are made here from the same list of people.
 */
enum class PeopleReportKind(val key: String) { COURSE("course"), USAGE("usage") }

enum class ReportCell { TEXT, NUMBER, PERCENT, TIME, LINK }

data class ReportColumn(val key: String, val label: String, val type: ReportCell = ReportCell.TEXT, val width: Int = 16)

/** [name] heads the sheet and the count column, [status] stands in the person's row. */
data class ReportGroup(val key: String, val name: String, val status: String)

data class ReportSheetDto(
    val key: String,
    val name: String,
    val columns: List<ReportColumn>,
    val rows: List<List<Any?>>,
    /** «Итого»: the same width as [columns]; null for a list of people. */
    val total: List<Any?>? = null,
)

data class ReportDayDto(val date: String, val people: Int)

data class PeopleReportDto(
    val title: String,
    val generatedAt: Instant,
    /** Everybody the report is about, whatever the period and the ticked groups. */
    val people: Int,
    /** Group key to its count; not limited to the ticked groups. */
    val counts: Map<String, Int>,
    /** People whose event (passed, started) fell outside the period: in no group. */
    val outsidePeriod: Int,
    /** Test cards and people without a pharmacy, left out of every figure. */
    val excluded: Int,
    val daily: List<ReportDayDto>,
    val cities: List<String>,
    val networks: List<String>,
    val sheets: List<ReportSheetDto>,
)

/** One person of the report; [group] is null when their event is outside the period. */
data class ReportPerson(
    val id: String,
    val fio: String,
    val city: String,
    val pharmacyId: String,
    val pharmacy: String,
    val network: String,
    val group: String?,
    val values: Map<String, Any?> = emptyMap(),
)

/** What the page asked for. An unknown key is an error, never a silent default. */
data class PeopleReportRequest(
    val kind: PeopleReportKind,
    val groups: List<String>,
    val columns: List<String>,
    val sheets: List<String>,
    val split: Boolean,
    val cities: Set<String>,
    val networks: Set<String>,
) {
    companion object {
        fun of(
            kind: String, groups: String?, columns: String?, sheets: String?, split: Boolean,
            cities: List<String>?, networks: List<String>?,
        ): PeopleReportRequest {
            val known = requireNotNull(PeopleReportKind.entries.firstOrNull { it.key == kind }) { "Неизвестный отчёт: $kind" }
            val request = PeopleReportRequest(
                known,
                pick(groups, PeopleReport.groups(known).map { it.key }, "группы"),
                pick(columns, PeopleReport.columns(known).map { it.key }, "колонки"),
                pick(sheets, PeopleReport.SHEETS.keys.toList(), "листы"),
                split,
                cities.orEmpty().toSet(),
                networks.orEmpty().toSet(),
            )
            require(request.groups.isNotEmpty()) { "Отметьте, кто попадёт в таблицу" }
            require(request.sheets.isNotEmpty()) { "Отметьте хотя бы один лист" }
            require("people" !in request.sheets || request.columns.isNotEmpty()) { "Отметьте хотя бы одну колонку" }
            return request
        }

        /** In the order of the catalogue, so the sheet looks the same however the boxes were ticked. */
        private fun pick(requested: String?, known: List<String>, what: String): List<String> {
            val keys = requested?.split(',')?.map { it.trim() }?.filter { it.isNotEmpty() }.orEmpty()
            val unknown = keys.filterNot { it in known }
            require(unknown.isEmpty()) { "Неизвестные $what: ${unknown.joinToString()}" }
            return known.filter { it in keys }
        }
    }
}

object PeopleReport {
    const val PASSED = "passed"
    const val STARTED = "started"
    const val NOT_STARTED = "not_started"
    const val VISITED = "visited"
    const val ABSENT = "absent"

    val SHEETS = linkedMapOf(
        "summary" to "Сводка", "people" to "Список", "pharmacies" to "По аптекам", "cities" to "По городам", "networks" to "По юрлицам",
    )
    private val COURSE_GROUPS = listOf(
        ReportGroup(PASSED, "Прошли", "Прошёл"),
        ReportGroup(STARTED, "Начали, не закончили", "Начал, не закончил"),
        ReportGroup(NOT_STARTED, "Не начинали", "Не начинал"),
    )
    private val USAGE_GROUPS = listOf(
        ReportGroup(VISITED, "Заходили в кабинет", "Заходил"),
        ReportGroup(ABSENT, "Не заходили", "Не заходил"),
    )
    private val PERSON = listOf(
        ReportColumn("city", "Город", width = 18), ReportColumn("pharmacy", "Аптека", width = 46),
        ReportColumn("network", "Юрлицо", width = 22), ReportColumn("fio", "ФИО", width = 36),
        ReportColumn("id", "ID фармацевта", width = 42), ReportColumn("status", "Статус", width = 20),
    )
    private val COURSE_COLUMNS = PERSON + listOf(
        ReportColumn("progress", "Прогресс", ReportCell.PERCENT, 11),
        ReportColumn("lessons", "Уроков пройдено", ReportCell.NUMBER, 11),
        ReportColumn("lessonsTotal", "Уроков в курсе", ReportCell.NUMBER, 11),
        ReportColumn("started", "Когда начал", ReportCell.TIME, 18),
        ReportColumn("last", "Последнее занятие", ReportCell.TIME, 18),
        ReportColumn("completed", "Когда прошёл", ReportCell.TIME, 18),
        ReportColumn("score", "Балл", ReportCell.NUMBER, 9),
        ReportColumn("due", "Срок", ReportCell.TIME, 18),
        ReportColumn("certificate", "Номер сертификата", width = 24),
        ReportColumn("certificateLink", "Ссылка на сертификат", ReportCell.LINK, 60),
    )
    private val USAGE_COLUMNS = PERSON + listOf(
        ReportColumn("visitDays", "Дней с заходами", ReportCell.NUMBER, 12),
        ReportColumn("lastVisit", "Последний заход", ReportCell.TIME, 18),
        ReportColumn("coursesStarted", "Курсов начал", ReportCell.NUMBER, 12),
        ReportColumn("coursesPassed", "Курсов прошёл", ReportCell.NUMBER, 12),
        ReportColumn("saleDays", "Дней с продажами в ePharm", ReportCell.NUMBER, 14),
    )

    fun groups(kind: PeopleReportKind) = if (kind == PeopleReportKind.COURSE) COURSE_GROUPS else USAGE_GROUPS
    fun columns(kind: PeopleReportKind) = if (kind == PeopleReportKind.COURSE) COURSE_COLUMNS else USAGE_COLUMNS

    private val TEST_NAME = Regex("^\\s*\\[?\\s*(тест|демо|test|demo)(?=[\\s\\]_\\-0-9]|$)", RegexOption.IGNORE_CASE)

    /** The cards HQ tries courses with («Тест Петровакс 2», «[ДЕМО] Фармацевт ePharm», «Демо-доступ …»). */
    fun isTestName(name: String): Boolean = TEST_NAME.containsMatchIn(name)

    fun inPeriod(at: Instant?, from: LocalDate?, to: LocalDate?): Boolean {
        if (from == null && to == null) return true
        val day = at?.atZone(ALMATY)?.toLocalDate() ?: return false
        return (from == null || !day.isBefore(from)) && (to == null || !day.isAfter(to))
    }

    /**
     * [everybody] holds no excluded people. The base (assigned, pharmacists) never depends on the period; the
     * filters by city and network narrow every figure.
     */
    fun build(
        request: PeopleReportRequest, title: String, everybody: List<ReportPerson>, excluded: Int,
        daily: (Set<String>) -> List<ReportDayDto>, from: LocalDate?, to: LocalDate?, now: Instant,
    ): PeopleReportDto {
        val people = everybody.filter {
            (request.cities.isEmpty() || it.city in request.cities) && (request.networks.isEmpty() || it.network in request.networks)
        }
        val groups = groups(request.kind)
        val counts = groups.associate { group -> group.key to people.count { it.group == group.key } }
        val chosen = groups.filter { it.key in request.groups }
        val sheets = request.sheets.flatMap { key ->
            when (key) {
                "summary" -> listOf(summary(request, title, people, groups, excluded, from, to, now))
                "people" -> lists(request, people, chosen)
                "pharmacies" -> listOf(places(request, key, people, chosen, listOf("Город", "Аптека", "Юрлицо")) {
                    it.pharmacyId to listOf(it.city, it.pharmacy, it.network)
                })
                "cities" -> listOf(places(request, key, people, chosen, listOf("Город")) { it.city to listOf(it.city) })
                else -> listOf(places(request, key, people, chosen, listOf("Юрлицо")) { it.network to listOf(it.network) })
            }
        }
        return PeopleReportDto(
            title, now, people.size, counts, people.count { it.group == null }, excluded,
            daily(people.map { it.id }.toSet()),
            everybody.map { it.city }.distinct().sorted(), everybody.map { it.network }.distinct().sorted(), sheets,
        )
    }

    private fun lists(request: PeopleReportRequest, people: List<ReportPerson>, chosen: List<ReportGroup>): List<ReportSheetDto> {
        val columns = columns(request.kind).filter { it.key in request.columns }
        val order = compareBy<ReportPerson>({ it.city }, { it.pharmacy }, { it.fio }, { it.id })
        fun rows(group: ReportGroup) = people.filter { it.group == group.key }.sortedWith(order)
            .map { person -> columns.map { cell(person, it.key, group) } }
        return if (request.split && chosen.size > 1) {
            chosen.map { ReportSheetDto("people:${it.key}", it.name, columns, rows(it)) }
        } else {
            listOf(ReportSheetDto("people", if (chosen.size == 1) chosen[0].name else "Список", columns, chosen.flatMap(::rows)))
        }
    }

    private fun cell(person: ReportPerson, key: String, group: ReportGroup): Any? = when (key) {
        "city" -> person.city
        "pharmacy" -> person.pharmacy
        "network" -> person.network
        "fio" -> person.fio
        "id" -> person.id
        "status" -> group.status
        else -> person.values[key]
    }

    /** A place without anybody from the ticked groups is not a row: «только те, кто прошёл». */
    private fun places(
        request: PeopleReportRequest, key: String, people: List<ReportPerson>, chosen: List<ReportGroup>,
        labels: List<String>, of: (ReportPerson) -> Pair<String, List<String>>,
    ): ReportSheetDto {
        val lead = chosen.first().key
        val share = lead == PASSED || lead == VISITED
        val columns = labels.map { label -> PERSON.first { it.label == label } } +
            ReportColumn("people", if (request.kind == PeopleReportKind.COURSE) "Назначено" else "Фармацевтов", ReportCell.NUMBER, 14) +
            chosen.map { ReportColumn(it.key, it.name, ReportCell.NUMBER, 14) } +
            if (share) listOf(ReportColumn("share", if (lead == PASSED) "Доля прошедших" else "Доля заходивших", ReportCell.PERCENT, 14)) else emptyList()
        fun figures(some: List<ReportPerson>): List<Any?> {
            val counts = chosen.map { group -> some.count { it.group == group.key } }
            val part = if (some.isEmpty()) 0.0 else counts[0].toDouble() / some.size
            return listOf<Any?>(some.size) + counts + if (share) listOf(part) else emptyList()
        }
        val rows = people.groupBy { of(it).first }.values
            .filter { place -> place.any { person -> chosen.any { it.key == person.group } } }
            .map { place -> of(place.first()).second to place }
            .sortedWith(
                compareByDescending<Pair<List<String>, List<ReportPerson>>> { (_, place) -> place.count { it.group == lead } }
                    .thenBy { (names, _) -> names.joinToString(" ") },
            )
            .map { (names, place) -> names + figures(place) }
        val total = listOf<Any?>("Итого") + List(labels.size - 1) { "" } + figures(people)
        return ReportSheetDto(key, SHEETS.getValue(key), columns, rows, total)
    }

    private fun summary(
        request: PeopleReportRequest, title: String, people: List<ReportPerson>, groups: List<ReportGroup>, excluded: Int,
        from: LocalDate?, to: LocalDate?, now: Instant,
    ): ReportSheetDto {
        val course = request.kind == PeopleReportKind.COURSE
        val outside = people.count { it.group == null }
        val lines = listOfNotNull<List<Any?>>(
            listOf(if (course) "Курс" else "Отчёт", title),
            listOf("Период", period(from, to)),
            listOf("Данные на", "${now.atZone(ALMATY).format(STAMP)}, время Алматы"),
            listOf("Города", request.cities.sorted().joinToString()).takeIf { request.cities.isNotEmpty() },
            listOf("Юрлица", request.networks.sorted().joinToString()).takeIf { request.networks.isNotEmpty() },
            listOf(if (course) "Назначено фармацевтам" else "Фармацевтов в ePharm", people.size),
        ) + groups.map { group -> listOf<Any?>(group.name, people.count { it.group == group.key }) } + listOfNotNull<List<Any?>>(
            listOf<Any?>("Прошли или начали вне периода", outside).takeIf { outside > 0 },
            listOf<Any?>("Не считаем: тестовые и без аптеки", excluded).takeIf { excluded > 0 },
            listOf("Как считали", if (course) COURSE_RULE else USAGE_RULE),
        )
        return ReportSheetDto("summary", SHEETS.getValue("summary"),
            listOf(ReportColumn("what", "Что", width = 38), ReportColumn("value", "Значение", width = 90)), lines)
    }

    private const val COURSE_RULE = "Прошли: завершили курс в эти дни. Начали, не закончили: начали в эти дни и пока не завершили. " +
        "Не начинали: на сейчас, период на них не влияет"
    private const val USAGE_RULE = "Заходили: вошли в кабинет, открывали его страницы или проходили уроки в эти дни. " +
        "Дни с продажами: фармацевт пробил чек на кассе с ePharm"

    private fun period(from: LocalDate?, to: LocalDate?): String = when {
        from == null && to == null -> "За всё время"
        from == null -> "по ${to!!.format(DAY)}"
        to == null -> "с ${from.format(DAY)}"
        else -> "${from.format(DAY)} - ${to.format(DAY)}"
    }

    private val DAY = DateTimeFormatter.ofPattern("dd.MM.yyyy")
    private val STAMP = DateTimeFormatter.ofPattern("dd.MM.yyyy HH:mm")

    /** Dates are real Excel dates in Almaty time, shares are percents, so the file sorts and filters right. */
    fun render(report: PeopleReportDto): ByteArray =
        ReportWorkbook.render(report.sheets.map { ReportSheet(it.name, it.columns.map(ReportColumn::label), it.rows) }) { book ->
            val styles = Styles(book)
            report.sheets.forEach { source ->
                val sheet = book.getSheet(source.name)
                source.columns.forEachIndexed { index, column -> sheet.setColumnWidth(index, column.width * 256) }
                sheet.getRow(0).forEach { it.cellStyle = styles.header(it.cellStyle) }
                source.rows.forEachIndexed { rowIndex, values ->
                    source.columns.forEachIndexed { index, column ->
                        val cell = sheet.getRow(rowIndex + 1).getCell(index)
                        val value = values[index]
                        if (column.type == ReportCell.TIME && value is Instant) {
                            cell.setCellValue(LocalDateTime.ofInstant(value, ALMATY))
                            cell.cellStyle = styles.time
                        }
                        if (column.type == ReportCell.PERCENT && value is Number) cell.cellStyle = styles.percent
                    }
                }
                // After an empty row, outside the filter: sorting in Excel never moves it.
                source.total?.let { total ->
                    val row = sheet.createRow(source.rows.size + 2)
                    total.forEachIndexed { index, value ->
                        row.createCell(index).apply {
                            if (value is Number) setCellValue(value.toDouble()) else setCellValue(value?.toString().orEmpty())
                            cellStyle = if (source.columns[index].type == ReportCell.PERCENT) styles.totalPercent else styles.total
                        }
                    }
                }
            }
        }

    private class Styles(private val book: XSSFWorkbook) {
        private val format = book.createDataFormat()
        private var headerStyle: XSSFCellStyle? = null
        val time: XSSFCellStyle = book.createCellStyle().apply { dataFormat = format.getFormat("dd.mm.yyyy hh:mm") }
        val percent: XSSFCellStyle = book.createCellStyle().apply { dataFormat = format.getFormat("0.0%") }
        val total: XSSFCellStyle = book.createCellStyle().apply { bold() }
        val totalPercent: XSSFCellStyle = book.createCellStyle().apply { bold(); dataFormat = format.getFormat("0.0%") }

        fun header(base: org.apache.poi.ss.usermodel.CellStyle): XSSFCellStyle = headerStyle ?: book.createCellStyle().also {
            it.cloneStyleFrom(base)
            it.wrapText = true
            headerStyle = it
        }

        private fun XSSFCellStyle.bold() {
            setFont(book.createFont().apply { bold = true })
            fillForegroundColor = IndexedColors.LIGHT_CORNFLOWER_BLUE.index
            fillPattern = FillPatternType.SOLID_FOREGROUND
        }
    }
}
