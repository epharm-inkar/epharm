package kz.epharm.kabinet

import java.security.MessageDigest
import java.security.SecureRandom
import java.sql.Timestamp
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.Base64
import kz.epharm.auth.security.AdminPrincipal
import kz.epharm.helper.HelperReports
import kz.epharm.helper.HelperRole
import kz.epharm.helper.HelperScope
import kz.epharm.shared.error.AppException
import kz.epharm.shared.error.ErrorCode
import org.springframework.beans.factory.annotation.Value
import org.springframework.http.HttpStatus
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Transactional

/** The switches of the cabinet. Everything that leaves the cabinet (WhatsApp, tills, replies in 2GIS) is off by default. */
@Component
class KabinetSettings(
    @Value("\${app.kabinet.allowed-emails:admin@epharm.kz}") emails: String,
    @Value("\${app.kabinet.delivery-enabled:false}") val delivery: Boolean,
    @Value("\${app.kabinet.people-enabled:false}") val people: Boolean,
    @Value("\${app.kabinet.bridge-key:}") private val bridgeKey: String,
    @Value("\${app.public-base-url:https://epharm.inkar.kz}") baseUrl: String,
) {
    private val allowed = emails.split(",").map { it.trim().lowercase() }.filter { it.isNotEmpty() }.toSet()
    val home: String = baseUrl.trimEnd('/') + "/kabinet/"

    /** The bot and the WhatsApp service can come in. */
    val bridge: Boolean get() = bridgeKey.length >= MIN_KEY

    fun allows(principal: AdminPrincipal?): Boolean = principal != null && principal.email.trim().lowercase() in allowed

    /** The WhatsApp service and the site's bot show this key; an empty one answers nobody. */
    fun requireBridge(key: String?) {
        val given = key.orEmpty().toByteArray()
        if (!bridge || !MessageDigest.isEqual(given, bridgeKey.toByteArray())) {
            throw AppException(ErrorCode.UNAUTHORIZED, "Нет доступа", HttpStatus.UNAUTHORIZED)
        }
    }

    private companion object {
        const val MIN_KEY = 24
    }
}

/** Who is looking: an administrator sees the cabinet as anyone, a person only their own part of the network. */
data class KabinetViewer(val admin: Boolean, val role: HelperRole, val scopeId: String?, val name: String)

@Component
class KabinetAccess(
    private val settings: KabinetSettings,
    private val reports: HelperReports,
    private val jdbc: JdbcTemplate,
) {
    var clock: Clock = Clock.systemUTC()
    private val random = SecureRandom()

    fun viewer(principal: AdminPrincipal?, session: String?): KabinetViewer {
        if (settings.allows(principal)) {
            return KabinetViewer(true, HelperRole.director, null, principal?.let { it.name.ifBlank { it.email } }.orEmpty())
        }
        if (settings.people && !session.isNullOrBlank()) person("session", session)?.let { return it }
        if (principal != null) {
            throw AppException(ErrorCode.FORBIDDEN, "Кабинет пока открыт только администраторам", HttpStatus.FORBIDDEN)
        }
        throw AppException(ErrorCode.UNAUTHORIZED, "Войдите, чтобы открыть кабинет", HttpStatus.UNAUTHORIZED)
    }

    fun requireAdmin(viewer: KabinetViewer) {
        if (!viewer.admin) throw AppException(ErrorCode.FORBIDDEN, "Это доступно администратору", HttpStatus.FORBIDDEN)
    }

    /** The part of the network asked for; a person never gets past their own pharmacies. */
    fun scope(viewer: KabinetViewer, role: HelperRole?, id: String?): HelperScope {
        val own = if (viewer.admin) null else reports.scope(viewer.role, viewer.scopeId)
        if (role == null) return own ?: reports.scope(HelperRole.director, null)
        val asked = reports.scope(role, id)
        if (own != null && !within(own.profiles, asked.profiles)) {
            throw AppException(ErrorCode.FORBIDDEN, "Это не ваши аптеки", HttpStatus.FORBIDDEN)
        }
        return asked
    }

    /** A personal link for one person, good for a day. */
    @Transactional
    fun link(role: HelperRole, id: String?): String {
        if (!settings.people) {
            throw AppException(ErrorCode.CONFLICT, "Личный вход пока выключен: идёт тестовый режим", HttpStatus.CONFLICT)
        }
        if (role == HelperRole.pharmacy) throw AppException(ErrorCode.VALIDATION_FAILED, "Ссылка бывает у дивизионера и МАС")
        reports.scope(role, id)
        return settings.home + "#enter=" + issue("link", role, id, LINK_LIFE)
    }

    /** The link is used once: it turns into a session kept in the browser. */
    @Transactional
    fun enter(link: String): String? {
        if (!settings.people) return null
        val person = person("link", link) ?: return null
        jdbc.update("DELETE FROM kabinet_sessions WHERE token_hash = ? OR expires_at < ?", hash(link), Timestamp.from(clock.instant()))
        return issue("session", person.role, person.scopeId, SESSION_LIFE)
    }

    @Transactional
    fun leave(session: String?) {
        if (!session.isNullOrBlank()) jdbc.update("DELETE FROM kabinet_sessions WHERE token_hash = ?", hash(session))
    }

    private fun issue(kind: String, role: HelperRole, id: String?, life: Duration): String {
        val token = secret(random)
        jdbc.update(
            "INSERT INTO kabinet_sessions (token_hash, kind, role, scope_id, expires_at) VALUES (?, ?, ?, ?, ?)",
            hash(token), kind, role.name, id.orEmpty(), Timestamp.from(Instant.now(clock).plus(life)),
        )
        return token
    }

    private fun person(kind: String, token: String): KabinetViewer? = jdbc.query(
        "SELECT role, scope_id FROM kabinet_sessions WHERE token_hash = ? AND kind = ? AND expires_at > ?",
        { rs, _ -> HelperRole.valueOf(rs.getString(1)) to rs.getString(2).ifEmpty { null } },
        hash(token), kind, Timestamp.from(clock.instant()),
    ).firstOrNull()?.let { (role, id) ->
        // A person who left the network has no pharmacies any more: the link stops working by itself.
        val scope = runCatching { reports.scope(role, id) }.getOrNull() ?: return null
        KabinetViewer(false, role, id, if (role == HelperRole.division) scope.dto.subtitle else scope.dto.title)
    }

    companion object {
        val LINK_LIFE: Duration = Duration.ofHours(24)
        val SESSION_LIFE: Duration = Duration.ofDays(30)
        private const val SECRET_BYTES = 24

        fun within(own: Set<Long>?, asked: Set<Long>?): Boolean = own == null || (asked != null && own.containsAll(asked))

        fun secret(random: SecureRandom): String =
            Base64.getUrlEncoder().withoutPadding().encodeToString(ByteArray(SECRET_BYTES).also(random::nextBytes))

        fun hash(token: String): String =
            MessageDigest.getInstance("SHA-256").digest(token.toByteArray()).joinToString("") { "%02x".format(it) }
    }
}
