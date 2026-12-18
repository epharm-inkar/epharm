package kz.epharm.posm

import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import io.mockk.every
import io.mockk.Called
import io.mockk.mockk
import io.mockk.verify
import kz.epharm.posm.dto.PosSaleItemDto
import kz.epharm.posm.dto.PosSaleRequest
import kz.epharm.posm.dto.SaleSellerSource
import kz.epharm.posm.entity.PosSaleEntity
import kz.epharm.posm.repository.PosSaleRepository
import kz.epharm.posm.service.PharmacistIdentitySource
import kz.epharm.posm.service.PosSaleService
import kz.epharm.posm.service.PosmPharmacistIdentity
import kz.epharm.posm.service.RecommendationAttributionService
import kz.epharm.posm.service.RecommendationSaleBonusService
import kz.epharm.posm.service.RecommendationRewardService
import kz.epharm.posm.service.RulesEngineService
import kz.epharm.receipts.service.ReconcileService
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource
import org.junit.jupiter.params.provider.EnumSource
import org.slf4j.LoggerFactory
import org.springframework.http.HttpStatus
import org.springframework.web.server.ResponseStatusException
import java.time.Instant
import java.util.Optional

/** Isolated repository fakes; no database, sockets, production payload or financial repair. */
class PosSaleIdentityConflictTest {
    private val repository = mockk<PosSaleRepository>()
    private val reconcile = mockk<ReconcileService>()
    private val rules = mockk<RulesEngineService>()
    private val attribution = mockk<RecommendationAttributionService>()
    private val bonuses = mockk<RecommendationSaleBonusService>(relaxed = true)
    private val rewards = mockk<RecommendationRewardService>()
    private val service = PosSaleService(repository, reconcile, rules, attribution, "standardn-kkm-sdk,ofd-api", bonuses, rewards)
    private val identity = PosmPharmacistIdentity("", null, PharmacistIdentitySource.UNRESOLVED, null, null)
    private val request = PosSaleRequest(
        saleId = "DEV-SALE-NOT-REAL", pharmacyId = "DEV-PHARMACY-NOT-REAL", sessionId = "DEV-SESSION-NOT-REAL",
        sourceDocumentId = 17, totalAmount = 1234, printedAt = Instant.parse("2026-11-09T00:00:00Z"),
    )
    private val existing = PosSaleEntity(
        id = request.saleId, pharmacyId = request.pharmacyId, sessionId = request.sessionId,
        sourceDocumentId = request.sourceDocumentId, totalAmount = request.totalAmount, printedAt = request.printedAt,
    )
    private val diagnosticPrefix = "pos_sale identity conflict: saleFingerprint=60c5262cc8b8ad883991013d changedFields="

    @ParameterizedTest
    @ValueSource(strings = ["pharmacyId", "totalAmount", "sourceDocumentId"])
    fun `each identity mismatch remains a 409 without overwriting or crediting`(field: String) {
        val changed = when (field) {
            "pharmacyId" -> request.copy(pharmacyId = "OTHER-PHARMACY")
            "totalAmount" -> request.copy(totalAmount = 9999)
            else -> request.copy(sourceDocumentId = 99)
        }
        val messages = captureLogs { reject(changed) }
        assertEquals(listOf(diagnosticPrefix + field), messages)
        assertEquals(request.pharmacyId, existing.pharmacyId)
        assertEquals(request.sessionId, existing.sessionId)
        assertEquals(request.totalAmount, existing.totalAmount)
        assertEquals(request.sourceDocumentId, existing.sourceDocumentId)
    }

    @ParameterizedTest
    @ValueSource(strings = ["sessionId", "sourceDocumentId"])
    fun `missing context cannot silently turn a conflict into an accepted duplicate`(field: String) {
        val changed = if (field == "sessionId") request.copy(sessionId = null) else request.copy(sourceDocumentId = null)
        assertEquals(listOf(diagnosticPrefix + field), captureLogs { reject(changed) })
    }

    @Test
    fun `same till document under another checkout session is an acknowledged duplicate, nothing saved or credited`() {
        every { repository.findById(request.saleId) } returns Optional.of(existing)
        val messages = captureLogs { assertFalse(service.record(request.copy(sessionId = "OTHER-CHECKOUT"), identity, "device")) }
        assertEquals(emptyList<String>(), messages)
        assertEquals(request.sessionId, existing.sessionId)
        verify(exactly = 0) { repository.save(any()) }
        verify { reconcile wasNot Called; rules wasNot Called; attribution wasNot Called; rewards wasNot Called }
        verify(exactly = 0) { bonuses.afterSale(any()) }
    }

    @Test
    fun `replay under another checkout with its own seller source and reward evidence is acknowledged, not a 409`() {
        val source = SaleSellerSource("a".repeat(64), "17", 41, "ws")
        existing.sellerSource = source
        existing.reportedPharmacistId = "17"
        existing.deviceId = "device"
        every { repository.findById(request.saleId) } returns Optional.of(existing)
        val replay = request.copy(sessionId = "OTHER-CHECKOUT", sellerSource = source.copy(nativeSessionId = 42),
            printedAt = request.printedAt.plusSeconds(5))
        assertFalse(service.record(replay, identity.copy(reportedPharmacistId = "17"), "other-device"))
        verify(exactly = 0) { repository.save(any()) }
        verify { reconcile wasNot Called; rules wasNot Called; attribution wasNot Called; rewards wasNot Called }
        verify(exactly = 0) { bonuses.afterSale(any()) }
    }

    @Test
    fun `another checkout session with another total or no till document stays a 409`() {
        assertEquals(listOf(diagnosticPrefix + "sessionId,totalAmount"),
            captureLogs { reject(request.copy(sessionId = "OTHER-CHECKOUT", totalAmount = 9999)) })
        val withoutDocument = PosSaleEntity(id = request.saleId, pharmacyId = request.pharmacyId,
            sessionId = request.sessionId, sourceDocumentId = null, totalAmount = request.totalAmount, printedAt = request.printedAt)
        every { repository.findById(request.saleId) } returns Optional.of(withoutDocument)
        assertEquals(HttpStatus.CONFLICT, assertThrows(ResponseStatusException::class.java) {
            service.record(request.copy(sessionId = "OTHER-CHECKOUT", sourceDocumentId = null), identity)
        }.statusCode)
    }

    @Test
    fun `combined conflict logs only constant field names and no identifiers names or money`() {
        val changed = request.copy(pharmacyId = "SENSITIVE-PHARMACY", sessionId = "SENSITIVE-SESSION", totalAmount = 9999,
            sourceDocumentId = 99, pharmacistName = "SENSITIVE-PERSON", cashier = "SENSITIVE-CASHIER")
        assertEquals(listOf(diagnosticPrefix + "pharmacyId,sessionId,totalAmount,sourceDocumentId"),
            captureLogs { reject(changed) })
    }

    @Test
    fun `conflict fingerprint is stable across retries and distinct for different receipt ids`() {
        val changed = request.copy(totalAmount = 9999)
        val replay = captureLogs { reject(changed); reject(changed) }
        assertEquals(listOf(diagnosticPrefix + "totalAmount", diagnosticPrefix + "totalAmount"), replay)
        val another = changed.copy(saleId = "DEV-OTHER-SALE-NOT-REAL")
        val anotherExisting = PosSaleEntity(id = another.saleId, pharmacyId = request.pharmacyId,
            sessionId = request.sessionId, sourceDocumentId = request.sourceDocumentId, totalAmount = request.totalAmount)
        every { repository.findById(another.saleId) } returns Optional.of(anotherExisting)
        val other = captureLogs { reject(another) }
        assertEquals(listOf("pos_sale identity conflict: saleFingerprint=dae0b8ddab8017c6a1a564a4 changedFields=totalAmount"), other)
    }

    @Test
    fun `unchanged retry is still idempotent without save reconciliation attribution or new credits`() {
        every { repository.findById(request.saleId) } returns Optional.of(existing)
        assertFalse(service.record(request, identity))
        verify(exactly = 0) { repository.save(any()) }
        verify { reconcile wasNot Called; rules wasNot Called; attribution wasNot Called }
        verify(exactly = 0) { bonuses.afterSale(any()) }
    }

    private fun reject(changed: PosSaleRequest) {
        every { repository.findById(request.saleId) } returns Optional.of(existing)
        val error = assertThrows(ResponseStatusException::class.java) { service.record(changed, identity) }
        assertEquals(HttpStatus.CONFLICT, error.statusCode)
        assertEquals("Sale identity conflicts with the stored sale", error.reason)
        verify(exactly = 0) { repository.save(any()) }
        verify { reconcile wasNot Called; rules wasNot Called; attribution wasNot Called }
        verify(exactly = 0) { bonuses.afterSale(any()) }
    }

    @Test
    fun `ordinary seller source is immutable and cannot retroactively attribute a legacy sale`() {
        val source = SaleSellerSource("a".repeat(64), "17", 41, "ws")
        val bound = identity.copy(reportedPharmacistId = "17")
        every { repository.findById(request.saleId) } returns Optional.of(existing)
        // Existing historical receipt cannot be enriched with a later identity proof.
        assertEquals(HttpStatus.CONFLICT, assertThrows(ResponseStatusException::class.java) {
            service.record(request.copy(sellerSource = source), bound, "device")
        }.statusCode)
        existing.sellerSource = source
        existing.reportedPharmacistId = "17"
        existing.deviceId = "device"
        assertFalse(service.record(request.copy(sellerSource = source), bound, "device"))
        for (changed in listOf(null, source.copy(sourceNamespace = "b".repeat(64)),
            source.copy(nativeSessionId = 42), source.copy(workstationId = "other"))) {
            assertEquals(HttpStatus.CONFLICT, assertThrows(ResponseStatusException::class.java) {
                service.record(request.copy(sellerSource = changed), bound, "device")
            }.statusCode)
        }
        assertEquals(HttpStatus.CONFLICT, assertThrows(ResponseStatusException::class.java) {
            service.record(request.copy(sellerSource = source), bound, "other-device")
        }.statusCode)
        assertEquals(HttpStatus.CONFLICT, assertThrows(ResponseStatusException::class.java) {
            service.record(request.copy(sellerSource = source, printedAt = request.printedAt.plusSeconds(1)), bound, "device")
        }.statusCode)
        verify(exactly = 0) { repository.save(any()) }
        verify { reconcile wasNot Called; rules wasNot Called; attribution wasNot Called; rewards wasNot Called }
        verify(exactly = 0) { bonuses.afterSale(any()) }
    }

    @Test
    fun `ordinary RPS attribution persists source but never enters legacy reconciliation or reward credit`() {
        val source = SaleSellerSource("a".repeat(64), "17", 41, "ws")
        val resolved = identity.copy(pharmacistId = "person", source = PharmacistIdentitySource.STANDARDN_RPS_BINDING,
            reportedPharmacistId = "17")
        val captured = io.mockk.slot<PosSaleEntity>()
        every { repository.findById(request.saleId) } returns Optional.empty()
        every { rules.resolveToProductIds(emptyList()) } returns emptyList()
        every { repository.save(capture(captured)) } answers { firstArg<PosSaleEntity>() }
        every { attribution.attributeSale(any(), emptySet()) } returns Unit

        org.junit.jupiter.api.Assertions.assertTrue(service.record(
            request.copy(pharmacistId = "person", sellerSource = source), resolved, "device"))
        assertEquals(source, captured.captured.sellerSource)
        assertEquals("person", captured.captured.pharmacistId)
        assertEquals("17", captured.captured.reportedPharmacistId)
        assertEquals("standardn_rps_binding", captured.captured.pharmacistSource)
        verify { reconcile wasNot Called; rewards wasNot Called }
    }

    @ParameterizedTest
    @EnumSource(PharmacistIdentitySource::class)
    fun `only legacy internal and explicit mapping identities may financially confirm a pending`(source: PharmacistIdentitySource) {
        val resolved = identity.copy(pharmacistId = "person", pharmacistName = "Synthetic Person", source = source,
            reportedPharmacistId = "17", reportedPharmacistName = "Synthetic Person")
        val captured = io.mockk.slot<PosSaleEntity>()
        val item = PosSaleItemDto(sku = "synthetic-local", qty = 1.0, price = 1234, total = 1234)
        every { repository.findById(request.saleId) } returns Optional.empty()
        every { rules.resolveToProductIds(any()) } returns listOf("synthetic-product")
        every { rules.resolveStrongProductIds(any()) } returns listOf("synthetic-product")
        every { repository.save(capture(captured)) } answers { firstArg<PosSaleEntity>() }
        every { attribution.attributeSale(any(), setOf("synthetic-product")) } returns Unit
        every { reconcile.ingestLogSale(any()) } returns Unit

        org.junit.jupiter.api.Assertions.assertTrue(service.record(request.copy(pharmacistId = "person", items = listOf(item)), resolved, "device"))
        // Diagnostic attribution remains available even when it is not financial authority.
        assertEquals("person", captured.captured.pharmacistId)
        assertEquals(source.wireValue, captured.captured.pharmacistSource)
        verify(exactly = 1) { attribution.attributeSale(any(), setOf("synthetic-product")) }
        val trusted = source in setOf(PharmacistIdentitySource.POSM_INTERNAL, PharmacistIdentitySource.STANDARDN_EXPLICIT_MAPPING)
        verify(exactly = if (trusted) 1 else 0) { reconcile.ingestLogSale(any()) }
        verify(exactly = if (trusted) 1 else 0) { rules.resolveStrongProductIds(any()) }
        verify { rewards wasNot Called }
    }

    private fun captureLogs(action: () -> Unit): List<String> {
        val logger = LoggerFactory.getLogger(PosSaleService::class.java) as Logger
        val appender = ListAppender<ILoggingEvent>().apply { start() }
        logger.addAppender(appender)
        return try {
            action()
            appender.list.filter { it.formattedMessage.startsWith("pos_sale identity conflict:") }.map { it.formattedMessage }
        } finally {
            logger.detachAppender(appender)
            appender.stop()
        }
    }
}
