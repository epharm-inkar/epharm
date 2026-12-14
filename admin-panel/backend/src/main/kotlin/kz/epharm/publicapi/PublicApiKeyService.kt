package kz.epharm.publicapi

import java.security.MessageDigest
import java.sql.Timestamp
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.concurrent.atomic.AtomicReference
import kz.epharm.shared.error.AppException
import kz.epharm.shared.error.ErrorCode
import org.slf4j.LoggerFactory
import org.springframework.http.HttpStatus
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional

/** What Settings shows about the key: never the key itself, only its last four characters. */
data class PublicApiKeyStatusDto(
    val enabled: Boolean,
    val keyEnding: String? = null,
    val setBy: String? = null,
    val setAt: String? = null,
    val lastUsedAt: String? = null,
)

data class PublicApiKeyRequest(val key: String? = null)

/**
 * The one key of the read-only API for dashboards (owner, 14.12.2026: «пароль сложный, чтобы я сам его задал»). The head
 * of HQ sets it in Settings, the server keeps its SHA-256 only; a request brings it in the `X-Api-Key` header.
 */
@Service
class PublicApiKeyService(
    private val jdbc: NamedParameterJdbcTemplate,
    private val clock: Clock = Clock.systemUTC(),
) {
    private val log = LoggerFactory.getLogger(javaClass)
    private val lastTouch = AtomicReference(Instant.EPOCH)

    @Transactional(readOnly = true)
    fun status(): PublicApiKeyStatusDto =
        jdbc.query("SELECT key_ending, set_by, set_at, last_used_at FROM public_api_keys WHERE id = 1") { rs, _ ->
            PublicApiKeyStatusDto(
                enabled = true,
                keyEnding = rs.getString("key_ending"),
                setBy = rs.getString("set_by"),
                setAt = rs.getTimestamp("set_at").toInstant().toString(),
                lastUsedAt = rs.getTimestamp("last_used_at")?.toInstant()?.toString(),
            )
        }.firstOrNull() ?: PublicApiKeyStatusDto(enabled = false)

    /** A new key replaces the old one at once: dashboards with the old key get 401 from this moment. */
    @Transactional
    fun set(key: String?, actor: String): PublicApiKeyStatusDto {
        val value = validate(key)
        jdbc.update(
            """
            INSERT INTO public_api_keys (id, key_sha256, key_ending, set_by, set_at, last_used_at)
            VALUES (1, :hash, :ending, :actor, :now, NULL)
            ON CONFLICT (id) DO UPDATE SET key_sha256 = EXCLUDED.key_sha256, key_ending = EXCLUDED.key_ending,
                                           set_by = EXCLUDED.set_by, set_at = EXCLUDED.set_at, last_used_at = NULL
            """.trimIndent(),
            MapSqlParameterSource()
                .addValue("hash", sha256(value))
                .addValue("ending", value.takeLast(ENDING))
                .addValue("actor", actor)
                .addValue("now", Timestamp.from(clock.instant())),
        )
        log.info("public_api_key_set actor={}", actor)
        return status()
    }

    @Transactional
    fun disable(actor: String): PublicApiKeyStatusDto {
        jdbc.update("DELETE FROM public_api_keys WHERE id = 1", MapSqlParameterSource())
        log.info("public_api_key_disabled actor={}", actor)
        return status()
    }

    /** 503 while no key is set, 401 for a missing or wrong key; the comparison takes the same time for every key. */
    fun require(presented: String?) {
        val stored = jdbc.query("SELECT key_sha256 FROM public_api_keys WHERE id = 1") { rs, _ ->
            rs.getString("key_sha256")
        }.firstOrNull()
            ?: throw AppException(
                ErrorCode.PUBLIC_API_DISABLED,
                "API выключено: ключ не задан в Настройках ePharm",
                HttpStatus.SERVICE_UNAVAILABLE,
            )
        val given = sha256(presented.orEmpty())
        if (presented.isNullOrEmpty() || !MessageDigest.isEqual(given.toByteArray(), stored.toByteArray())) {
            throw AppException(ErrorCode.UNAUTHORIZED, "Нужен верный ключ в заголовке X-Api-Key", HttpStatus.UNAUTHORIZED)
        }
        touch()
    }

    /** «Последний запрос» in Settings: written at most once a minute, a dashboard asks many times in a row. */
    private fun touch() {
        val now = clock.instant()
        val last = lastTouch.get()
        if (Duration.between(last, now) < TOUCH_EVERY || !lastTouch.compareAndSet(last, now)) return
        jdbc.update(
            "UPDATE public_api_keys SET last_used_at = :now WHERE id = 1",
            MapSqlParameterSource("now", Timestamp.from(now)),
        )
    }

    companion object {
        const val MIN_LENGTH = 24
        const val MAX_LENGTH = 200
        private const val ENDING = 4
        private val TOUCH_EVERY: Duration = Duration.ofMinutes(1)

        /** Printable ASCII without spaces: an HTTP header carries it as is, and nothing is lost to trimming. */
        private val ALLOWED = Regex("^[\\x21-\\x7E]+$")

        fun validate(key: String?): String {
            val value = key.orEmpty()
            val problem = when {
                value.length < MIN_LENGTH -> "Ключ должен быть не короче $MIN_LENGTH символов"
                value.length > MAX_LENGTH -> "Ключ должен быть не длиннее $MAX_LENGTH символов"
                !ALLOWED.matches(value) -> "Только латинские буквы, цифры и знаки, без пробелов и кириллицы"
                value.toSet().size < MIN_DISTINCT -> "Слишком простой ключ: в нём мало разных символов"
                else -> null
            }
            if (problem != null) throw AppException(ErrorCode.VALIDATION_FAILED, problem)
            return value
        }

        private const val MIN_DISTINCT = 10

        fun sha256(value: String): String =
            MessageDigest.getInstance("SHA-256").digest(value.toByteArray(Charsets.UTF_8))
                .joinToString("") { "%02x".format(it) }
    }
}
