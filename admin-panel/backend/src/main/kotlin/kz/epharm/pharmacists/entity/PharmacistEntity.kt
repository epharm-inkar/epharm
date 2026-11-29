package kz.epharm.pharmacists.entity

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.PrePersist
import jakarta.persistence.PreUpdate
import jakarta.persistence.Table
import java.time.Instant
import java.time.LocalDate
import org.hibernate.annotations.DynamicUpdate

enum class PharmacistTier { Silver, Gold, Platinum }
enum class PharmacistStatus { active, pending, blocked }

@Entity
@Table(name = "pharmacists")
@DynamicUpdate
class PharmacistEntity(
    @Id
    @Column(name = "id", nullable = false, length = 64)
    var id: String = "",

    @Column(name = "name", nullable = false)
    var name: String = "",

    @Column(name = "iin", nullable = false, length = 12)
    var iin: String = "",

    @Column(name = "phone", nullable = false, length = 32)
    var phone: String = "",

    @Column(name = "password_hash", length = 255)
    var passwordHash: String? = null,

    // Nullable: саморегистрированный pending-фармацевт ещё не привязан к аптеке (V019).
    // Аптеку активному профилю назначает админ либо индивидуально подтверждённая POSM-касса.
    @Column(name = "pharmacy_id", nullable = true, length = 64)
    var pharmacyId: String? = null,

    @Column(name = "pharmacy_name", nullable = true)
    var pharmacyName: String? = null,

    @Column(name = "city", nullable = false)
    var city: String = "",

    @Column(name = "tier", nullable = false, length = 16)
    var tierRaw: String = PharmacistTier.Silver.name,

    @Column(name = "receipts_30d", nullable = false)
    var receipts30d: Int = 0,

    @Column(name = "rules_accepted_30d", nullable = false)
    var rulesAccepted30d: Int = 0,

    @Column(name = "earned_30d", nullable = false)
    var earned30d: Long = 0,

    @Column(name = "balance", nullable = false)
    var balance: Long = 0,

    @Column(name = "courses_done", nullable = false)
    var coursesDone: Int = 0,

    @Column(name = "courses_total", nullable = false)
    var coursesTotal: Int = 0,

    @Column(name = "status", nullable = false, length = 32)
    var statusRaw: String = PharmacistStatus.pending.name,

    @Column(name = "joined_at", nullable = false)
    var joinedAt: LocalDate = LocalDate.now(),

    @Column(name = "created_at", nullable = false)
    var createdAt: Instant = Instant.now(),

    @Column(name = "updated_at", nullable = false)
    var updatedAt: Instant = Instant.now(),

    // Staff-auth owns these observations; a stale admin profile save must not erase them.
    @Column(name = "standard_n_iin_match_status", nullable = false, length = 8, updatable = false)
    var standardNIinMatchStatus: String = "UNKNOWN",

    @Column(name = "standard_n_iin_checked_at", insertable = false, updatable = false)
    var standardNIinCheckedAt: Instant? = null,

    @Column(name = "standard_n_identity_match_method", nullable = false, length = 8, updatable = false)
    var standardNIdentityMatchMethod: String = "NONE",

    @Column(name = "standard_n_identity_match_status", nullable = false, length = 8, updatable = false)
    var standardNIdentityMatchStatus: String = "UNKNOWN",

    @Column(name = "standard_n_identity_checked_at", insertable = false, updatable = false)
    var standardNIdentityCheckedAt: Instant? = null,

    // Where the IIN and the name came from (V126): registration, standardn, self (a pharmacist typed it and HQ
    // confirmed) or hq (an HQ edit). A card created or changed from the Standard-N directory says standardn.
    @Column(name = "iin_source", nullable = false, length = 16)
    var iinSource: String = "registration",

    @Column(name = "name_source", nullable = false, length = 16)
    var nameSource: String = "registration",

    /** The language the pharmacist chose in the cabinet: `ru`, `kk` or null when not chosen yet (V128). */
    @Column(name = "language", length = 2)
    var language: String? = null,

    /** A course reviewer's test card (V129): the lesson video winds forward and no watch-time check applies. */
    @Column(name = "course_reviewer", nullable = false)
    var courseReviewer: Boolean = false,
) {
    var tier: PharmacistTier
        get() = PharmacistTier.valueOf(tierRaw)
        set(value) { tierRaw = value.name }

    var status: PharmacistStatus
        get() = PharmacistStatus.valueOf(statusRaw)
        set(value) { statusRaw = value.name }

    @PrePersist
    fun onCreate() {
        val now = Instant.now()
        if (createdAt == Instant.EPOCH) createdAt = now
        updatedAt = now
    }

    @PreUpdate
    fun onUpdate() { updatedAt = Instant.now() }
}
