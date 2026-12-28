package kz.epharm.kabinet

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import org.springframework.beans.factory.annotation.Value
import org.springframework.stereotype.Component

class KabinetSourceException(message: String) : RuntimeException(message)

data class SourceReview(
    val id: String, val firmId: String, val author: String, val rating: Int, val text: String, val topics: List<String>, val createdAt: String,
    val canReply: Boolean, val answered: Boolean, val answer: String, val draft: String,
)

data class SourceBranch(val firmId: String, val rating: Double?, val ratingsCount: Int)

/**
 * The 2GIS reviews service of the network (github.com/beamingdeamon/2gis-reviews, on its own server): it reads reviews from
 * the 2GIS account, writes drafts and sends answers. The cabinet signs in there as a person made for it; the address and the
 * sign-in come from the environment only. Without them the cabinet shows the ratings it holds and says reviews are not connected.
 */
@Component
class KabinetReviewSource(
    private val json: ObjectMapper,
    @Value("\${app.kabinet.reviews.url:}") url: String,
    @Value("\${app.kabinet.reviews.login:}") private val login: String,
    @Value("\${app.kabinet.reviews.password:}") private val password: String,
) {
    private val base = url.trim().trimEnd('/')
    private val http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).followRedirects(HttpClient.Redirect.NEVER).build()

    @Volatile private var cookie: String? = null

    val configured: Boolean get() = base.isNotEmpty() && login.isNotBlank() && password.isNotBlank()

    fun reviews(days: Int): List<SourceReview> {
        val out = ArrayList<SourceReview>()
        while (out.size < MAX_REVIEWS) {
            val page = get("/api/reviews?days=$days&limit=$PAGE&offset=${out.size}")
            val items = page.path("items").map(::review)
            out += items
            if (items.size < PAGE || out.size >= page.path("total").asInt()) break
        }
        return out.distinctBy { it.id }
    }

    fun branches(): List<SourceBranch> = get("/api/branches").map {
        SourceBranch(it.path("id").asText(), it.path("rating").takeIf(JsonNode::isNumber)?.asDouble(), it.path("ratings_count").asInt(0))
    }

    fun draft(id: String): String = review(send("/api/reviews/${path(id)}/draft", emptyMap<String, String>())).draft

    fun reply(id: String, text: String): SourceReview = review(send("/api/reviews/${path(id)}/reply", mapOf("text" to text)))

    private fun review(n: JsonNode) = SourceReview(
        id = n.path("id").asText(), firmId = n.path("branch").path("id").asText(), author = n.path("author").asText(""), rating = n.path("rating").asInt(),
        text = n.path("text").asText(""), topics = n.path("topics").map { it.asText() }, createdAt = n.path("created_at").asText(),
        canReply = n.path("can_reply").asBoolean(true) && !n.path("is_hidden").asBoolean(false), answered = n.path("has_answer").asBoolean(false),
        answer = n.path("last_reply").asText("").takeUnless { n.path("last_reply").isNull }.orEmpty(), draft = n.path("draft").asText(""),
    )

    private fun get(path: String): JsonNode = call(path, null, retry = true)

    private fun send(path: String, body: Any): JsonNode = call(path, json.writeValueAsString(body), retry = true)

    private fun call(path: String, body: String?, retry: Boolean): JsonNode {
        if (!configured) throw KabinetSourceException("Сервис отзывов не подключён")
        val session = cookie ?: signIn()
        val response = exchange(path, body, session)
        if (response.statusCode() == 401 && retry) {
            cookie = null
            return call(path, body, retry = false)
        }
        if (response.statusCode() !in 200..299) {
            // What the service says is for its own admin («Нужен вход в 2ГИС»): short and safe to show.
            val detail = runCatching { json.readTree(response.body()).path("detail").asText("") }.getOrDefault("").take(200)
            throw KabinetSourceException(detail.ifEmpty { "Сервис отзывов ответил ${response.statusCode()}" })
        }
        return json.readTree(response.body())
    }

    private fun signIn(): String {
        val response = exchange("/api/auth/login", json.writeValueAsString(mapOf("login" to login, "password" to password)), null)
        if (response.statusCode() !in 200..299) throw KabinetSourceException("Сервис отзывов не принял вход (${response.statusCode()})")
        val session = response.headers().allValues("set-cookie").map { it.substringBefore(';') }.firstOrNull { it.startsWith("session=") }
            ?: throw KabinetSourceException("Сервис отзывов не открыл сессию")
        cookie = session
        return session
    }

    private fun exchange(path: String, body: String?, session: String?): HttpResponse<String> {
        val request = HttpRequest.newBuilder(URI.create(base + path)).timeout(Duration.ofSeconds(60)).header("Accept", "application/json")
        if (session != null) request.header("Cookie", session)
        if (body == null) request.GET() else {
            request.header("Content-Type", "application/json").header("X-Requested-With", "reviews-admin").POST(HttpRequest.BodyPublishers.ofString(body))
        }
        return try {
            http.send(request.build(), HttpResponse.BodyHandlers.ofString())
        } catch (e: java.io.IOException) {
            throw KabinetSourceException("Сервис отзывов не отвечает")
        } catch (e: InterruptedException) {
            Thread.currentThread().interrupt()
            throw KabinetSourceException("Сервис отзывов не отвечает")
        }
    }

    private companion object {
        const val PAGE = 100
        const val MAX_REVIEWS = 20_000
        val ID = Regex("[A-Za-z0-9_-]{1,64}")

        /** An id is only letters and digits: nothing of it can lead the request to another address. */
        fun path(id: String): String = if (ID.matches(id)) id else throw KabinetSourceException("Неверный номер отзыва")
    }
}
