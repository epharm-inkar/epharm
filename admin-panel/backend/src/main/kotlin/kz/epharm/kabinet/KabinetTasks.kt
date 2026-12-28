package kz.epharm.kabinet

import com.fasterxml.jackson.core.type.TypeReference
import com.fasterxml.jackson.databind.ObjectMapper
import java.security.SecureRandom
import java.sql.Date
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Clock
import java.time.LocalDate
import java.util.UUID
import kz.epharm.dashboard.service.AnalyticsPeriod.Companion.ALMATY
import kz.epharm.helper.HelperDirectory
import kz.epharm.helper.HelperPlace
import kz.epharm.helper.HelperRole
import kz.epharm.helper.HelperScope
import kz.epharm.shared.error.AppException
import kz.epharm.shared.error.ErrorCode
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.http.HttpStatus
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional

/** One line of a task: a pharmacy, a pharmacist by name, a manager or a division head. */
data class KabinetReceiver(val profileId: Long?, val manager: String, val division: Int?, val title: String, val pharmacist: String? = null)

/**
 * Tasks («задания») for pharmacies, managers and division heads: who gets one, who did it, a report with a photo that is
 * accepted or returned. A task is seen by everyone whose pharmacies or people are among its receivers.
 */
@Service
class KabinetTasks(private val jdbc: JdbcTemplate, private val json: ObjectMapper, private val directory: HelperDirectory, private val settings: KabinetSettings, private val staff: KabinetStaff) {
    var clock: Clock = Clock.systemUTC()
    private val random = SecureRandom()

    private data class Target(
        val id: UUID, val taskId: UUID, val profileId: Long?, val manager: String, val division: Int?, val title: String, val token: String,
        val status: String, val comment: String, val photos: List<String>, val doneBy: String, val doneAt: String?, val note: String, val by: String,
        val pharmacist: String?,
    ) {
        /** «Имя Фамилия, № 12, Астана»: the name of a personal task. */
        val person: String get() = if (pharmacist == null) "" else title.substringBefore(", №")
    }

    @Transactional(readOnly = true)
    fun preview(scope: HelperScope, request: KabinetTaskRequest): KabinetTaskPreviewDto {
        val receivers = receivers(executor(request.executor), scope, request.audience)
        return KabinetTaskPreviewDto(receivers.size, pick(directory.places(), scope, request.audience).size, receivers.take(PREVIEW).map { it.title })
    }

    @Transactional
    fun create(scope: HelperScope, request: KabinetTaskRequest, actor: String): KabinetTaskDto {
        val title = request.title?.trim().orEmpty()
        val body = request.body?.trim().orEmpty()
        if (title.length !in 3..MAX_TITLE) invalid("Название: от 3 до $MAX_TITLE знаков")
        if (body.length > MAX_BODY) invalid("Описание не длиннее $MAX_BODY знаков")
        val executor = executor(request.executor)
        // Work is given to the people below, not above.
        val below = when (scope.dto.role) {
            HelperRole.director -> EXECUTORS
            HelperRole.division -> setOf("pharmacy", "pharmacist", "manager")
            else -> setOf("pharmacy", "pharmacist")
        }
        if (executor !in below) invalid("Такое задание даёт руководитель выше")
        val due = runCatching { LocalDate.parse(request.dueOn.orEmpty()) }.getOrNull() ?: invalid("Укажите срок")
        val today = LocalDate.now(clock.withZone(ALMATY))
        if (due.isBefore(today) || due.isAfter(today.plusYears(1))) invalid("Срок: от сегодняшнего дня до года вперёд")
        val repeat = request.repeat?.ifBlank { null } ?: "none"
        if (repeat !in REPEATS) invalid("Повтор: нет, каждую неделю или каждый месяц")
        val signal = request.signalId?.ifBlank { null }
        if (signal != null && jdbc.queryForObject("SELECT count(*) FROM helper_signals WHERE id = ?", Int::class.java, signal) == 0) invalid("Нет такой жалобы")
        val receivers = receivers(executor, scope, request.audience)
        if (receivers.isEmpty()) invalid("Выберите, кому задание")
        // A repeated task is given to the same people: the part of the network of its author is kept with the choice.
        val audience = json.writeValueAsString(
            mapOf("role" to scope.dto.role.name, "id" to scope.dto.id, "choice" to request.audience),
        )
        val id = insert(title, body, executor, audience, due, repeat, request.photo, signal, null, actor, scope.dto.title, receivers)
        return get(scope, id, links = false)
    }

    @Transactional(readOnly = true)
    fun list(scope: HelperScope): List<KabinetTaskDto> {
        val seen = seen(scope)
        val targets = targets(null).filter(seen).groupBy { it.taskId }
        return jdbc.query("SELECT * FROM kabinet_tasks ORDER BY (cancelled_at IS NOT NULL), due_on DESC, created_at DESC LIMIT $LIMIT") { rs, _ -> uuid(rs, "id") to dto(rs, targets[uuid(rs, "id")].orEmpty(), null) }
            .filter { (id, _) -> id in targets }.map { it.second }
    }

    /** Open and late tasks of each pharmacy of the view. */
    @Transactional(readOnly = true)
    fun load(scope: HelperScope): Map<Long, Pair<Int, Int>> = jdbc.query(
        """
        SELECT t.standardn_profile_id AS p, count(DISTINCT k.id) AS n, count(DISTINCT k.id) FILTER (WHERE k.due_on < ?) AS late
          FROM kabinet_task_targets t JOIN kabinet_tasks k ON k.id = t.task_id
         WHERE k.cancelled_at IS NULL AND t.standardn_profile_id IS NOT NULL AND t.status IN ('new', 'returned')
         GROUP BY 1
        """.trimIndent(),
        { rs, _ -> rs.getLong("p") to (rs.getInt("n") to rs.getInt("late")) },
        Date.valueOf(LocalDate.now(clock.withZone(ALMATY))),
    ).filter { scope.contains(it.first) }.toMap()

    /** Open and late tasks given to a pharmacist by name. */
    @Transactional(readOnly = true)
    fun personalLoad(): Map<String, Pair<Int, Int>> = jdbc.query(
        """
        SELECT t.pharmacist_id AS p, count(*) AS n, count(*) FILTER (WHERE k.due_on < ?) AS late
          FROM kabinet_task_targets t JOIN kabinet_tasks k ON k.id = t.task_id
         WHERE k.cancelled_at IS NULL AND t.pharmacist_id IS NOT NULL AND t.status IN ('new', 'returned')
         GROUP BY 1
        """.trimIndent(),
        { rs, _ -> rs.getString("p") to (rs.getInt("n") to rs.getInt("late")) },
        Date.valueOf(LocalDate.now(clock.withZone(ALMATY))),
    ).toMap()

    private fun receivers(executor: String, scope: HelperScope, choice: KabinetAudience): List<KabinetReceiver> {
        val places = directory.places()
        if (executor != "pharmacist") return receivers(executor, pick(places, scope, choice))
        return people(staff.all(), places, scope, choice)
    }

    @Transactional(readOnly = true)
    fun get(scope: HelperScope, id: UUID, links: Boolean): KabinetTaskDto {
        val mine = targets(id).filter(seen(scope))
        if (mine.isEmpty()) notFound()
        return jdbc.query("SELECT * FROM kabinet_tasks WHERE id = ?", { rs, _ -> dto(rs, mine, links) }, id).firstOrNull() ?: notFound()
    }

    @Transactional
    fun review(scope: HelperScope, id: UUID, targetId: UUID, request: KabinetReviewTargetRequest, actor: String): KabinetTaskDto {
        val target = targets(id).filter(seen(scope)).firstOrNull { it.id == targetId } ?: notFound()
        // Nobody accepts their own report: a manager's is checked by the division head or the director.
        val executor = jdbc.queryForObject("SELECT executor FROM kabinet_tasks WHERE id = ?", String::class.java, id)
        if (scope.dto.role != HelperRole.pharmacy && scope.dto.role.name == executor) {
            throw AppException(ErrorCode.FORBIDDEN, "Этот отчёт проверяет руководитель", HttpStatus.FORBIDDEN)
        }
        val note = request.note?.trim().orEmpty().take(MAX_NOTE)
        if (!request.accept && note.isEmpty()) invalid("Напишите, что переделать")
        val changed = jdbc.update(
            "UPDATE kabinet_task_targets SET status = ?, review_note = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ? AND status = 'sent'",
            if (request.accept) "accepted" else "returned", note, actor.take(255), Timestamp.from(clock.instant()), target.id,
        )
        if (changed == 0) throw AppException(ErrorCode.CONFLICT, "Отчёт уже проверен или ещё не прислан", HttpStatus.CONFLICT)
        return get(scope, id, links = false)
    }

    /** Only who sees every receiver may call the whole task off. */
    @Transactional
    fun cancel(scope: HelperScope, id: UUID, actor: String) {
        val all = targets(id)
        if (all.isEmpty()) notFound()
        if (!all.all(seen(scope))) throw AppException(ErrorCode.FORBIDDEN, "Задание дано не только вашим аптекам", HttpStatus.FORBIDDEN)
        jdbc.update(
            "UPDATE kabinet_tasks SET cancelled_at = ?, cancelled_by = ?, repeat = 'none' WHERE id = ? AND cancelled_at IS NULL",
            Timestamp.from(clock.instant()), actor.take(255), id,
        )
    }

    // ── The page of the receiver, by the link ──

    @Transactional(readOnly = true)
    fun page(token: String): KabinetReportPageDto {
        val target = byToken(token)
        return jdbc.query("SELECT * FROM kabinet_tasks WHERE id = ?", { rs, _ ->
            KabinetReportPageDto(
                rs.getString("title"), rs.getString("body"), target.title, target.person, rs.getDate("due_on").toLocalDate().toString(), rs.getBoolean("photo"),
                target.status, rs.getTimestamp("cancelled_at") != null, target.comment, target.photos, target.doneBy, target.note,
            )
        }, target.taskId).first()
    }

    /** Checks before the picture is stored: the task is open and has room for one more. */
    @Transactional(readOnly = true)
    fun requireOpen(token: String, forPhoto: Boolean) {
        val target = byToken(token)
        val cancelled = jdbc.queryForObject("SELECT cancelled_at IS NOT NULL FROM kabinet_tasks WHERE id = ?", Boolean::class.java, target.taskId)
        if (cancelled == true) throw AppException(ErrorCode.CONFLICT, "Задание отменили", HttpStatus.CONFLICT)
        if (target.status !in OPEN) throw AppException(ErrorCode.CONFLICT, "Отчёт уже отправлен", HttpStatus.CONFLICT)
        if (forPhoto && target.photos.size >= MAX_PHOTOS) invalid("Не больше $MAX_PHOTOS фото")
    }

    @Transactional
    fun addPhoto(token: String, url: String): KabinetReportPageDto {
        val changed = jdbc.update(
            "UPDATE kabinet_task_targets SET photos = photos || CAST(? AS jsonb) WHERE token = ? AND status IN ('new', 'returned') AND jsonb_array_length(photos) < $MAX_PHOTOS",
            json.writeValueAsString(listOf(url)), token,
        )
        if (changed == 0) invalid("Не больше $MAX_PHOTOS фото")
        return page(token)
    }

    /** Returns the address of the removed picture. */
    @Transactional
    fun dropPhoto(token: String, index: Int): String {
        requireOpen(token, forPhoto = false)
        val target = byToken(token)
        val url = target.photos.getOrNull(index) ?: notFound()
        jdbc.update("UPDATE kabinet_task_targets SET photos = CAST(? AS jsonb) WHERE id = ?", json.writeValueAsString(target.photos - url), target.id)
        return url
    }

    @Transactional
    fun report(token: String, request: KabinetReportRequest): KabinetReportPageDto {
        requireOpen(token, forPhoto = false)
        val target = byToken(token)
        val who = request.doneBy?.trim().orEmpty().take(MAX_NAME)
        if (who.length < 2) invalid("Напишите, кто выполнил")
        val photo = jdbc.queryForObject("SELECT photo FROM kabinet_tasks WHERE id = ?", Boolean::class.java, target.taskId) == true
        if (photo && target.photos.isEmpty()) invalid("К этому заданию нужно фото")
        jdbc.update(
            "UPDATE kabinet_task_targets SET status = 'sent', comment = ?, done_by = ?, done_at = ? WHERE id = ? AND status IN ('new', 'returned')",
            request.comment?.trim().orEmpty().take(MAX_NOTE), who, Timestamp.from(clock.instant()), target.id,
        )
        return page(token)
    }

    // ── Repeats ──

    /** A repeated task whose term has passed gets its next copy, once, for the people who are in place by then. */
    @Transactional
    fun repeatDue(scopeOf: (HelperRole, String?) -> HelperScope): Int {
        val today = LocalDate.now(clock.withZone(ALMATY))
        var made = 0
        jdbc.query("SELECT * FROM kabinet_tasks WHERE repeat <> 'none' AND NOT repeated AND cancelled_at IS NULL AND due_on < ? FOR UPDATE SKIP LOCKED", { rs, _ ->
            val audience = json.readTree(rs.getString("audience"))
            Repeat(
                uuid(rs, "id"), rs.getString("title"), rs.getString("body"), rs.getString("executor"), rs.getString("audience"),
                rs.getDate("due_on").toLocalDate(), rs.getString("repeat"), rs.getBoolean("photo"), rs.getString("created_by"), rs.getString("created_as"),
                HelperRole.valueOf(audience.path("role").asText("director")), audience.path("id").asText("").ifEmpty { null }.takeIf { !audience.path("id").isNull },
                json.treeToValue(audience.path("choice"), KabinetAudience::class.java) ?: KabinetAudience(),
            )
        }, Date.valueOf(today)).forEach { old ->
            jdbc.update("UPDATE kabinet_tasks SET repeated = true WHERE id = ?", old.id)
            val scope = runCatching { scopeOf(old.role, old.scopeId) }.getOrNull() ?: return@forEach
            val receivers = receivers(old.executor, scope, old.choice)
            if (receivers.isEmpty()) return@forEach
            insert(old.title, old.body, old.executor, old.audience, next(old.due, old.repeat, today), old.repeat, old.photo, null, old.id, old.by, old.byAs, receivers)
            made += 1
        }
        return made
    }

    private data class Repeat(
        val id: UUID, val title: String, val body: String, val executor: String, val audience: String, val due: LocalDate, val repeat: String,
        val photo: Boolean, val by: String, val byAs: String, val role: HelperRole, val scopeId: String?, val choice: KabinetAudience,
    )

    private fun insert(
        title: String, body: String, executor: String, audience: String, due: LocalDate, repeat: String, photo: Boolean, signal: String?,
        previous: UUID?, actor: String, actorAs: String, receivers: List<KabinetReceiver>,
    ): UUID {
        val id = UUID.randomUUID()
        jdbc.update(
            """
            INSERT INTO kabinet_tasks (id, title, body, executor, audience, due_on, repeat, photo, signal_id, previous_id, created_by, created_as, created_at)
            VALUES (?, ?, ?, ?, CAST(? AS jsonb), ?, ?, ?, ?, ?, ?, ?, ?)
            """.trimIndent(),
            id, title, body, executor, audience, Date.valueOf(due), repeat, photo, signal, previous, actor.take(255), actorAs.take(255), Timestamp.from(clock.instant()),
        )
        jdbc.batchUpdate(
            "INSERT INTO kabinet_task_targets (id, task_id, standardn_profile_id, manager, division, title, token, pharmacist_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            receivers.map { arrayOf<Any?>(UUID.randomUUID(), id, it.profileId, it.manager, it.division, it.title.take(255), KabinetAccess.secret(random), it.pharmacist) },
        )
        return id
    }

    private fun targets(task: UUID?): List<Target> {
        val sql = "SELECT * FROM kabinet_task_targets ${if (task == null) "" else "WHERE task_id = ?"} ORDER BY standardn_profile_id NULLS LAST, title"
        return if (task == null) jdbc.query(sql) { rs, _ -> target(rs) } else jdbc.query(sql, { rs, _ -> target(rs) }, task)
    }

    private fun byToken(token: String): Target =
        jdbc.query("SELECT * FROM kabinet_task_targets WHERE token = ?", { rs, _ -> target(rs) }, token).firstOrNull() ?: notFound()

    private fun target(rs: ResultSet) = Target(
        uuid(rs, "id"), uuid(rs, "task_id"), number(rs, "standardn_profile_id")?.toLong(), rs.getString("manager"), number(rs, "division")?.toInt(),
        rs.getString("title"), rs.getString("token"), rs.getString("status"), rs.getString("comment"), json.readValue(rs.getString("photos"), STRINGS),
        rs.getString("done_by"), rs.getTimestamp("done_at")?.toInstant()?.toString(), rs.getString("review_note"), rs.getString("reviewed_by"),
        rs.getString("pharmacist_id"),
    )

    /** [links] null leaves the receivers out. */
    private fun dto(rs: ResultSet, targets: List<Target>, links: Boolean?): KabinetTaskDto {
        val due = rs.getDate("due_on").toLocalDate()
        val cancelled = rs.getTimestamp("cancelled_at") != null
        val open = targets.count { it.status in OPEN }
        return KabinetTaskDto(
            id = rs.getString("id"), title = rs.getString("title"), body = rs.getString("body"), executor = rs.getString("executor"),
            dueOn = due.toString(), repeat = rs.getString("repeat"), photo = rs.getBoolean("photo"), signalId = rs.getString("signal_id"),
            createdBy = rs.getString("created_by"), createdAs = rs.getString("created_as"),
            createdAt = rs.getTimestamp("created_at").toInstant().toString(), cancelled = cancelled,
            late = !cancelled && open > 0 && due.isBefore(LocalDate.now(clock.withZone(ALMATY))),
            total = targets.size, accepted = targets.count { it.status == "accepted" }, waiting = targets.count { it.status == "sent" },
            targets = links?.let { withLinks ->
                targets.map {
                    KabinetTargetDto(
                        it.id.toString(), it.title, it.profileId, it.manager, it.status, it.comment, it.photos, it.doneBy, it.doneAt, it.note, it.by,
                        if (withLinks) "${settings.home}t/${it.token}" else null,
                    )
                }
            },
        )
    }

    private fun seen(scope: HelperScope): (Target) -> Boolean {
        if (scope.profiles == null) return { true }
        val places = directory.places().filter { it.profileId in scope.profiles }
        val managers = places.map { it.manager }.filter { it.isNotEmpty() }.toSet()
        val division = if (scope.dto.role == HelperRole.division) scope.dto.id?.toIntOrNull() else null
        return { t ->
            when {
                t.profileId != null -> t.profileId in scope.profiles
                t.division != null && t.manager.isEmpty() -> t.division == division
                scope.dto.role == HelperRole.manager -> t.manager == scope.dto.id
                scope.dto.role == HelperRole.division -> t.manager in managers
                else -> false
            }
        }
    }

    companion object {
        private val EXECUTORS = setOf("pharmacy", "pharmacist", "manager", "division")
        private val REPEATS = setOf("none", "weekly", "monthly")
        private val OPEN = setOf("new", "returned")
        private val STRINGS = object : TypeReference<List<String>>() {}
        const val MAX_PHOTOS = 6
        private const val MAX_TITLE = 160
        private const val MAX_BODY = 4000
        private const val MAX_NOTE = 1000
        private const val MAX_NAME = 120
        private const val PREVIEW = 6
        private const val LIMIT = 300

        private fun executor(raw: String?): String = raw?.takeIf { it in EXECUTORS } ?: invalid("Выберите, кто выполняет")

        /** The chosen pharmacies of the view: kinds of choice add up, no choice at all is the whole view. */
        fun pick(places: List<HelperPlace>, scope: HelperScope, choice: KabinetAudience): List<HelperPlace> {
            val mine = places.filter { scope.contains(it.profileId) && (it.division != null || it.manager.isNotEmpty()) }
            if (choice.pharmacists.isNotEmpty() && choice.pharmacies.isEmpty() && choice.managers.isEmpty() && choice.cities.isEmpty() && choice.divisions.isEmpty()) return emptyList()
            val empty = choice.divisions.isEmpty() && choice.managers.isEmpty() && choice.cities.isEmpty() && choice.pharmacies.isEmpty()
            if (empty) return mine
            val pharmacies = choice.pharmacies.toSet()
            return mine.filter {
                it.profileId in pharmacies || (it.division != null && it.division in choice.divisions) ||
                    (it.manager.isNotEmpty() && it.manager in choice.managers) || (it.city.isNotEmpty() && it.city in choice.cities)
            }
        }

        /** Pharmacists of the chosen pharmacies, and those chosen by name; never beyond the author's own pharmacies. */
        fun people(staff: List<KabinetPerson>, places: List<HelperPlace>, scope: HelperScope, choice: KabinetAudience): List<KabinetReceiver> {
            val all = pick(places, scope, KabinetAudience()).associateBy { it.profileId }
            val chosen = pick(places, scope, choice).map { it.profileId }.toSet()
            val named = choice.pharmacists.toSet()
            return staff.filter { it.profileId in chosen || (it.id in named && it.profileId in all) }.map { p ->
                val place = all.getValue(p.profileId)
                KabinetReceiver(
                    p.profileId, place.manager, place.division,
                    listOf(p.name, "№ ${place.number}", place.city, place.address.ifBlank { place.name }).filter { it.isNotBlank() }.joinToString(", "), p.id,
                )
            }
        }

        fun receivers(executor: String, places: List<HelperPlace>): List<KabinetReceiver> = when (executor) {
            "pharmacy" -> places.map {
                KabinetReceiver(
                    it.profileId, it.manager, it.division,
                    listOf("№ ${it.number}", it.city, it.address.ifBlank { it.name }).filter { part -> part.isNotBlank() }.joinToString(", "),
                )
            }
            "manager" -> places.filter { it.manager.isNotEmpty() }.groupBy { it.manager }.map { (name, list) ->
                KabinetReceiver(null, name, list.mapNotNull { it.division }.groupingBy { it }.eachCount().maxByOrNull { it.value }?.key, name)
            }.sortedBy { it.title }
            else -> places.filter { it.division != null }.groupBy { it.division }.map { (number, list) ->
                val head = list.map { it.director }.firstOrNull { it.isNotBlank() }
                KabinetReceiver(null, "", number, "Дивизион $number" + (head?.let { ", $it" } ?: ""))
            }.sortedBy { it.division }
        }

        fun next(due: LocalDate, repeat: String, today: LocalDate): LocalDate {
            var step = 1L
            fun at(n: Long) = if (repeat == "weekly") due.plusWeeks(n) else due.plusMonths(n)
            while (at(step).isBefore(today)) step += 1
            return at(step)
        }

        private fun uuid(rs: ResultSet, name: String): UUID = rs.getObject(name, UUID::class.java)
        private fun number(rs: ResultSet, name: String): Number? = rs.getObject(name) as? Number
        private fun invalid(message: String): Nothing = throw AppException(ErrorCode.VALIDATION_FAILED, message, HttpStatus.BAD_REQUEST)
        private fun notFound(): Nothing = throw AppException(ErrorCode.NOT_FOUND, "Нет такого задания", HttpStatus.NOT_FOUND)
    }
}

@Component
class KabinetTaskRepeats(
    private val tasks: KabinetTasks,
    private val reports: kz.epharm.helper.HelperReports,
    @Value("\${app.kabinet.jobs-enabled:true}") private val enabled: Boolean,
) {
    private val log = LoggerFactory.getLogger(javaClass)

    @Scheduled(initialDelayString = "PT4M", fixedDelayString = "PT15M")
    fun tick() {
        if (!enabled) return
        runCatching { tasks.repeatDue(reports::scope) }
            .onSuccess { if (it > 0) log.info("kabinet: {} repeated tasks", it) }
            .onFailure { log.warn("kabinet: repeats failed: {}", it.message) }
    }
}
