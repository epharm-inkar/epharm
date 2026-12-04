package kz.epharm.dashboard

import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import kz.epharm.dashboard.service.ReportGate
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class ReportGateTest {
    @Test
    fun `no more than three reports run at once, the rest wait their turn`() {
        val gate = ReportGate()
        val running = AtomicInteger()
        val most = AtomicInteger()
        val done = CountDownLatch(10)
        val pool = Executors.newFixedThreadPool(10)
        repeat(10) {
            pool.submit {
                gate.run {
                    most.accumulateAndGet(running.incrementAndGet(), ::maxOf)
                    Thread.sleep(50)
                    running.decrementAndGet()
                }
                done.countDown()
            }
        }
        done.await(10, TimeUnit.SECONDS)
        pool.shutdown()
        assertEquals(0, done.count)
        assertEquals(ReportGate.PERMITS, most.get())
    }

    @Test
    fun `a failed report gives its place back`() {
        val gate = ReportGate()
        repeat(ReportGate.PERMITS + 1) { runCatching { gate.run { error("boom") } } }
        assertEquals(1, gate.run { 1 })
    }
}
