package kz.epharm.kabinet

import java.util.concurrent.Semaphore
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock
import org.springframework.stereotype.Component

/**
 * The heavy reads of the cabinet, a few at a time. After a restart every open page counted the same week on its own and held
 * a database connection for it, so ten visitors took the whole pool and all of ePharm waited. Whoever waits here holds no
 * connection: call it outside of a transaction, and never one [run] inside another.
 */
@Component
class KabinetGate(private val losses: KabinetLosses) {
    private val shared = ReentrantLock()
    private val views = Array(VIEWS) { ReentrantLock() }
    private val slots = Semaphore(SLOTS, true)

    /** [view] names what is counted: the second to ask for the same waits and gets the counted answer. */
    fun <T> run(view: String, work: () -> T): T {
        if (!losses.ready()) shared.withLock { if (!losses.ready()) losses.warm() }
        return views[Math.floorMod(view.hashCode(), VIEWS)].withLock {
            slots.acquire()
            try {
                work()
            } finally {
                slots.release()
            }
        }
    }

    companion object {
        const val SLOTS = 3
        private const val VIEWS = 64
    }
}
