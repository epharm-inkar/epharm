package kz.epharm.posm.service

import kz.epharm.pharmacists.entity.PharmacistStatus
import kz.epharm.pharmacists.repository.PharmacistRepository
import kz.epharm.posm.repository.PosmPharmacistMappingRepository
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional

enum class PharmacistIdentitySource(val wireValue: String) {
    POSM_INTERNAL("posm_internal"),
    STANDARDN_EXPLICIT_MAPPING("standardn_explicit_mapping"),
    STANDARDN_RPS_BINDING("standardn_rps_binding"),
    STANDARDN_NAME_MATCH("standardn_name_match"),
    /** Central Standard-N directory gave the IIN of a registered ePharm pharmacist (V112). Analytics only. */
    STANDARDN_DIRECTORY("standardn_directory"),
    /** Central Standard-N directory gave the IIN; the person has no ePharm account yet. */
    STANDARDN_DIRECTORY_UNREGISTERED("standardn_directory_unregistered"),
    STANDARDN_UNMAPPED("standardn_unmapped"),
    UNRESOLVED("unresolved"),
}

data class PosmPharmacistIdentity(
    /** Trusted internal ePharm id. Empty when Standard-N identity is not mapped yet. */
    val pharmacistId: String,
    val pharmacistName: String?,
    val source: PharmacistIdentitySource,
    val reportedPharmacistId: String?,
    val reportedPharmacistName: String?,
    /** IIN of the seller when a trusted path or the central Standard-N directory knows it. */
    val sellerIin: String? = null,
)

/**
 * Resolves the cashier reported by POSM without relying on a mobile shift.
 *
 * Standard-N identifiers are preserved verbatim for diagnostics. They become a trusted bonus
 * identity only when they are already an internal id for this pharmacy, or when an exact unique
 * full-name match exists among active pharmacists assigned to the same pharmacy.
 */
@Service
class PosmPharmacistIdentityService(
    private val pharmacistRepository: PharmacistRepository,
    private val mappingRepository: PosmPharmacistMappingRepository,
    private val sourceBindings: kz.epharm.posm.staff.SourceStaffBindingService,
    private val directory: StandardNDirectoryIdentityLookup? = null,
    /** No registration (24.11.2026): creates the card from the directory on first sight. */
    private val accounts: kz.epharm.posm.self.StandardNAccountService? = null,
) {
    @Transactional(readOnly = true)
    fun resolve(
        pharmacyId: String,
        reportedPharmacistId: String?,
        reportedPharmacistName: String?,
        deviceId: String? = null,
        sourceNamespace: String? = null,
        at: java.time.Instant = java.time.Instant.now(),
        nativeSession: String? = null,
        workstation: String? = null,
        /** Receipts and recommendation requests from tills; HQ review keeps the proven paths. */
        useDirectory: Boolean = false,
    ): PosmPharmacistIdentity {
        val reportedId = reportedPharmacistId.clean()
        val reportedName = reportedPharmacistName.clean()

        val explicitlyMapped = reportedId
            ?.let { mappingRepository.findByPharmacyIdAndExternalUserIdAndActiveTrue(pharmacyId, it) }
            ?.let { pharmacistRepository.findById(it.pharmacistId).orElse(null) }
            ?.takeIf { it.status == PharmacistStatus.active && it.pharmacyId == pharmacyId }
        val bound = sourceBindings.resolve(pharmacyId, deviceId, sourceNamespace, reportedId, at, nativeSession, workstation)
        if (bound.blocksHq) return PosmPharmacistIdentity("",reportedName ?: reportedId,PharmacistIdentitySource.STANDARDN_UNMAPPED,reportedId,reportedName)
        if (explicitlyMapped != null) {
            return PosmPharmacistIdentity(
                pharmacistId = explicitlyMapped.id,
                pharmacistName = explicitlyMapped.name,
                source = PharmacistIdentitySource.STANDARDN_EXPLICIT_MAPPING,
                reportedPharmacistId = reportedId,
                reportedPharmacistName = reportedName,
                sellerIin = explicitlyMapped.iin.validIin(),
            )
        }

        if (bound.recipient != null) {
            return PosmPharmacistIdentity(bound.recipient.id, bound.recipient.name,
                PharmacistIdentitySource.STANDARDN_RPS_BINDING, reportedId, reportedName)
        }
        if (bound.exists) {
            // INK-209: an old binding without a fresh proof gives nobody the receipt, but it must not hide the
            // central directory either. The weaker paths (internal id, same name) stay closed for a bound account.
            return fromDirectory(useDirectory, pharmacyId, reportedId, reportedName)
                ?: PosmPharmacistIdentity("", reportedName, PharmacistIdentitySource.STANDARDN_UNMAPPED, reportedId, reportedName)
        }

        // A native account ID is not an ePharm account ID, even when their strings collide.
        // Preserve source-less legacy clients, but never promote explicit native provenance.
        val internal = reportedId?.takeIf { sourceNamespace == null }
            ?.let { pharmacistRepository.findById(it).orElse(null) }
        if (internal != null && internal.status == PharmacistStatus.active && internal.pharmacyId == pharmacyId) {
            return PosmPharmacistIdentity(
                pharmacistId = internal.id,
                pharmacistName = internal.name,
                source = PharmacistIdentitySource.POSM_INTERNAL,
                reportedPharmacistId = reportedId,
                reportedPharmacistName = reportedName,
            )
        }

        // A shared Standard-N account (USER_ID -1 and other negative ids: the profile's own admin login) is not a
        // person: whoever sold under it is unknown, even when the profile named it after someone (INK-209, owner
        // 29.11.2026). Only an explicit HQ mapping above may still give it a seller.
        if (reportedId.isSharedStandardNAccount()) {
            return PosmPharmacistIdentity("", reportedName ?: reportedId, PharmacistIdentitySource.STANDARDN_UNMAPPED,
                reportedId, reportedName)
        }

        fromDirectory(useDirectory, pharmacyId, reportedId, reportedName)?.let { return it }

        val nameMatch = reportedName?.let { name ->
            pharmacistRepository.findAllByPharmacyIdAndNameIgnoreCaseAndStatusRaw(
                pharmacyId = pharmacyId,
                name = name,
                statusRaw = PharmacistStatus.active.name,
            )
                .singleOrNull()
        }
        if (nameMatch != null) {
            return PosmPharmacistIdentity(
                pharmacistId = nameMatch.id,
                pharmacistName = nameMatch.name,
                source = PharmacistIdentitySource.STANDARDN_NAME_MATCH,
                reportedPharmacistId = reportedId,
                reportedPharmacistName = reportedName,
            )
        }

        return PosmPharmacistIdentity(
            pharmacistId = "",
            pharmacistName = reportedName ?: reportedId,
            source = if (reportedId != null || reportedName != null) {
                PharmacistIdentitySource.STANDARDN_UNMAPPED
            } else {
                PharmacistIdentitySource.UNRESOLVED
            },
            reportedPharmacistId = reportedId,
            reportedPharmacistName = reportedName,
        )
    }

    private fun fromDirectory(
        useDirectory: Boolean,
        pharmacyId: String,
        reportedId: String?,
        reportedName: String?,
    ): PosmPharmacistIdentity? {
        // The shared account (-1) never resolves to the person the profile named it after.
        if (reportedId.isSharedStandardNAccount()) return null
        val person = (if (useDirectory) directory?.find(pharmacyId, reportedId) else null) ?: return null
        // A person may sell in several pharmacies: the IIN, not the home pharmacy, identifies them.
        // A card still pending from the old registration is taken over by the directory person (INK-209).
        val existing = pharmacistRepository.findByIin(person.iin)
        val account = if (existing == null || existing.status == PharmacistStatus.pending) {
            accounts?.ensure(person, pharmacyId) ?: existing
        } else {
            existing
        }
        val registered = account?.takeIf { it.status == PharmacistStatus.active }
        return PosmPharmacistIdentity(
            pharmacistId = registered?.id.orEmpty(),
            pharmacistName = registered?.name ?: person.fullName,
            source = if (registered != null) {
                PharmacistIdentitySource.STANDARDN_DIRECTORY
            } else {
                PharmacistIdentitySource.STANDARDN_DIRECTORY_UNREGISTERED
            },
            reportedPharmacistId = reportedId,
            reportedPharmacistName = reportedName,
            sellerIin = person.iin.validIin(),
        )
    }

    private fun String?.clean(): String? = this?.trim()?.takeIf { it.isNotEmpty() }?.take(255)

    private fun String?.isSharedStandardNAccount(): Boolean = this?.toLongOrNull()?.let { it < 0 } == true

    private fun String?.validIin(): String? = this?.trim()?.takeIf { IIN.matches(it) }

    private companion object {
        val IIN = Regex("^[0-9]{12}$")
    }
}
