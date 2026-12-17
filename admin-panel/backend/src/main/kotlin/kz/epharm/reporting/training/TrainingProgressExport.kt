package kz.epharm.reporting.training

import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

/**
 * The «Прохождение обучения» Excel (owner 17.12.2026): one readable row per assignment, the columns the admin ticks.
 * The full technical dump stays in assignments.xlsx; this one is for people who only want to see who passed what.
 */
object TrainingProgressExport {
    /** Column key -> header, in sheet order. FIO, the certificate link and the like are optional by the owner's wish. */
    val COLUMNS: Map<String, String> = linkedMapOf(
        "fio" to "ФИО",
        "pharmacy" to "Аптека",
        "city" to "Город",
        "program" to "Курс",
        "status" to "Статус",
        "progress" to "Прогресс, %",
        "score" to "Балл",
        "required" to "Обязательный",
        "due" to "Срок",
        "started" to "Начал",
        "completed" to "Завершил",
        "certificate" to "Номер сертификата",
        "certificateLink" to "Ссылка на сертификат",
    )
    val DEFAULT_COLUMNS = listOf("fio", "pharmacy", "city", "program", "status", "progress", "score", "due", "completed")

    private val STATUS = mapOf(
        "scheduled" to "Запланировано", "not_started" to "Не начато", "in_progress" to "В процессе",
        "waiting_online" to "Проходит онлайн", "waiting_test" to "Ждёт теста", "waiting_exam" to "Ждёт экзамена",
        "waiting_event_selection" to "Выбирает мероприятие", "waiting_offline" to "Ждёт очного занятия",
        "waiting_attendance" to "Ждёт отметки посещения", "waiting_review" to "На проверке",
        "retake_required" to "Нужна пересдача", "completed" to "Пройдено", "overdue" to "Просрочено",
        "paused" to "Приостановлено", "cancelled" to "Отменено",
    )
    private val ALMATY: ZoneId = ZoneId.of("Asia/Almaty")
    private val DATE: DateTimeFormatter = DateTimeFormatter.ofPattern("dd.MM.yyyy HH:mm")

    /** Unknown keys are refused; none given means the default set. Order follows the catalogue, not the request. */
    fun columns(requested: String?): List<String> {
        val keys = requested?.split(',')?.map { it.trim() }?.filter { it.isNotEmpty() }.orEmpty()
        if (keys.isEmpty()) return DEFAULT_COLUMNS
        val unknown = keys.filterNot { it in COLUMNS }
        require(unknown.isEmpty()) { "Неизвестные колонки: ${unknown.joinToString()}" }
        return COLUMNS.keys.filter { it in keys }
    }

    fun status(code: String?): String = code?.let { STATUS[it] ?: it }.orEmpty()

    fun time(value: Instant?): String = value?.atZone(ALMATY)?.format(DATE).orEmpty()

    fun certificateLink(baseUrl: String, qrToken: Any?): String =
        qrToken?.let { "${baseUrl.trimEnd('/')}/api/public/training/certificates/$it" }.orEmpty()
}
