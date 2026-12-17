package kz.epharm.auth.service

import kz.epharm.auth.entity.RefreshTokenEntity
import kz.epharm.auth.repository.RefreshTokenRepository
import org.springframework.beans.factory.annotation.Value
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.time.Duration
import java.time.Instant
import java.util.HexFormat
import java.util.UUID

/**
 * Refresh-токены: UUID raw на клиенте, SHA-256 хеш в БД.
 *
 * При выпуске возвращаем raw + entity. Raw отдаём клиенту, entity сохраняем в БД.
 * При refresh клиент присылает raw → хешируем → ищем активный токен → если найден,
 * issue новой пары + revoke старого (rotation pattern).
 */
@Service
class RefreshTokenService(
    private val refreshTokenRepository: RefreshTokenRepository,
    @Value("\${app.jwt.refresh-ttl-days:30}") private val refreshTtlDays: Long,
) {
    val refreshTtl: Duration = Duration.ofDays(refreshTtlDays)

    /** Scalar lookup only: caller locks the account before loading or mutating the token row. */
    fun ownerOf(rawToken: String): UUID? = refreshTokenRepository.findOwnerByTokenHash(hash(rawToken))

    /**
     * Возвращает (rawToken, savedEntity). Raw отдаём клиенту, в БД лежит только хеш.
     */
    @Transactional
    fun issue(userId: UUID, now: Instant = Instant.now()): IssuedRefresh {
        val raw = UUID.randomUUID().toString().replace("-", "") + UUID.randomUUID().toString().replace("-", "")
        val entity = RefreshTokenEntity(
            id = UUID.randomUUID(),
            userId = userId,
            tokenHash = hash(raw),
            expiresAt = now.plus(refreshTtl),
            createdAt = now,
        )
        refreshTokenRepository.save(entity)
        return IssuedRefresh(raw = raw, expiresAt = entity.expiresAt, id = entity.id)
    }

    /**
     * Находит активный refresh по raw-токену. Если найден — revoke + возвращает userId
     * для последующего issue новой пары. Если нет — null.
     */
    @Transactional
    fun rotate(rawToken: String, now: Instant = Instant.now()): Rotated? {
        val entity = refreshTokenRepository.findByTokenHashForUpdate(hash(rawToken)).orElse(null) ?: return null
        if (!entity.expiresAt.isAfter(now)) return null
        val revokedAt = entity.revokedAt
        if (revokedAt == null) {
            entity.revokedAt = now
        } else {
            // The admin was signed out every day (17.12.2026): a renewal whose answer never reached the browser (network,
            // laptop sleep, a second tab) left it holding a spent token. The spent token is accepted again for a short
            // while, but only while the token that replaced it is still unused and active: logout, a password change
            // or a block revoke that successor and close this path.
            val successorId = entity.replacedBy ?: return null
            if (now.isAfter(revokedAt.plus(REUSE_GRACE))) return null
            val successor = refreshTokenRepository.findByIdForUpdate(successorId).orElse(null) ?: return null
            if (!successor.isActive(now)) return null
            successor.revokedAt = now
            refreshTokenRepository.save(successor)
        }
        val next = issue(entity.userId, now)
        entity.replacedBy = next.id
        refreshTokenRepository.save(entity)
        return Rotated(userId = entity.userId, next = next)
    }

    /** Signs out one browser: only this token (and what replaced it), the user's other devices stay signed in. */
    @Transactional
    fun revokeOne(userId: UUID, rawToken: String, now: Instant = Instant.now()): Boolean {
        var entity = refreshTokenRepository.findByTokenHashForUpdate(hash(rawToken)).orElse(null) ?: return false
        if (entity.userId != userId) return false
        repeat(MAX_CHAIN) {
            if (entity.revokedAt == null) entity.revokedAt = now
            refreshTokenRepository.save(entity)
            val nextId = entity.replacedBy ?: return true
            entity = refreshTokenRepository.findByIdForUpdate(nextId).orElse(null) ?: return true
        }
        return true
    }

    @Transactional
    fun revokeAllForUser(userId: UUID) {
        refreshTokenRepository.revokeAllForUser(userId)
    }

    @Transactional
    fun cleanupExpired() {
        refreshTokenRepository.deleteExpired()
    }

    data class Rotated(val userId: UUID, val next: IssuedRefresh)

    companion object {
        /** How long a spent refresh token may be presented again after its rotation (lost answer, second tab). */
        val REUSE_GRACE: Duration = Duration.ofMinutes(2)
        private const val MAX_CHAIN = 50
        private val HEX = HexFormat.of()

        /** SHA-256 hex hash. */
        fun hash(rawToken: String): String {
            val md = MessageDigest.getInstance("SHA-256")
            return HEX.formatHex(md.digest(rawToken.toByteArray(StandardCharsets.UTF_8)))
        }
    }

    data class IssuedRefresh(val raw: String, val expiresAt: Instant, val id: UUID = UUID.randomUUID())
}
