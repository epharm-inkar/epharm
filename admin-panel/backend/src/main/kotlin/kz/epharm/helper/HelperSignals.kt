package kz.epharm.helper

import com.fasterxml.jackson.core.type.TypeReference
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Clock
import java.time.Instant
import kz.epharm.shared.error.AppException
import kz.epharm.shared.error.ErrorCode
import org.springframework.http.HttpStatus
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Transactional

/** Complaints and reviews of pharmacies, and what the network did about each. */
@Component
class HelperSignals(
    private val jdbc: NamedParameterJdbcTemplate,
    private val mapper: ObjectMapper,
) {
    var clock: Clock = Clock.systemUTC()

    fun list(scope: HelperScope): List<HelperSignalDto> =
        jdbc.query("SELECT * FROM helper_signals ORDER BY received_at DESC", MapSqlParameterSource()) { rs, _ ->
            HelperSignalDto(
                id = rs.getString("id"),
                source = rs.getString("source"),
                profileId = rs.getObject("standardn_profile_id")?.let { (it as Number).toLong() },
                number = rs.getObject("standardn_profile_id")?.toString(),
                place = rs.getString("place"),
                receivedAt = rs.getTimestamp("received_at").toInstant().toString(),
                topic = rs.getString("topic"),
                text = rs.getString("text"),
                status = rs.getString("status"),
                resolution = rs.getString("resolution"),
                updatedBy = rs.getString("updated_by"),
                updatedAt = rs.getTimestamp("updated_at").toInstant().toString(),
                history = mapper.readValue(rs.getString("history"), HISTORY),
            )
        }.filter { signal ->
            // A complaint whose pharmacy is not known belongs to the network as a whole.
            if (scope.profiles == null) true else signal.profileId != null && signal.profileId in scope.profiles
        }

    @Transactional
    fun update(id: String, request: HelperSignalUpdateRequest, actor: String): HelperSignalDto {
        val status = request.status?.trim().orEmpty()
        if (status !in STATUSES) {
            throw AppException(ErrorCode.VALIDATION_FAILED, "Статус: new, in_work или resolved", HttpStatus.BAD_REQUEST)
        }
        val note = request.note?.trim().orEmpty()
        if (note.length > MAX_NOTE) {
            throw AppException(ErrorCode.VALIDATION_FAILED, "Комментарий не длиннее $MAX_NOTE знаков", HttpStatus.BAD_REQUEST)
        }
        if (status == "resolved" && note.isEmpty()) {
            throw AppException(ErrorCode.VALIDATION_FAILED, "Напишите, что сделали", HttpStatus.BAD_REQUEST)
        }
        val at = Instant.now(clock)
        val entry = mapper.writeValueAsString(listOf(mapOf("at" to at.toString(), "by" to actor, "status" to status, "note" to note)))
        val updated = jdbc.update(
            """
            UPDATE helper_signals
            SET status = :status,
                resolution = CASE WHEN :note <> '' THEN :note ELSE resolution END,
                updated_by = :actor, updated_at = :at, history = history || CAST(:entry AS jsonb)
            WHERE id = :id
            """.trimIndent(),
            MapSqlParameterSource("status", status)
                .addValue("note", note)
                .addValue("actor", actor)
                .addValue("at", java.sql.Timestamp.from(at))
                .addValue("entry", entry)
                .addValue("id", id),
        )
        if (updated == 0) throw AppException(ErrorCode.NOT_FOUND, "Нет такой жалобы", HttpStatus.NOT_FOUND)
        return list(HelperScope(HelperScopeDto(HelperRole.director, null, "", "", 0), null)).first { it.id == id }
    }

    private companion object {
        val STATUSES = setOf("new", "in_work", "resolved")
        const val MAX_NOTE = 1000
        val HISTORY = object : TypeReference<List<Map<String, Any?>>>() {}
    }
}
