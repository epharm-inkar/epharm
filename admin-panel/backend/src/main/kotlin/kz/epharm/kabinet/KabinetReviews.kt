package kz.epharm.kabinet

import com.fasterxml.jackson.core.type.TypeReference
import com.fasterxml.jackson.databind.ObjectMapper
import java.sql.Timestamp
import java.time.Instant
import java.time.OffsetDateTime
import kz.epharm.helper.HelperDirectory
import kz.epharm.helper.HelperPlace
import kz.epharm.helper.HelperScope
import kz.epharm.shared.error.AppException
import kz.epharm.shared.error.ErrorCode
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.http.HttpStatus
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Transactional
import org.springframework.transaction.support.TransactionTemplate

/** Reviews of 2GIS by pharmacy: a copy of what the reviews service holds, read every half an hour. */
@Component
class KabinetReviews(
    private val jdbc: JdbcTemplate,
    private val json: ObjectMapper,
    private val source: KabinetReviewSource,
    private val directory: HelperDirectory,
    private val ratings: KabinetRatings,
    private val settings: KabinetSettings,
    private val tx: TransactionTemplate,
    @Value("\${app.kabinet.jobs-enabled:true}") private val enabled: Boolean,
) {
    private val log = LoggerFactory.getLogger(javaClass)

    @Volatile private var error: String? = null

    fun status(): KabinetReviewsStatusDto {
        val synced = jdbc.queryForObject("SELECT max(synced_at) FROM kabinet_reviews", Timestamp::class.java)?.toInstant()?.toString()
        return KabinetReviewsStatusDto(source.configured, synced, error, ratings.readAt())
    }

    @Transactional(readOnly = true)
    fun list(scope: HelperScope, filter: String, limit: Int): KabinetReviewsDto {
        val places = placesByFirm(scope)
        val firms = places.keys
        if (firms.isEmpty()) return KabinetReviewsDto(status(), 0, 0, emptyList())
        val where = WHERE[filter] ?: throw AppException(ErrorCode.VALIDATION_FAILED, "Нет такого фильтра", HttpStatus.BAD_REQUEST)
        val ids = array(firms)
        val total = jdbc.queryForObject("SELECT count(*) FROM kabinet_reviews WHERE firm_id = ANY(CAST(? AS text[])) AND $where", Int::class.java, ids) ?: 0
        val items = jdbc.query(
            "SELECT * FROM kabinet_reviews WHERE firm_id = ANY(CAST(? AS text[])) AND $where ORDER BY created_at DESC, id LIMIT ?",
            { rs, _ -> row(rs, places) }, ids, limit.coerceIn(1, MAX_LIST),
        )
        return KabinetReviewsDto(status(), total, waiting(scope), items)
    }

    /** Bad reviews (1-2 stars) of the last 30 days nobody answered. */
    fun waiting(scope: HelperScope): Int {
        val firms = placesByFirm(scope).keys
        if (firms.isEmpty()) return 0
        return jdbc.queryForObject("SELECT count(*) FROM kabinet_reviews WHERE firm_id = ANY(CAST(? AS text[])) AND ${WHERE["waiting"]}", Int::class.java, array(firms)) ?: 0
    }

    fun draft(scope: HelperScope, id: String): KabinetReviewDto {
        val review = find(scope, id)
        val text = asked { source.draft(review.id) }
        jdbc.update("UPDATE kabinet_reviews SET draft = ? WHERE id = ?", text, id)
        return find(scope, id)
    }

    fun reply(scope: HelperScope, id: String, raw: String?, actor: String): KabinetReviewDto {
        val review = find(scope, id)
        val text = raw?.trim().orEmpty()
        if (text.length !in 2..MAX_REPLY) throw AppException(ErrorCode.VALIDATION_FAILED, "Ответ: от 2 до $MAX_REPLY знаков", HttpStatus.BAD_REQUEST)
        if (!settings.delivery) {
            throw AppException(ErrorCode.CONFLICT, "Тестовый режим: ответ покупателю в 2ГИС не отправлен", HttpStatus.CONFLICT)
        }
        if (!review.canReply) throw AppException(ErrorCode.CONFLICT, "На этот отзыв ответить нельзя", HttpStatus.CONFLICT)
        val sent = asked { source.reply(review.id, text) }
        jdbc.update(
            "UPDATE kabinet_reviews SET answered = true, answer = ?, draft = '', answered_by = ? WHERE id = ?",
            sent.answer.ifEmpty { text }, actor.take(255), id,
        )
        return find(scope, id)
    }

    @Scheduled(initialDelayString = "PT3M", fixedDelayString = "PT30M")
    fun tick() {
        if (enabled && source.configured) sync()
    }

    fun sync() {
        runCatching {
            val first = jdbc.queryForObject("SELECT count(*) FROM kabinet_reviews", Int::class.java) == 0
            val branches = source.branches()
            val reviews = source.reviews(if (first) YEAR else RECENT)
            tx.executeWithoutResult { save(branches, reviews) }
            log.info("kabinet: {} reviews, {} cards read", reviews.size, branches.size)
        }.onSuccess { error = null }.onFailure {
            error = (it as? KabinetSourceException)?.message ?: "Не удалось прочитать отзывы"
            log.warn("kabinet: reviews were not read: {}", it.message)
        }
    }

    internal fun save(branches: List<SourceBranch>, reviews: List<SourceReview>) {
        val now = Timestamp.from(Instant.now())
        jdbc.batchUpdate(
            """
            INSERT INTO kabinet_reviews (id, firm_id, author, rating, text, topics, created_at, can_reply, answered, answer, draft, synced_at)
            VALUES (?, ?, ?, ?, ?, CAST(? AS jsonb), ?, ?, ?, ?, ?, ?)
            ON CONFLICT (id) DO UPDATE SET rating = EXCLUDED.rating, text = EXCLUDED.text, topics = EXCLUDED.topics, can_reply = EXCLUDED.can_reply,
                answered = EXCLUDED.answered, answer = EXCLUDED.answer, draft = EXCLUDED.draft, synced_at = EXCLUDED.synced_at
            """.trimIndent(),
            reviews.filter { it.rating in 1..5 && it.id.isNotEmpty() }.map {
                arrayOf<Any?>(
                    it.id.take(64), it.firmId.take(32), it.author.take(255), it.rating, it.text, json.writeValueAsString(it.topics), time(it.createdAt),
                    it.canReply, it.answered, it.answer, it.draft, now,
                )
            },
        )
        jdbc.batchUpdate(
            "UPDATE kabinet_ratings SET rating = COALESCE(?, rating), ratings_count = ?, read_at = ? WHERE firm_id = ?",
            branches.filter { it.ratingsCount > 0 }.map { arrayOf<Any?>(it.rating, it.ratingsCount, now, it.firmId) },
        )
        // The counts of a year and a month are recounted only for the cards the service holds; the rest keep the count they came with.
        jdbc.update(
            """
            UPDATE kabinet_ratings r SET reviews_year = c.y, negative_year = c.yn, reviews_month = c.m, negative_month = c.mn
              FROM (SELECT b.firm_id, count(v.id) AS y, count(v.id) FILTER (WHERE v.rating <= 2) AS yn,
                           count(v.id) FILTER (WHERE v.created_at > now() - interval '30 days') AS m,
                           count(v.id) FILTER (WHERE v.created_at > now() - interval '30 days' AND v.rating <= 2) AS mn
                      FROM unnest(CAST(? AS text[])) AS b(firm_id)
                      LEFT JOIN kabinet_reviews v ON v.firm_id = b.firm_id AND v.created_at > now() - interval '365 days'
                     GROUP BY 1) c
             WHERE r.firm_id = c.firm_id
            """.trimIndent(),
            array(branches.map { it.firmId }.toSet()),
        )
    }

    private fun find(scope: HelperScope, id: String): KabinetReviewDto {
        val places = placesByFirm(scope)
        return jdbc.query("SELECT * FROM kabinet_reviews WHERE id = ?", { rs, _ -> rs.getString("firm_id") to row(rs, places) }, id)
            .firstOrNull { it.first in places }?.second ?: throw AppException(ErrorCode.NOT_FOUND, "Нет такого отзыва", HttpStatus.NOT_FOUND)
    }

    private fun placesByFirm(scope: HelperScope): Map<String, HelperPlace> {
        val places = directory.places().associateBy { it.profileId }
        return jdbc.query("SELECT firm_id, standardn_profile_id FROM kabinet_ratings") { rs, _ -> rs.getString(1) to rs.getLong(2) }
            .filter { scope.contains(it.second) }.mapNotNull { (firm, profile) -> places[profile]?.let { firm to it } }.toMap()
    }

    private fun row(rs: java.sql.ResultSet, places: Map<String, HelperPlace>): KabinetReviewDto {
        val place = places[rs.getString("firm_id")]
        return KabinetReviewDto(
            id = rs.getString("id"), profileId = place?.profileId,
            place = place?.let { listOf(it.city, it.address.ifBlank { it.name }).filter { s -> s.isNotBlank() }.joinToString(", ") }.orEmpty(),
            manager = place?.manager.orEmpty(), author = rs.getString("author"), rating = rs.getInt("rating"), text = rs.getString("text"),
            topics = json.readValue(rs.getString("topics"), STRINGS), createdAt = rs.getTimestamp("created_at").toInstant().toString(),
            answered = rs.getBoolean("answered"), answer = rs.getString("answer"), draft = rs.getString("draft"), canReply = rs.getBoolean("can_reply"),
            url = "https://2gis.kz/firm/${rs.getString("firm_id")}/tab/reviews",
        )
    }

    private fun <T> asked(call: () -> T): T = try {
        call()
    } catch (e: KabinetSourceException) {
        throw AppException(ErrorCode.UPSTREAM_UNAVAILABLE, e.message ?: "Сервис отзывов не отвечает", HttpStatus.SERVICE_UNAVAILABLE, e)
    }

    companion object {
        private val STRINGS = object : TypeReference<List<String>>() {}
        private const val MAX_LIST = 200
        private const val MAX_REPLY = 3000
        private const val YEAR = 365
        private const val RECENT = 60
        private val WHERE = mapOf(
            "all" to "true",
            "negative" to "rating <= 2",
            "waiting" to "rating <= 2 AND NOT answered AND can_reply AND created_at > now() - interval '30 days'",
        )

        private fun array(values: Collection<String>) = values.joinToString(",", "{", "}") { v -> v.filter { it.isLetterOrDigit() || it in "-_" } }

        /** «2026-12-25T10:00:00+00:00», or without a zone, which the service means as UTC. */
        fun time(raw: String): Timestamp = Timestamp.from(
            runCatching { OffsetDateTime.parse(raw).toInstant() }.getOrElse { java.time.LocalDateTime.parse(raw).toInstant(java.time.ZoneOffset.UTC) },
        )
    }
}
