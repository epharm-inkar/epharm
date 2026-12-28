package kz.epharm.kabinet

import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZonedDateTime
import java.util.UUID
import kz.epharm.dashboard.service.AnalyticsPeriod.Companion.ALMATY
import kz.epharm.helper.HelperPeopleDto
import kz.epharm.helper.HelperReports
import kz.epharm.helper.HelperRole
import kz.epharm.shared.error.AppException
import kz.epharm.shared.error.ErrorCode
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.http.HttpStatus
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional

/** When a message may go: quiet from 20:00 to 9:00 Almaty time, also for the urgent ones. */
object KabinetHours {
    private val FROM: LocalTime = LocalTime.of(9, 0)
    private val TO: LocalTime = LocalTime.of(20, 0)

    fun allowed(at: Instant): Boolean = at.atZone(ALMATY).toLocalTime().let { !it.isBefore(FROM) && it.isBefore(TO) }

    fun next(at: Instant): Instant {
        val local: ZonedDateTime = at.atZone(ALMATY)
        return when {
            allowed(at) -> at
            local.toLocalTime().isBefore(FROM) -> local.toLocalDate().atTime(FROM).atZone(ALMATY).toInstant()
            else -> local.toLocalDate().plusDays(1).atTime(FROM).atZone(ALMATY).toInstant()
        }
    }
}

data class KabinetDraft(val dedupe: String, val role: HelperRole, val scopeId: String, val kind: String, val text: String, val urgent: Boolean = false)

/**
 * Who is told what (the plan the owner approved, 28.12.2026): an urgent complaint goes to the manager and the division head at
 * once and to the director after 3 hours without anyone on it; any other to the manager, after a day to the division head,
 * after two to the director; reviews, tasks and the rest come in one message at nine in the morning. While nothing may leave
 * (the test mode) or the person has no phone, the message is written down as «held», so that the rules can be judged first.
 */
@Service
class KabinetNotices(
    private val jdbc: JdbcTemplate,
    private val settings: KabinetSettings,
    private val reports: HelperReports,
    private val complaints: KabinetComplaints,
    private val reviews: KabinetReviews,
    private val tasks: KabinetTasks,
    @Value("\${app.kabinet.jobs-enabled:true}") private val enabled: Boolean,
) {
    var clock: Clock = Clock.systemUTC()
    private val log = LoggerFactory.getLogger(javaClass)

    @Scheduled(initialDelayString = "PT5M", fixedDelayString = "PT5M")
    fun tick() {
        if (!enabled) return
        runCatching { run() }.onFailure { log.warn("kabinet: notices failed: {}", it.message) }
    }

    @Transactional
    fun run(): Int {
        val people = reports.people()
        return (complaintDrafts(people) + digests(people)).count(::write)
    }

    private fun complaintDrafts(people: HelperPeopleDto): List<KabinetDraft> {
        val from = jdbc.queryForObject("SELECT rules_from FROM kabinet_whatsapp WHERE id = 1", Timestamp::class.java)!!.toInstant()
        return complaints.list(reports.scope(HelperRole.director, null))
            .filter { it.signal.status != "resolved" && Instant.parse(it.signal.receivedAt).isAfter(from) }
            .flatMap { ladder(it, settings.home) }
            .filter { draft -> draft.role != HelperRole.manager || people.managers.any { it.name == draft.scopeId } }
    }

    /** One message in the morning, only to those who have something to do. */
    private fun digests(people: HelperPeopleDto): List<KabinetDraft> {
        val now = clock.instant().atZone(ALMATY)
        if (now.hour !in DIGEST_HOURS) return emptyList()
        val today = now.toLocalDate()
        val who = people.divisions.map { HelperRole.division to it.number.toString() } + people.managers.map { HelperRole.manager to it.name }
        // One read for everyone: ninety views a morning would each scan the same tables.
        val written = jdbc.queryForList("SELECT dedupe FROM kabinet_notices WHERE kind = 'digest' AND created_at > now() - interval '1 day'", String::class.java).toSet()
        return who.filter { (role, id) -> "digest:$today:$role:$id" !in written }.mapNotNull { (role, id) ->
            val scope = reports.scope(role, id)
            val live = tasks.list(scope).filter { !it.cancelled }
            val open = complaints.list(scope).filter { it.signal.status != "resolved" }
            digest(
                today, open.size, reviews.waiting(scope), live.count { it.late },
                live.filter { !it.late && it.accepted + it.waiting < it.total && it.dueOn <= today.plusDays(1).toString() },
                live.sumOf { it.waiting }, settings.home,
            )?.let { KabinetDraft("digest:$today:$role:$id", role, id, "digest", it) }
        }
    }

    /** A task given to managers or division heads themselves is told to them; how pharmacies hear of theirs is the next step (the till). */
    @Transactional
    fun taskGiven(task: KabinetTaskDto) {
        val term = KabinetTodo.day(task.dueOn)
        task.targets.orEmpty().forEach { t ->
            val (role, id) = when (task.executor) {
                "manager" -> HelperRole.manager to t.manager
                "division" -> HelperRole.division to t.title.removePrefix("Дивизион ").substringBefore(',')
                else -> return
            }
            write(KabinetDraft("task:${task.id}:$role:$id", role, id, "task", "Новое задание: ${task.title}\nСрок: $term\n\nОткрыть: ${settings.home}tasks/${task.id}"))
        }
    }

    private fun write(draft: KabinetDraft): Boolean {
        val phone = phone(draft.role, draft.scopeId)
        val status = if (settings.delivery && phone.isNotEmpty()) "queued" else "held"
        val now = clock.instant()
        return jdbc.update(
            """
            INSERT INTO kabinet_notices (id, dedupe, role, scope_id, kind, text, urgent, status, not_before, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (dedupe) DO NOTHING
            """.trimIndent(),
            UUID.randomUUID(), draft.dedupe.take(200), draft.role.name, draft.scopeId, draft.kind, draft.text, draft.urgent, status,
            Timestamp.from(KabinetHours.next(now)), Timestamp.from(now),
        ) > 0
    }

    // ── What the administrator sees ──

    @Transactional(readOnly = true)
    fun list(limit: Int): List<KabinetNoticeDto> {
        val titles = contacts().associate { (it.role.name to it.scopeId) to it.title }
        return jdbc.query("SELECT * FROM kabinet_notices ORDER BY created_at DESC, id LIMIT ?", { rs, _ -> row(rs, titles) }, limit.coerceIn(1, MAX_LIST))
    }

    @Transactional(readOnly = true)
    fun contacts(): List<KabinetContactDto> {
        val phones = jdbc.query("SELECT role, scope_id, phone FROM kabinet_contacts") { rs, _ -> (rs.getString(1) to rs.getString(2)) to rs.getString(3) }.toMap()
        val people = reports.people()
        fun phoneOf(role: HelperRole, id: String) = phones[role.name to id].orEmpty()
        return listOf(KabinetContactDto(HelperRole.director, "", "Директор сети", "вся сеть", phoneOf(HelperRole.director, ""))) +
            people.divisions.map {
                KabinetContactDto(HelperRole.division, it.number.toString(), it.director.ifBlank { "Дивизион ${it.number}" }, "дивизион ${it.number}", phoneOf(HelperRole.division, it.number.toString()))
            } + people.managers.map {
                KabinetContactDto(HelperRole.manager, it.name, it.name, "МАС, дивизион ${it.divisions.joinToString(", ")}", phoneOf(HelperRole.manager, it.name))
            }
    }

    @Transactional
    fun setPhone(request: KabinetPhoneRequest, actor: String): List<KabinetContactDto> {
        if (contacts().none { it.role == request.role && it.scopeId == request.scopeId }) {
            throw AppException(ErrorCode.NOT_FOUND, "Нет такого получателя", HttpStatus.NOT_FOUND)
        }
        val raw = request.phone?.trim().orEmpty()
        val phone = if (raw.isEmpty()) "" else normalize(raw)
            ?: throw AppException(ErrorCode.VALIDATION_FAILED, "Телефон в виде +7 701 123 45 67", HttpStatus.BAD_REQUEST)
        jdbc.update(
            """
            INSERT INTO kabinet_contacts (role, scope_id, phone, updated_by, updated_at) VALUES (?, ?, ?, ?, now())
            ON CONFLICT (role, scope_id) DO UPDATE SET phone = EXCLUDED.phone, updated_by = EXCLUDED.updated_by, updated_at = now()
            """.trimIndent(),
            request.role.name, request.scopeId, phone, actor.take(255),
        )
        return contacts()
    }

    @Transactional(readOnly = true)
    fun whatsapp(): KabinetWhatsappDto = jdbc.query("SELECT * FROM kabinet_whatsapp WHERE id = 1") { rs, _ ->
        val seen = rs.getTimestamp("seen_at")?.toInstant()
        val alive = seen != null && Duration.between(seen, clock.instant()) < SILENT
        val status = if (alive) rs.getString("status") else "absent"
        KabinetWhatsappDto(
            wanted = rs.getBoolean("wanted"), status = status, qr = rs.getString("qr").ifEmpty { null }.takeIf { status == "qr" },
            account = rs.getString("account"), detail = rs.getString("detail"), seenAt = seen?.toString(), sentToday = sentSince(startOfDay(), null),
        )
    }.first()

    @Transactional
    fun want(wanted: Boolean): KabinetWhatsappDto {
        jdbc.update("UPDATE kabinet_whatsapp SET wanted = ? WHERE id = 1", wanted)
        return whatsapp()
    }

    // ── The WhatsApp service ──

    @Transactional
    fun bridgeState(request: KabinetBridgeStateRequest): KabinetBridgeStateDto {
        val status = request.status.takeIf { it in STATES } ?: "error"
        jdbc.update(
            "UPDATE kabinet_whatsapp SET status = ?, qr = ?, account = COALESCE(?, account), detail = ?, seen_at = ? WHERE id = 1",
            status, if (status == "qr") request.qr.orEmpty().take(MAX_QR) else "", request.account?.take(32), request.detail.orEmpty().take(500),
            Timestamp.from(clock.instant()),
        )
        return KabinetBridgeStateDto(jdbc.queryForObject("SELECT wanted FROM kabinet_whatsapp WHERE id = 1", Boolean::class.java) == true, status)
    }

    /** The next message to send, or null: nothing in the quiet hours, a few a day to one person and in all. */
    @Transactional
    fun bridgeNext(): KabinetBridgeMessageDto? {
        val now = clock.instant()
        if (!settings.delivery || !KabinetHours.allowed(now) || sentSince(startOfDay(), null) >= PER_DAY) return null
        // A message the service took and never answered about is not sent twice: a person looks at it.
        jdbc.update("UPDATE kabinet_notices SET status = 'failed', error = 'Служба не подтвердила отправку' WHERE status = 'sending' AND sent_at < ?", Timestamp.from(now.minus(STUCK)))
        val rows = jdbc.query(
            "SELECT id, role, scope_id, text, urgent FROM kabinet_notices WHERE status = 'queued' AND not_before <= ? ORDER BY urgent DESC, created_at LIMIT 50 FOR UPDATE SKIP LOCKED",
            { rs, _ -> Waiting(rs.getObject("id", UUID::class.java), HelperRole.valueOf(rs.getString("role")), rs.getString("scope_id"), rs.getString("text"), rs.getBoolean("urgent")) },
            Timestamp.from(now),
        )
        for (row in rows) {
            val phone = phone(row.role, row.scopeId)
            if (phone.isEmpty()) {
                jdbc.update("UPDATE kabinet_notices SET status = 'held' WHERE id = ?", row.id)
                continue
            }
            if (!row.urgent && sentSince(startOfDay(), row.role.name to row.scopeId) >= PER_PERSON) continue
            jdbc.update("UPDATE kabinet_notices SET status = 'sending', sent_at = ? WHERE id = ?", Timestamp.from(now), row.id)
            return KabinetBridgeMessageDto(row.id.toString(), phone, row.text)
        }
        return null
    }

    @Transactional
    fun bridgeDone(request: KabinetBridgeDoneRequest) {
        val id = runCatching { UUID.fromString(request.id) }.getOrNull() ?: throw AppException(ErrorCode.VALIDATION_FAILED, "Нет такого сообщения")
        jdbc.update(
            "UPDATE kabinet_notices SET status = ?, sent_at = ?, error = ? WHERE id = ? AND status = 'sending'",
            if (request.ok) "sent" else "failed", Timestamp.from(clock.instant()), request.error.orEmpty().take(500), id,
        )
    }

    /** A complaint the site's bot passed on; the same id again changes only the words the customer added. */
    @Transactional
    fun bridgeComplaint(request: KabinetBridgeComplaintRequest) {
        val id = request.id?.trim().orEmpty()
        val text = request.text?.trim().orEmpty()
        val source = request.source?.takeIf { it in SOURCES } ?: "bot"
        if (!ID.matches(id) || text.isEmpty()) throw AppException(ErrorCode.VALIDATION_FAILED, "Нужны id и текст жалобы", HttpStatus.BAD_REQUEST)
        val at = request.receivedAt?.let { runCatching { KabinetReviews.time(it) }.getOrNull() } ?: Timestamp.from(clock.instant())
        jdbc.update(
            """
            INSERT INTO helper_signals (id, source, standardn_profile_id, place, received_at, topic, text) VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (id) DO UPDATE SET text = EXCLUDED.text, topic = EXCLUDED.topic, place = EXCLUDED.place,
                standardn_profile_id = COALESCE(EXCLUDED.standardn_profile_id, helper_signals.standardn_profile_id)
            """.trimIndent(),
            id, source, request.profileId, request.place?.trim().orEmpty().take(300), at, request.topic?.trim().orEmpty().take(80), text.take(4000),
        )
    }

    private data class Waiting(val id: UUID, val role: HelperRole, val scopeId: String, val text: String, val urgent: Boolean)

    private fun phone(role: HelperRole, id: String): String =
        jdbc.queryForList("SELECT phone FROM kabinet_contacts WHERE role = ? AND scope_id = ?", String::class.java, role.name, id).firstOrNull().orEmpty()

    private fun startOfDay(): Instant = LocalDate.now(clock.withZone(ALMATY)).atStartOfDay(ALMATY).toInstant()

    private fun sentSince(at: Instant, to: Pair<String, String>?): Int {
        val sql = "SELECT count(*) FROM kabinet_notices WHERE status IN ('sent', 'sending') AND sent_at >= ?"
        return (if (to == null) jdbc.queryForObject(sql, Int::class.java, Timestamp.from(at))
        else jdbc.queryForObject("$sql AND role = ? AND scope_id = ?", Int::class.java, Timestamp.from(at), to.first, to.second)) ?: 0
    }

    private fun row(rs: ResultSet, titles: Map<Pair<String, String>, String>) = KabinetNoticeDto(
        id = rs.getString("id"), to = titles[rs.getString("role") to rs.getString("scope_id")] ?: rs.getString("scope_id"), kind = rs.getString("kind"),
        text = rs.getString("text"), urgent = rs.getBoolean("urgent"), status = rs.getString("status"),
        createdAt = rs.getTimestamp("created_at").toInstant().toString(), notBefore = rs.getTimestamp("not_before").toInstant().toString(),
        sentAt = rs.getTimestamp("sent_at")?.toInstant()?.toString(), error = rs.getString("error"),
    )

    companion object {
        private val STATES = setOf("off", "starting", "qr", "connected", "error")
        private val SOURCES = setOf("site", "instagram", "bot")
        private val ID = Regex("[A-Za-z0-9_-]{3,40}")
        private val SILENT: Duration = Duration.ofMinutes(3)
        private val STUCK: Duration = Duration.ofMinutes(10)
        private val DIGEST_HOURS = 9..11
        private const val PER_PERSON = 3
        private const val PER_DAY = 200
        private const val MAX_LIST = 300
        private const val MAX_QR = 4000
        private const val URGENT_TO_DIRECTOR_H = 3L
        private const val TO_DIVISION_H = 24L
        private const val TO_DIRECTOR_H = 48L

        /** «8 701 123-45-67», «+7 701…», «701…» → 77011234567; null when it is no Kazakhstan mobile. */
        fun normalize(raw: String): String? {
            val digits = raw.filter(Char::isDigit)
            val full = when {
                digits.length == 11 && (digits[0] == '8' || digits[0] == '7') -> "7" + digits.drop(1)
                digits.length == 10 -> "7$digits"
                else -> return null
            }
            return full.takeIf { it[1] == '7' }
        }

        /** Whom a complaint has reached by now; each step is written once. */
        fun ladder(c: KabinetComplaintDto, home: String): List<KabinetDraft> {
            val place = listOfNotNull(c.signal.number?.let { "Аптека № $it" }, c.signal.place.ifBlank { null }).joinToString(", ").ifEmpty { "Аптека не указана" }
            val link = "Открыть: ${home}voice/${c.signal.id}"
            val body = "$place\n${c.signal.topic.ifBlank { "Жалоба" }}: ${c.signal.text.replace(Regex("\\s+"), " ").take(300)}"
            fun step(role: HelperRole, id: String, head: String) =
                KabinetDraft("complaint:${c.signal.id}:$role:$id", role, id, "complaint", "$head\n$body\n\n$link", c.urgent)
            val nobody = c.signal.status == "new"
            return buildList {
                if (c.manager.isNotEmpty()) add(step(HelperRole.manager, c.manager, if (c.urgent) "Срочная жалоба" else "Новая жалоба"))
                if (c.division != null) {
                    if (c.urgent || c.manager.isEmpty()) add(step(HelperRole.division, c.division.toString(), if (c.urgent) "Срочная жалоба" else "Новая жалоба"))
                    else if (c.hours >= TO_DIVISION_H) add(step(HelperRole.division, c.division.toString(), "Жалоба не закрыта больше суток"))
                }
                if (c.urgent && nobody && c.hours >= URGENT_TO_DIRECTOR_H) add(step(HelperRole.director, "", "Срочную жалобу никто не взял ${KabinetTodo.ago(c.hours)}"))
                else if (!c.urgent && c.hours >= TO_DIRECTOR_H) add(step(HelperRole.director, "", "Жалоба не закрыта больше двух суток"))
                else if (c.manager.isEmpty() && c.division == null) add(step(HelperRole.director, "", "Жалоба без аптеки"))
            }
        }

        fun digest(today: LocalDate, open: Int, bad: Int, late: Int, soon: List<KabinetTaskDto>, reports: Int, home: String): String? {
            val lines = listOfNotNull(
                if (open > 0) "Жалобы не закрыты: $open" else null,
                if (bad > 0) "Плохие отзывы в 2ГИС без ответа: $bad" else null,
                if (late > 0) "Просроченные задания: $late" else null,
                if (reports > 0) "Отчёты ждут проверки: $reports" else null,
            ) + soon.take(3).map { "Срок ${if (it.dueOn == today.toString()) "сегодня" else "завтра"}: ${it.title}, сдали ${it.accepted + it.waiting} из ${it.total}" }
            return if (lines.isEmpty()) null else "Доброе утро. На сегодня:\n" + lines.joinToString("\n") + "\n\nОткрыть: $home"
        }
    }
}
