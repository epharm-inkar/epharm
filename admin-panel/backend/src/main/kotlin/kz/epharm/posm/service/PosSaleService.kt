package kz.epharm.posm.service

import kz.epharm.posm.dto.CartItemDto
import kz.epharm.posm.dto.PosSaleRequest
import kz.epharm.posm.entity.PosSaleEntity
import kz.epharm.posm.entity.PosSaleItem
import kz.epharm.posm.repository.PosSaleRepository
import kz.epharm.receipts.dto.LogSaleInput
import kz.epharm.receipts.dto.LogSaleItem
import kz.epharm.receipts.service.ReconcileService
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import org.springframework.web.server.ResponseStatusException
import java.security.MessageDigest
import java.util.HexFormat

/**
 * Приём завершённого чека из лога кассы (источник №1 сверки). Сохраняет сырой pos_sale
 * и передаёт состав в ReconcileService для подтверждения pending-бонусов.
 * Идемпотентно по saleId — повторная отправка из offline-outbox клиента не двоит сверку.
 */
@Service
class PosSaleService(
    private val posSaleRepository: PosSaleRepository,
    private val reconcileService: ReconcileService,
    private val rulesEngineService: RulesEngineService,
    private val attributionService: RecommendationAttributionService,
    @Value("\${app.posm.fiscal-artifact-trusted-sources:standardn-kkm-sdk,ofd-api}")
    trustedFiscalSourcesRaw: String,
    private val saleBonuses: RecommendationSaleBonusService,
    private val rewards: RecommendationRewardService,
) {

    private val log = LoggerFactory.getLogger(PosSaleService::class.java)
    private val trustedFiscalSources = trustedFiscalSourcesRaw
        .split(',', ';')
        .map { it.trim().lowercase() }
        .filter { it.isNotEmpty() }
        .toSet()

    @Transactional
    fun record(req: PosSaleRequest, identity: PosmPharmacistIdentity, deviceId: String? = null): Boolean {
        val sellerSource = req.validatedSellerSource(identity.reportedPharmacistId)
        saleBonuses.beforeSale(req.sessionId)
        val fiscalArtifact = validateFiscalArtifact(req)
        val existing = posSaleRepository.findById(req.saleId).orElse(null)
        if (existing != null) {
            // The structured sale can arrive before the KKM/OFD adapter publishes the exact file.
            // A retry with the same id may enrich only fiscal evidence; reconciliation and sale
            // attribution must not run twice.
            // A replay under another checkout carries that checkout in its seller and reward evidence too: the stored
            // sale stays as it is and the till gets an acknowledgement, not a 409 it retries five times.
            if (validateExistingSaleIdentity(existing, req, deviceId)) return false
            if (existing.sellerSource != sellerSource || sellerSource != null &&
                (existing.reportedPharmacistId != identity.reportedPharmacistId || existing.deviceId != deviceId ||
                    java.time.Duration.between(existing.printedAt, req.printedAt).abs() > java.time.Duration.ofMillis(1))) {
                throw ResponseStatusException(HttpStatus.CONFLICT, "Immutable receipt seller source conflicts with the stored sale")
            }
            if (existing.rewardEvidence != null || req.rewardEvidence != null) {
                val sameItems = existing.items.size == req.items.size && existing.items.zip(req.items).all { (a, b) ->
                    a.sku == b.sku.orEmpty() && a.barcode == b.barcode && a.name == b.name && a.qty == b.qty &&
                        a.price == b.price && a.total == b.total
                }
                if (!sameItems || existing.reportedPharmacistId != identity.reportedPharmacistId ||
                    existing.deviceId != deviceId || existing.captureSource != req.captureSource ||
                    java.time.Duration.between(existing.printedAt, req.printedAt).abs() > java.time.Duration.ofMillis(1) ||
                    !rewards.sameEvidence(existing.rewardEvidence, req.rewardEvidence)) {
                    throw ResponseStatusException(HttpStatus.CONFLICT, "Immutable reward sale evidence conflicts with the stored sale")
                }
                rewards.sale(existing)
            }
            if (fiscalArtifact != null && existing.artifactSha256 != null &&
                !existing.matches(fiscalArtifact)
            ) {
                log.error(
                    "pos_sale {} fiscal artifact conflict: stored={}, incoming={}",
                    req.saleId,
                    existing.artifactSha256,
                    fiscalArtifact.sha256,
                )
                throw ResponseStatusException(HttpStatus.CONFLICT, "Fiscal artifact conflicts with the stored sale")
            }
            if (fiscalArtifact != null && existing.artifactSha256 == null) {
                existing.applyFiscalArtifact(fiscalArtifact)
                if (!req.cashier.isNullOrBlank()) existing.cashier = req.cashier.trim()
                if (!req.shift.isNullOrBlank()) existing.shift = req.shift.trim()
                posSaleRepository.save(existing)
                log.info(
                    "pos_sale {} enriched with exact fiscal metadata, sha256={}",
                    req.saleId,
                    fiscalArtifact.sha256,
                )
            } else {
                log.debug("pos_sale {} уже обработан (идемпотентность)", req.saleId)
            }
            return false
        }

        // Резолвим до сохранения, чтобы pos_sales был полноценной базой соответствий:
        // pharmacyId + локальный iPartID/EAN + внутренний catalog productId.
        val cartItems = req.items.map { CartItemDto(sku = it.sku, barcode = it.barcode, name = it.name, qty = it.qty) }
        val productIds = rulesEngineService.resolveToProductIds(cartItems)

        val sale = posSaleRepository.save(
            PosSaleEntity(
                id = req.saleId,
                sessionId = req.sessionId,
                pharmacistId = req.pharmacistId,
                pharmacistName = req.pharmacistName?.trim()?.takeIf { it.isNotEmpty() },
                reportedPharmacistId = identity.reportedPharmacistId,
                reportedPharmacistName = identity.reportedPharmacistName,
                pharmacistSource = identity.source.wireValue,
                pharmacyId = req.pharmacyId,
                sourceDocumentId = req.sourceDocumentId,
                captureSource = req.captureSource?.trim()?.takeIf { it.isNotEmpty() },
                artifactFormat = fiscalArtifact?.format,
                artifactSha256 = fiscalArtifact?.sha256,
                artifactSource = fiscalArtifact?.source,
                fiscalId = fiscalArtifact?.fiscalDocumentNumber ?: req.fiscalId?.trim()?.takeIf { it.isNotEmpty() },
                fiscalSign = fiscalArtifact?.fiscalSign,
                cashRegisterRegistrationNumber = fiscalArtifact?.cashRegisterRegistrationNumber,
                ofdName = fiscalArtifact?.ofdName,
                cashier = req.cashier,
                shift = req.shift,
                totalAmount = req.totalAmount,
                items = req.items.mapIndexed { index, item ->
                    PosSaleItem(
                        sku = item.sku ?: "",
                        barcode = item.barcode,
                        name = item.name,
                        qty = item.qty,
                        price = item.price,
                        total = item.total,
                        productId = productIds[index],
                    )
                },
                printedAt = req.printedAt,
                rewardEvidence = req.rewardEvidence,
                deviceId = deviceId,
                sellerSource = sellerSource,
                sellerIin = identity.sellerIin,
            ),
        )
        if (identity.pharmacistId.isBlank()) {
            log.warn(
                "POS sale {}: Standard-N продавец не сопоставлен (pharmacy={}, reportedId={}, reportedName={})",
                req.saleId,
                req.pharmacyId,
                identity.reportedPharmacistId ?: "—",
                identity.reportedPharmacistName ?: "—",
            )
        }

        // Атрибуция показ→продажа (V032): закрываем рекомендации этой сессии, чей товар попал в чек.
        attributionService.attributeSale(sale, productIds.filterNotNull().toSet())
        if (sale.rewardEvidence == null) saleBonuses.afterSale(sale) else rewards.sale(sale)

        // A resolved id alone is not financial authority: name matches remain analytics only.
        // Preserve the existing internal/HQ legacy paths. Receipt-time RPS attribution must
        // not introduce a legacy payout route without complete reward evidence either.
        if (req.pharmacistId.isNotBlank() && req.rewardEvidence == null &&
            identity.source in setOf(PharmacistIdentitySource.POSM_INTERNAL, PharmacistIdentitySource.STANDARDN_EXPLICIT_MAPPING)) {
            // Diagnostic name matches and unverified raw SKU values cannot confirm money.
            // Resolve financial lines independently, preserving the strict EAN/SKU contract.
            val financialProductIds = rulesEngineService.resolveStrongProductIds(cartItems)
            val financialItems = req.items.mapIndexedNotNull { index, item ->
                financialProductIds[index]?.let { productId ->
                    LogSaleItem(sku = productId, qty = item.qty, price = item.price, total = item.total)
                }
            }
            if (financialItems.isNotEmpty()) {
                reconcileService.ingestLogSale(
                    LogSaleInput(
                        pharmacistId = req.pharmacistId,
                        pharmacyId = req.pharmacyId,
                        fiscalId = req.fiscalId,
                        cashier = req.cashier,
                        soldAt = req.printedAt,
                        items = financialItems,
                    ),
                )
            }
        }
        return true
    }

    /**
     * Old POSM builds sent artifactFormat=png for a locally reconstructed image. Such requests must
     * remain accepted for sale delivery, but cannot create fiscal provenance. A hash opts into the
     * exact-only contract and therefore requires the complete immutable evidence set.
     */
    private fun validateFiscalArtifact(req: PosSaleRequest): ValidatedFiscalArtifact? {
        val hash = req.artifactSha256?.trim()?.lowercase()?.takeIf { it.isNotEmpty() } ?: return null
        if (!hash.matches(Regex("[0-9a-f]{64}"))) {
            throw ResponseStatusException(HttpStatus.BAD_REQUEST, "artifactSha256 must contain 64 hex characters")
        }
        val format = req.artifactFormat.requiredFiscalField("artifactFormat").lowercase()
        if (format != "pdf" && format != "png") {
            throw ResponseStatusException(HttpStatus.BAD_REQUEST, "artifactFormat must be pdf or png")
        }
        val source = req.artifactSource.requiredFiscalField("artifactSource").lowercase()
        if (source !in trustedFiscalSources) {
            throw ResponseStatusException(HttpStatus.BAD_REQUEST, "artifactSource is not trusted")
        }
        return ValidatedFiscalArtifact(
            format = format,
            sha256 = hash,
            source = source,
            fiscalDocumentNumber = req.fiscalId.requiredFiscalField("fiscalId"),
            fiscalSign = req.fiscalSign.requiredFiscalField("fiscalSign"),
            cashRegisterRegistrationNumber =
                req.cashRegisterRegistrationNumber.requiredFiscalField("cashRegisterRegistrationNumber"),
            ofdName = req.ofdName.requiredFiscalField("ofdName"),
        )
    }

    /** true when [req] is the stored sale replayed under another checkout session. */
    private fun validateExistingSaleIdentity(existing: PosSaleEntity, req: PosSaleRequest, deviceId: String?): Boolean {
        val changedFields = buildList {
            if (existing.pharmacyId != req.pharmacyId) add("pharmacyId")
            if (existing.sessionId != req.sessionId) add("sessionId")
            if (existing.totalAmount != req.totalAmount) add("totalAmount")
            if (existing.sourceDocumentId != req.sourceDocumentId) add("sourceDocumentId")
        }
        if (changedFields.isEmpty()) return false
        // A sale id comes from the till document (DOCS.ID), not from the checkout session: the same receipt
        // captured again under another checkout (two completion signals, recovery of a missed receipt) is the
        // same sale. It is acknowledged as an already recorded duplicate: nothing is saved, credited or
        // re-attributed, and the till stops retrying it. A 409 made each till retry it five times an hour apart.
        if (changedFields == listOf("sessionId") && existing.sourceDocumentId != null && !req.sessionId.isNullOrBlank()) {
            log.info("pos_sale replay under another checkout session: saleFingerprint={} device={}",
                fingerprint(req.saleId), deviceId ?: "-")
            return true
        }
        // Field names distinguish a checkout-session replay from a monetary conflict.
        // A pseudonymous fingerprint supports authorized per-sale comparison without
        // writing raw receipt, account, pharmacy or payload values to routine logs.
        // This diagnostic does not authorize overwriting an already recorded sale.
        log.error("pos_sale identity conflict: saleFingerprint={} changedFields={}", fingerprint(req.saleId), changedFields.joinToString(","))
        throw ResponseStatusException(HttpStatus.CONFLICT, "Sale identity conflicts with the stored sale")
    }

    private fun fingerprint(saleId: String): String = HexFormat.of().formatHex(
        MessageDigest.getInstance("SHA-256").digest(saleId.toByteArray(Charsets.UTF_8)), 0, 12,
    )

    private fun String?.requiredFiscalField(name: String): String =
        this?.trim()?.takeIf { it.isNotEmpty() }
            ?: throw ResponseStatusException(HttpStatus.BAD_REQUEST, "$name is required for a fiscal artifact")

    private fun PosSaleEntity.applyFiscalArtifact(artifact: ValidatedFiscalArtifact) {
        artifactFormat = artifact.format
        artifactSha256 = artifact.sha256
        artifactSource = artifact.source
        fiscalId = artifact.fiscalDocumentNumber
        fiscalSign = artifact.fiscalSign
        cashRegisterRegistrationNumber = artifact.cashRegisterRegistrationNumber
        ofdName = artifact.ofdName
    }

    private fun PosSaleEntity.matches(artifact: ValidatedFiscalArtifact): Boolean =
        artifactFormat == artifact.format &&
            artifactSha256 == artifact.sha256 &&
            artifactSource == artifact.source &&
            fiscalId == artifact.fiscalDocumentNumber &&
            fiscalSign == artifact.fiscalSign &&
            cashRegisterRegistrationNumber == artifact.cashRegisterRegistrationNumber &&
            ofdName == artifact.ofdName

    private data class ValidatedFiscalArtifact(
        val format: String,
        val sha256: String,
        val source: String,
        val fiscalDocumentNumber: String,
        val fiscalSign: String,
        val cashRegisterRegistrationNumber: String,
        val ofdName: String,
    )

}
