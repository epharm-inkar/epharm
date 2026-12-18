package kz.epharm.auth.service

import jakarta.servlet.http.HttpServletRequest
import kz.epharm.mobile.auth.service.takeFixedWindowAttempt
import kz.epharm.shared.error.AppException
import kz.epharm.shared.error.ErrorCode
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.http.HttpStatus
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Propagation
import org.springframework.transaction.annotation.Transactional
import java.security.MessageDigest

/**
 * Tries of the HQ console's password (INK-600, 18.12.2026: the login had no limit at all, a password could be guessed
 * without end and nobody would know). Every try counts, before the password is checked, in its own transaction, so a
 * refused login still spends it:
 * - one address: 5 tries in 15 minutes;
 * - one e-mail from all addresses together: 20 tries, higher, so that strangers cannot easily lock the managers out
 *   by typing their e-mail.
 * The integration tests sign in many times from one address and raise both (application-test.yml).
 * Same table as the till's limits (posm_staff_rate_limits), keyed by a hash, cleaned by StaffAuthCleanup.
 */
@Service
class AdminLoginLimiter(
    private val jdbc: JdbcTemplate,
    @Value("\${app.admin-login.per-address:5}") private val perAddress: Int = 5,
    @Value("\${app.admin-login.per-email:20}") private val perEmail: Int = 20,
) {
    private val log = LoggerFactory.getLogger(javaClass)

    @Transactional(propagation = Propagation.REQUIRES_NEW, noRollbackFor = [AppException::class])
    fun take(email: String, address: String) {
        refuseOver("admin-login-address:$address", perAddress) {
            log.warn("HQ login closed for an address after {} tries in 15 minutes: {}", perAddress, address)
        }
        refuseOver("admin-login-email:${email.trim().lowercase()}", perEmail) {
            log.warn("HQ login closed for an e-mail after {} tries in 15 minutes from all addresses (last {})", perEmail, address)
        }
    }

    private fun refuseOver(scope: String, limit: Int, onFirstRefusal: () -> Unit) {
        val attempt = takeFixedWindowAttempt(jdbc, sha256(scope), WINDOW_SECONDS)
        if (attempt.attempts <= limit) return
        if (attempt.attempts == limit + 1) onFirstRefusal()
        throw AppException(
            ErrorCode.OTP_TOO_MANY_ATTEMPTS,
            "Слишком много попыток входа. Попробуйте через ${(attempt.retryAfterSeconds + 59) / 60} мин.",
            HttpStatus.TOO_MANY_REQUESTS,
            retryAfterSeconds = attempt.retryAfterSeconds,
        )
    }

    private fun sha256(value: String) = MessageDigest.getInstance("SHA-256").digest(value.toByteArray(Charsets.UTF_8))
        .joinToString("") { "%02x".format(it) }

    companion object {
        const val WINDOW_SECONDS = 15 * 60L

        /**
         * The visitor's address. Caddy of ePharm writes X-Forwarded-For anew with the client address it trusts
         * (Caddyfile: trusted_proxies, header_up X-Forwarded-For {client_ip}); without it, the peer itself.
         */
        fun clientAddress(request: HttpServletRequest): String =
            request.getHeader("X-Forwarded-For")?.split(',')?.firstOrNull()?.trim()?.takeIf(String::isNotEmpty)
                ?.take(64) ?: request.remoteAddr.orEmpty()
    }
}
