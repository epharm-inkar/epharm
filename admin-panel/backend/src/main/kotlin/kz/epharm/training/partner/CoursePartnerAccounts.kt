package kz.epharm.training.partner

import java.security.MessageDigest
import java.security.SecureRandom
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.Base64
import java.util.UUID
import kz.epharm.auth.security.AdminPrincipal
import kz.epharm.auth.service.AdminLoginLimiter
import kz.epharm.mobile.auth.service.takeFixedWindowAttempt
import kz.epharm.shared.error.AppException
import kz.epharm.shared.error.ErrorCode
import kz.epharm.training.access.TrainingAdministrativeAccess
import org.springframework.beans.factory.annotation.Value
import org.springframework.dao.DuplicateKeyException
import org.springframework.http.HttpStatus
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Propagation
import org.springframework.transaction.annotation.Transactional

/** Who is looking at the cabinet of a course. */
data class CoursePartnerViewer(val id: UUID, val company: String)

/**
 * Accesses of course owners (INK-942): a login and a password that open the results of their own courses and nothing else.
 * The session is a random token, not a JWT of the console: no other address of ePharm knows it.
 */
@Component
class CoursePartnerAccounts(
    private val jdbc: JdbcTemplate,
    private val encoder: PasswordEncoder,
    private val access: TrainingAdministrativeAccess,
) {
    var clock: Clock = Clock.systemUTC()
    private val random = SecureRandom()

    /** Checked when the login is unknown, so the answer takes as long as for a real one. */
    private val nobody: String by lazy { encoder.encode(password())!! }

    // ── HQ ──────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    fun list(): List<CoursePartnerDto> = jdbc.query("$PARTNER GROUP BY p.id ORDER BY p.company, p.login", ::partner)

    @Transactional
    fun create(actor: AdminPrincipal, request: CreateCoursePartnerRequest): CoursePartnerPasswordDto {
        access.lockWriter()
        requireProgram(request.programId)
        val id = UUID.randomUUID()
        val login = request.login.trim().lowercase()
        val password = password()
        try {
            jdbc.update(
                "INSERT INTO course_partners (id, company, login, password_hash, created_by) VALUES (?, ?, ?, ?, ?)",
                id, request.company.trim(), login, encoder.encode(password), actor.userId,
            )
        } catch (e: DuplicateKeyException) {
            throw AppException(ErrorCode.CONFLICT, "Логин $login уже занят, придумайте другой", HttpStatus.CONFLICT)
        }
        link(id, request.programId)
        audit(actor, "partner_created", id)
        return CoursePartnerPasswordDto(get(id), password)
    }

    /** A new password; whoever is signed in with the old one is signed out. */
    @Transactional
    fun renew(actor: AdminPrincipal, id: UUID): CoursePartnerPasswordDto {
        access.lockWriter()
        val password = password()
        if (jdbc.update("UPDATE course_partners SET password_hash = ? WHERE id = ?", encoder.encode(password), id) == 0) notFound()
        jdbc.update("DELETE FROM course_partner_sessions WHERE partner_id = ?", id)
        audit(actor, "partner_password", id)
        return CoursePartnerPasswordDto(get(id), password)
    }

    @Transactional
    fun open(actor: AdminPrincipal, id: UUID, programId: UUID): CoursePartnerDto {
        access.lockWriter()
        get(id)
        requireProgram(programId)
        link(id, programId)
        audit(actor, "partner_course_opened", id)
        return get(id)
    }

    @Transactional
    fun close(actor: AdminPrincipal, id: UUID, programId: UUID): CoursePartnerDto {
        access.lockWriter()
        jdbc.update("DELETE FROM course_partner_programs WHERE partner_id = ? AND program_id = ?", id, programId)
        val left = get(id)
        if (left.programIds.isEmpty()) jdbc.update("DELETE FROM course_partner_sessions WHERE partner_id = ?", id)
        audit(actor, "partner_course_closed", id)
        return left
    }

    // ── The owner of a course ───────────────────────────────────────────

    @Transactional
    fun login(login: String, password: String): CoursePartnerSessionDto {
        val name = login.trim().lowercase()
        val found = jdbc.query(
            """SELECT p.id, p.password_hash, EXISTS (SELECT 1 FROM course_partner_programs c WHERE c.partner_id = p.id) AS open
                 FROM course_partners p WHERE p.login = ? FOR UPDATE""",
            { rs, _ -> Triple(rs.getObject("id", UUID::class.java), rs.getString("password_hash"), rs.getBoolean("open")) },
            name,
        ).firstOrNull()
        if (!encoder.matches(password, found?.second ?: nobody) || found == null) {
            throw AppException(ErrorCode.INVALID_CREDENTIALS, "Неверный логин или пароль", HttpStatus.UNAUTHORIZED)
        }
        if (!found.third) throw AppException(ErrorCode.USER_NOT_ACTIVE, "Доступ закрыт. Напишите своему менеджеру в ИНКАР", HttpStatus.FORBIDDEN)
        val now = clock.instant()
        val token = Base64.getUrlEncoder().withoutPadding().encodeToString(ByteArray(TOKEN_BYTES).also(random::nextBytes))
        val expiresAt = now.plus(SESSION_LIFE)
        jdbc.update("DELETE FROM course_partner_sessions WHERE expires_at < ?", Timestamp.from(now))
        jdbc.update("INSERT INTO course_partner_sessions (token_hash, partner_id, expires_at) VALUES (?, ?, ?)",
            hash(token), found.first, Timestamp.from(expiresAt))
        jdbc.update("UPDATE course_partners SET last_seen_at = ? WHERE id = ?", Timestamp.from(now), found.first)
        return CoursePartnerSessionDto(token, expiresAt)
    }

    @Transactional
    fun logout(header: String?) {
        token(header)?.let { jdbc.update("DELETE FROM course_partner_sessions WHERE token_hash = ?", hash(it)) }
    }

    @Transactional
    fun viewer(header: String?): CoursePartnerViewer {
        val now = clock.instant()
        val found = token(header)?.let { token ->
            jdbc.query(
                """SELECT p.id, p.company, p.last_seen_at FROM course_partner_sessions s JOIN course_partners p ON p.id = s.partner_id
                    WHERE s.token_hash = ? AND s.expires_at > ?""",
                { rs, _ ->
                    CoursePartnerViewer(rs.getObject("id", UUID::class.java), rs.getString("company")) to rs.getTimestamp("last_seen_at")?.toInstant()
                },
                hash(token), Timestamp.from(now),
            ).firstOrNull()
        } ?: throw AppException(ErrorCode.UNAUTHORIZED, "Войдите, чтобы открыть кабинет", HttpStatus.UNAUTHORIZED)
        val (viewer, seenAt) = found
        // HQ sees when the owner was here last; once in ten minutes is enough.
        if (seenAt == null || Duration.between(seenAt, now) > SEEN_STEP) {
            jdbc.update("UPDATE course_partners SET last_seen_at = ? WHERE id = ?", Timestamp.from(now), viewer.id)
        }
        return viewer
    }

    @Transactional(readOnly = true)
    fun courses(viewer: CoursePartnerViewer): List<CoursePartnerCourseDto> = jdbc.query(
        """SELECT t.id, t.name FROM course_partner_programs c JOIN training_programs t ON t.id = c.program_id
            WHERE c.partner_id = ? ORDER BY t.published_at DESC NULLS LAST, t.name""",
        { rs, _ -> CoursePartnerCourseDto(rs.getObject("id", UUID::class.java), rs.getString("name")) },
        viewer.id,
    )

    /** Somebody else's course answers like one that does not exist. */
    fun requireCourse(viewer: CoursePartnerViewer, programId: UUID): CoursePartnerCourseDto =
        courses(viewer).firstOrNull { it.programId == programId }
            ?: throw AppException(ErrorCode.NOT_FOUND, "Курс не найден", HttpStatus.NOT_FOUND)

    private fun get(id: UUID): CoursePartnerDto =
        jdbc.query("$PARTNER WHERE p.id = ? GROUP BY p.id", ::partner, id).firstOrNull() ?: notFound()

    private fun link(id: UUID, programId: UUID) {
        jdbc.update("INSERT INTO course_partner_programs (partner_id, program_id) VALUES (?, ?) ON CONFLICT DO NOTHING", id, programId)
    }

    private fun requireProgram(id: UUID) {
        if (jdbc.queryForObject("SELECT EXISTS (SELECT 1 FROM training_programs WHERE id = ?)", Boolean::class.java, id) != true) {
            throw AppException(ErrorCode.NOT_FOUND, "Курс не найден", HttpStatus.NOT_FOUND)
        }
    }

    private fun audit(actor: AdminPrincipal, action: String, id: UUID) {
        jdbc.update(
            "INSERT INTO training_audit_log (id, actor_id, actor_type, action, entity_type, entity_id) VALUES (?, ?, 'admin', ?, 'course_partner', ?)",
            UUID.randomUUID(), actor.userId.toString(), action, id.toString(),
        )
    }

    @Suppress("UNUSED_PARAMETER")
    private fun partner(rs: ResultSet, row: Int) = CoursePartnerDto(
        rs.getObject("id", UUID::class.java),
        rs.getString("company"),
        rs.getString("login"),
        (rs.getArray("programs").array as Array<*>).filterIsInstance<UUID>(),
        rs.getTimestamp("created_at").toInstant(),
        rs.getTimestamp("last_seen_at")?.toInstant(),
    )

    /** Three groups of four, without letters and digits that look alike: it is read out over the phone. */
    private fun password(): String =
        (1..PASSWORD_LENGTH).map { ALPHABET[random.nextInt(ALPHABET.length)] }.joinToString("").chunked(PASSWORD_GROUP).joinToString("-")

    private fun token(header: String?): String? =
        header?.takeIf { it.startsWith(BEARER, ignoreCase = true) }?.substring(BEARER.length)?.trim()?.takeIf { it.isNotEmpty() }

    private fun notFound(): Nothing = throw AppException(ErrorCode.NOT_FOUND, "Доступ не найден", HttpStatus.NOT_FOUND)

    private companion object {
        const val BEARER = "Bearer "
        const val TOKEN_BYTES = 32
        const val PASSWORD_LENGTH = 12
        const val PASSWORD_GROUP = 4
        const val ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"
        val SESSION_LIFE: Duration = Duration.ofDays(30)
        val SEEN_STEP: Duration = Duration.ofMinutes(10)
        const val PARTNER = """SELECT p.id, p.company, p.login, p.created_at, p.last_seen_at,
                array_remove(array_agg(c.program_id), NULL) AS programs
              FROM course_partners p LEFT JOIN course_partner_programs c ON c.partner_id = p.id"""

        fun hash(token: String): String =
            MessageDigest.getInstance("SHA-256").digest(token.toByteArray()).joinToString("") { "%02x".format(it) }
    }
}

/** Tries of a course owner's password: the same limits and the same table as the console's ([AdminLoginLimiter]), counted apart. */
@Component
class CoursePartnerLoginLimiter(
    private val jdbc: JdbcTemplate,
    @Value("\${app.course-partner-login.per-address:10}") private val perAddress: Int,
    @Value("\${app.course-partner-login.per-login:20}") private val perLogin: Int,
) {
    @Transactional(propagation = Propagation.REQUIRES_NEW, noRollbackFor = [AppException::class])
    fun take(login: String, address: String) {
        refuseOver("course-partner-address:$address", perAddress)
        refuseOver("course-partner-login:${login.trim().lowercase()}", perLogin)
    }

    private fun refuseOver(scope: String, limit: Int) {
        val hash = MessageDigest.getInstance("SHA-256").digest(scope.toByteArray()).joinToString("") { "%02x".format(it) }
        val attempt = takeFixedWindowAttempt(jdbc, hash, AdminLoginLimiter.WINDOW_SECONDS)
        if (attempt.attempts <= limit) return
        throw AppException(
            ErrorCode.OTP_TOO_MANY_ATTEMPTS,
            "Слишком много попыток входа. Попробуйте через ${(attempt.retryAfterSeconds + 59) / 60} мин.",
            HttpStatus.TOO_MANY_REQUESTS,
            retryAfterSeconds = attempt.retryAfterSeconds,
        )
    }
}
