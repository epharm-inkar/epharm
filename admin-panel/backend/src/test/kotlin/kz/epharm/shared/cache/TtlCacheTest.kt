package kz.epharm.shared.cache

import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import java.time.Duration
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

class TtlCacheTest {
    private var now = 0L
    private val cache = TtlCache<String, Int>(Duration.ofMinutes(5), maxEntries = 2) { now }

    @Test
    fun `serves the cached value within the ttl and loads again after it`() {
        val loads = AtomicInteger()
        assertThat(cache.get("a") { loads.incrementAndGet() }).isEqualTo(1)
        now += Duration.ofMinutes(4).toNanos()
        assertThat(cache.get("a") { loads.incrementAndGet() }).isEqualTo(1)
        now += Duration.ofMinutes(2).toNanos()
        assertThat(cache.get("a") { loads.incrementAndGet() }).isEqualTo(2)
    }

    @Test
    fun `a failed load is not cached`() {
        assertThatThrownBy { cache.get("a") { error("database timeout") } }.hasMessage("database timeout")
        assertThat(cache.get("a") { 7 }).isEqualTo(7)
    }

    @Test
    fun `keeps at most maxEntries keys`() {
        cache.get("a") { 1 }
        now += 1
        cache.get("b") { 2 }
        now += 1
        cache.get("c") { 3 }
        assertThat(cache.get("a") { 10 }).isEqualTo(10)
    }

    @Test
    fun `concurrent callers of one key share a single load`() {
        val real = TtlCache<String, Int>(Duration.ofMinutes(5))
        val loads = AtomicInteger()
        val started = CountDownLatch(1)
        val release = CountDownLatch(1)
        val pool = Executors.newFixedThreadPool(4)
        val results = (1..4).map {
            pool.submit<Int> {
                real.get("period") {
                    loads.incrementAndGet()
                    started.countDown()
                    release.await(5, TimeUnit.SECONDS)
                    42
                }
            }
        }
        started.await(5, TimeUnit.SECONDS)
        Thread.sleep(100)
        release.countDown()
        assertThat(results.map { it.get(5, TimeUnit.SECONDS) }).containsOnly(42)
        assertThat(loads.get()).isEqualTo(1)
        pool.shutdown()
    }
}
