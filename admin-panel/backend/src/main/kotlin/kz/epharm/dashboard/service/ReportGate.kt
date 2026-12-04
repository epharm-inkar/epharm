package kz.epharm.dashboard.service

import java.util.concurrent.Semaphore
import java.util.concurrent.TimeUnit
import kz.epharm.shared.error.AppException
import kz.epharm.shared.error.ErrorCode
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Component

/**
 * The report by pharmacist and its rows hold at most [PERMITS] of the ten database connections, however many tabs ask at
 * once: the tills share the pool (03.12.2026 the report emptied it and the tills got 502). Taken before the transaction,
 * so a waiting request holds no connection.
 */
@Component
class ReportGate {
    private val permits = Semaphore(PERMITS, true)

    fun <T> run(work: () -> T): T {
        if (!permits.tryAcquire(WAIT_SECONDS, TimeUnit.SECONDS)) {
            throw AppException(
                ErrorCode.UPSTREAM_UNAVAILABLE,
                "Отчёт сейчас считается для других, повторите через минуту",
                HttpStatus.SERVICE_UNAVAILABLE,
            )
        }
        try {
            return work()
        } finally {
            permits.release()
        }
    }

    companion object {
        const val PERMITS = 3
        const val WAIT_SECONDS = 20L
    }
}
