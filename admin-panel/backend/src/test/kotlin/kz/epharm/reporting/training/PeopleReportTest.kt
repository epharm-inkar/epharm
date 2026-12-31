package kz.epharm.reporting.training

import java.io.ByteArrayInputStream
import java.time.Instant
import java.time.LocalDate
import org.apache.poi.ss.usermodel.DateUtil
import org.apache.poi.xssf.usermodel.XSSFWorkbook
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test

class PeopleReportTest {
    private val now = Instant.parse("2026-12-22T12:00:00Z")

    private fun person(id: String, city: String, pharmacy: String, group: String?, vararg values: Pair<String, Any?>) =
        ReportPerson(id, "Фармацевт $id", city, "p-$pharmacy", pharmacy, "JNK-фарм", group, mapOf(*values))

    private val people = listOf(
        person("a", "Алматы", "Абая 1", PeopleReport.PASSED, "completed" to Instant.parse("2026-12-20T19:30:00Z"), "score" to 95),
        person("b", "Алматы", "Абая 1", PeopleReport.STARTED, "progress" to 0.4),
        person("c", "Астана", "Кенесары 2", PeopleReport.PASSED, "score" to 80),
        person("d", "Астана", "Кенесары 2", PeopleReport.NOT_STARTED),
        person("e", "Астана", "Сарыарка 3", PeopleReport.NOT_STARTED),
        person("f", "Семей", "Шакарима 4", null),
    )

    private fun request(
        groups: String = "passed", columns: String = "city,pharmacy,completed", sheets: String = "people,pharmacies,cities",
        split: Boolean = false, cities: List<String> = emptyList(),
    ) = PeopleReportRequest.of("course", groups, columns, sheets, split, cities, null)

    private fun build(request: PeopleReportRequest) =
        PeopleReport.build(request, "Петровакс", people, 2, { emptyList() }, LocalDate.of(2026, 12, 15), LocalDate.of(2026, 12, 21), now)

    @Test
    fun `the list holds only the ticked group and the ticked columns`() {
        val report = build(request())
        val list = report.sheets.first { it.key == "people" }
        assertThat(list.name).isEqualTo("Прошли")
        assertThat(list.columns.map { it.key }).containsExactly("city", "pharmacy", "completed")
        assertThat(list.rows.map { it.take(2) }).containsExactly(listOf("Алматы", "Абая 1"), listOf("Астана", "Кенесары 2"))
        assertThat(report.counts).isEqualTo(mapOf("passed" to 2, "started" to 1, "not_started" to 2))
        assertThat(report.people).isEqualTo(6)
        assertThat(report.outsidePeriod).isEqualTo(1)
    }

    @Test
    fun `places without anybody ticked are not rows, and the total covers everybody assigned`() {
        val pharmacies = build(request()).sheets.first { it.key == "pharmacies" }
        assertThat(pharmacies.rows).containsExactly(
            listOf("Алматы", "Абая 1", "JNK-фарм", 2, 1, 0.5), listOf("Астана", "Кенесары 2", "JNK-фарм", 2, 1, 0.5),
        )
        assertThat(pharmacies.total).isEqualTo(listOf("Итого", "", "", 6, 2, 2.0 / 6))
    }

    @Test
    fun `each group can take its own sheet and a city narrows every figure`() {
        val report = build(request(groups = "passed,started,not_started", split = true, cities = listOf("Астана")))
        assertThat(report.people).isEqualTo(3)
        assertThat(report.counts).isEqualTo(mapOf("passed" to 1, "started" to 0, "not_started" to 2))
        assertThat(report.sheets.map { it.name }).containsExactly("Прошли", "Начали, не закончили", "Не начинали", "По аптекам", "По городам")
        assertThat(report.cities).containsExactly("Алматы", "Астана", "Семей")
    }

    private val led = listOf(
        people[0].copy(division = 1, director = "Глава Один", manager = "Первая А. А."),
        people[1].copy(division = 1, director = "Глава Один", manager = "Первая А. А."),
        people[2].copy(division = 10, director = "Глава Десять", manager = "Вторая Б. Б."),
        // A slip of the table: another head in the same division does not split it.
        people[3].copy(division = 10, director = "Глава Десять", manager = "Вторая Б. Б."),
        people[4].copy(division = 10, director = "Чужая Глава", manager = "Третья В. В."),
        people[5],
    )

    private fun led(columns: String, sheets: String, groups: String = "passed", divisions: List<String>? = null, managers: List<String>? = null) =
        PeopleReport.build(PeopleReportRequest.of("course", groups, columns, sheets, false, null, null, divisions, managers),
            "Петровакс", led, 0, { emptyList() }, null, null, now)

    @Test
    fun `divisions and managers are rows even with nobody passed, and name their head`() {
        val report = led("city", "divisions,managers")
        val (divisions, managers) = report.sheets
        assertThat(divisions.columns.map { it.key }).containsExactly("division", "director", "city", "pharmacies", "people", "passed", "share")
        assertThat(divisions.rows).containsExactly(
            listOf(1, "Глава Один", "Алматы", 1, 2, 1, 0.5), listOf(10, "Глава Десять", "Астана", 2, 3, 1, 1.0 / 3),
            listOf(null, "Дивизион не указан", "Семей", 1, 1, 0, 0.0),
        )
        assertThat(divisions.total).isEqualTo(listOf("Итого", "", "", 4, 6, 2, 2.0 / 6))
        assertThat(managers.rows.map { it.take(5) }).containsExactly(
            listOf("Вторая Б. Б.", "Глава Десять", "Астана", 1, 2), listOf("Первая А. А.", "Глава Один", "Алматы", 1, 2),
            listOf("МАС не указан", "Дивизион не указан", "Семей", 1, 1), listOf("Третья В. В.", "Чужая Глава", "Астана", 1, 1),
        )
        assertThat(report.divisions).containsExactly(
            ReportDivisionDto(1, "Глава Один"), ReportDivisionDto(10, "Глава Десять"), ReportDivisionDto(0, "Дивизион не указан"))
        assertThat(report.managers.map { it.name }).containsExactly("Вторая Б. Б.", "Первая А. А.", "Третья В. В.", "МАС не указан")
    }

    @Test
    fun `a head of several cities has them all, the one with most pharmacies first, wrapped in the file`() {
        val wide = led.map { it.copy(division = 1, director = "Глава Один", manager = "Первая А. А.") }
        val report = PeopleReport.build(PeopleReportRequest.of("course", "passed", "", "managers", false, null, null),
            "Петровакс", wide, 0, { emptyList() }, null, null, now)
        assertThat(report.sheets[0].rows.single().take(4)).isEqualTo(listOf("Первая А. А.", "Глава Один", "Астана, Алматы, Семей", 4))
        XSSFWorkbook(ByteArrayInputStream(PeopleReport.render(report))).use { book ->
            val sheet = book.getSheet("По МАС")
            assertThat(sheet.getRow(0).map { it.stringCellValue }.take(3)).containsExactly("МАС", "Дивизионер (ДД)", "Города")
            assertThat(sheet.getRow(1).getCell(2).cellStyle.wrapText).isTrue()
        }
    }

    @Test
    fun `a division or a manager narrows every figure`() {
        val one = led("fio", "people,cities", "passed,not_started", divisions = listOf("10"))
        assertThat(one.people).isEqualTo(3)
        assertThat(one.counts["passed"]).isEqualTo(1)
        assertThat(one.divisions).hasSize(3)
        assertThat(led("fio", "people", divisions = listOf("10"), managers = listOf("Третья В. В.")).people).isEqualTo(1)
        assertThat(led("fio", "people", divisions = listOf("0")).people).isEqualTo(1)
        assertThatThrownBy { led("fio", "people", divisions = listOf("десять")) }.hasMessageContaining("десять")
    }

    @Test
    fun `heads stand by a pharmacy only when their columns are ticked`() {
        assertThat(led("city", "pharmacies").sheets[0].columns.map { it.key }.take(3)).containsExactly("city", "pharmacy", "network")
        val named = led("division,manager,fio", "people,pharmacies", "passed,not_started")
        assertThat(named.sheets[1].rows[0].take(3)).isEqualTo(listOf(1, "Первая А. А.", "Алматы"))
        assertThat(named.sheets[0].rows.map { it[0] }).containsExactly(1, 10, 10, 10)
    }

    @Test
    fun `an unknown key or an empty choice is refused`() {
        assertThatThrownBy { request(columns = "city,iin") }.hasMessageContaining("iin")
        assertThatThrownBy { request(groups = "") }.hasMessageContaining("кто попадёт")
        assertThatThrownBy { request(sheets = "") }.hasMessageContaining("лист")
        assertThatThrownBy { request(columns = "") }.hasMessageContaining("колонк")
        assertThat(request(columns = "", sheets = "cities").columns).isEmpty()
    }

    @Test
    fun `the period counts whole Almaty days`() {
        val day = LocalDate.of(2026, 12, 21)
        assertThat(PeopleReport.inPeriod(Instant.parse("2026-12-20T19:00:00Z"), day, day)).isTrue()
        assertThat(PeopleReport.inPeriod(Instant.parse("2026-12-20T18:59:59Z"), day, day)).isFalse()
        assertThat(PeopleReport.inPeriod(Instant.parse("2026-12-21T19:00:00Z"), day, day)).isFalse()
        assertThat(PeopleReport.inPeriod(null, day, null)).isFalse()
        assertThat(PeopleReport.inPeriod(null, null, null)).isTrue()
    }

    @Test
    fun `only cards named as tests are tests`() {
        assertThat(listOf("Тест Петровакс 2", "[ДЕМО] Фармацевт ePharm", "[ТЕСТ] Фармацевт LMS", "Демо-доступ Петровакс", "test"))
            .allMatch(PeopleReport::isTestName)
        assertThat(listOf("Тестова Анна", "Демонова Ирина", "Ахметова Тест", "Testov Ivan")).noneMatch(PeopleReport::isTestName)
    }

    @Test
    fun `the file has real dates and percents and the same rows`() {
        val report = build(request())
        XSSFWorkbook(ByteArrayInputStream(PeopleReport.render(report))).use { book ->
            assertThat((0 until book.numberOfSheets).map(book::getSheetName)).containsExactly("Прошли", "По аптекам", "По городам")
            val list = book.getSheetAt(0)
            assertThat(list.lastRowNum).isEqualTo(2)
            assertThat(DateUtil.isCellDateFormatted(list.getRow(1).getCell(2))).isTrue()
            assertThat(list.getRow(1).getCell(2).localDateTimeCellValue.toString()).isEqualTo("2026-12-21T00:30")
            val places = book.getSheetAt(1)
            assertThat(places.getRow(1).getCell(5).cellStyle.dataFormatString).isEqualTo("0.0%")
            assertThat(places.getRow(4).getCell(0).stringCellValue).isEqualTo("Итого")
            assertThat(places.getRow(4).getCell(3).numericCellValue).isEqualTo(6.0)
        }
    }
}
