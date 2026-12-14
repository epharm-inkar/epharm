package kz.epharm.helper

import com.fasterxml.jackson.databind.ObjectMapper
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.security.MessageDigest
import java.security.SecureRandom
import java.time.Duration
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import kz.epharm.shared.error.AppException
import kz.epharm.shared.error.ErrorCode
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.http.HttpStatus
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Transactional

/** The connected AI service: an OpenAI-compatible chat API (OpenRouter or OpenAI). */
data class HelperAiConfig(val baseUrl: String, val model: String, val key: String)

/** Sends one prompt and returns the text of the answer; [HelperAiException] when the service does not answer properly. */
fun interface HelperAiTransport {
    fun complete(config: HelperAiConfig, system: String, user: String): String
}

class HelperAiException(message: String) : RuntimeException(message)

@Component
class HttpHelperAiTransport(private val mapper: ObjectMapper) : HelperAiTransport {
    private val http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build()

    override fun complete(config: HelperAiConfig, system: String, user: String): String {
        val payload = mutableMapOf<String, Any>(
            "model" to config.model,
            "temperature" to 0.2,
            // Thinking models spend part of the limit before the answer: 2 500 cut the JSON of a division in half.
            "max_tokens" to 6000,
            "messages" to listOf(mapOf("role" to "system", "content" to system), mapOf("role" to "user", "content" to user)),
        )
        if (config.baseUrl.contains("openrouter")) payload["reasoning"] = mapOf("effort" to "low")
        val body = mapper.writeValueAsString(payload)
        val request = HttpRequest.newBuilder(URI.create(config.baseUrl.trimEnd('/') + "/chat/completions"))
            .timeout(Duration.ofSeconds(90))
            .header("Authorization", "Bearer ${config.key}")
            .header("Content-Type", "application/json")
            .header("X-Title", "ePharm assistant")
            .POST(HttpRequest.BodyPublishers.ofString(body))
            .build()
        val response = try {
            http.send(request, HttpResponse.BodyHandlers.ofString())
        } catch (e: java.io.IOException) {
            throw HelperAiException("сервис ИИ не ответил: ${e.javaClass.simpleName}")
        }
        if (response.statusCode() !in 200..299) {
            val reason = runCatching { mapper.readTree(response.body()).path("error").path("message").asText("") }.getOrDefault("")
            throw HelperAiException("сервис ИИ ответил ${response.statusCode()}${if (reason.isBlank()) "" else ": ${reason.take(200)}"}")
        }
        val text = runCatching {
            mapper.readTree(response.body()).path("choices").path(0).path("message").path("content").asText("")
        }.getOrDefault("")
        if (text.isBlank()) throw HelperAiException("сервис ИИ прислал пустой ответ")
        return text
    }
}

/** The key of the AI service, set on the page; kept encrypted with a key derived from the server's JWT secret. */
@Component
class HelperAiKeys(
    private val jdbc: NamedParameterJdbcTemplate,
    private val transport: HelperAiTransport,
    @Value("\${app.jwt.secret}") serverSecret: String,
) {
    private val log = LoggerFactory.getLogger(javaClass)
    private val aes = SecretKeySpec(MessageDigest.getInstance("SHA-256").digest("$serverSecret:helper-ai".toByteArray()), "AES")
    private val random = SecureRandom()

    fun status(): HelperAiStatusDto {
        val row = jdbc.query(
            "SELECT model, key_ending, set_by, set_at FROM helper_ai_settings WHERE id = 1",
            MapSqlParameterSource(),
        ) { rs, _ ->
            HelperAiStatusDto(true, rs.getString("model"), rs.getString("key_ending"), rs.getString("set_by"), rs.getTimestamp("set_at").toInstant().toString())
        }.firstOrNull()
        return row ?: HelperAiStatusDto(false, null, null, null, null)
    }

    /** Null when no key is set or the stored one cannot be read (the server secret changed): the rules answer then. */
    fun config(): HelperAiConfig? {
        val row = jdbc.query(
            "SELECT base_url, model, key_cipher FROM helper_ai_settings WHERE id = 1",
            MapSqlParameterSource(),
        ) { rs, _ -> Triple(rs.getString("base_url"), rs.getString("model"), rs.getString("key_cipher")) }.firstOrNull() ?: return null
        val key = runCatching { decrypt(row.third) }.onFailure { log.warn("helper: the stored AI key cannot be read") }.getOrNull()
            ?: return null
        return HelperAiConfig(row.first, row.second, key)
    }

    /** Checks the key with one short request before keeping it, so a wrong key is told at once, not on the first analysis. */
    @Transactional
    fun set(request: HelperAiKeyRequest, actor: String): HelperAiStatusDto {
        val key = request.key?.trim().orEmpty()
        if (key.length !in 20..400 || key.any { it.isWhitespace() || it.code > 126 }) {
            throw AppException(ErrorCode.VALIDATION_FAILED, "Ключ выглядит не так: латиница без пробелов, от 20 знаков", HttpStatus.BAD_REQUEST)
        }
        val provider = provider(key)
        val model = request.model?.trim()?.takeIf { it.matches(MODEL) } ?: provider.second
        val config = HelperAiConfig(provider.first, model, key)
        try {
            transport.complete(config, "Ответь одним словом.", "Скажи: готово")
        } catch (e: HelperAiException) {
            throw AppException(ErrorCode.UPSTREAM_UNAVAILABLE, "Ключ не подошёл: ${e.message}", HttpStatus.BAD_REQUEST)
        }
        jdbc.update(
            """
            INSERT INTO helper_ai_settings (id, base_url, model, key_cipher, key_ending, set_by, set_at)
            VALUES (1, :url, :model, :cipher, :ending, :actor, now())
            ON CONFLICT (id) DO UPDATE SET base_url = EXCLUDED.base_url, model = EXCLUDED.model, key_cipher = EXCLUDED.key_cipher,
                key_ending = EXCLUDED.key_ending, set_by = EXCLUDED.set_by, set_at = now()
            """.trimIndent(),
            MapSqlParameterSource("url", config.baseUrl)
                .addValue("model", model)
                .addValue("cipher", encrypt(key))
                .addValue("ending", key.takeLast(4))
                .addValue("actor", actor),
        )
        jdbc.update("DELETE FROM helper_briefs WHERE engine <> 'rules'", MapSqlParameterSource())
        return status()
    }

    @Transactional
    fun disable(): HelperAiStatusDto {
        jdbc.update("DELETE FROM helper_ai_settings WHERE id = 1", MapSqlParameterSource())
        return status()
    }

    private fun encrypt(plain: String): String {
        val iv = ByteArray(12).also(random::nextBytes)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, aes, GCMParameterSpec(128, iv)) }
        return Base64.getEncoder().encodeToString(iv + cipher.doFinal(plain.toByteArray()))
    }

    private fun decrypt(stored: String): String {
        val bytes = Base64.getDecoder().decode(stored)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            .apply { init(Cipher.DECRYPT_MODE, aes, GCMParameterSpec(128, bytes.copyOfRange(0, 12))) }
        return String(cipher.doFinal(bytes.copyOfRange(12, bytes.size)))
    }

    companion object {
        const val OPENROUTER = "https://openrouter.ai/api/v1"
        const val OPENAI = "https://api.openai.com/v1"
        const val OPENROUTER_MODEL = "anthropic/claude-sonnet-5.5"
        const val OPENAI_MODEL = "gpt-6.1-terra"
        private val MODEL = Regex("[A-Za-z0-9._:/-]{3,120}")

        /** The service and its default model by the shape of the key. */
        fun provider(key: String): Pair<String, String> =
            if (key.startsWith("sk-or-")) OPENROUTER to OPENROUTER_MODEL else OPENAI to OPENAI_MODEL
    }
}
