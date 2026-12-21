package kz.epharm.mobile.auth.service

import kz.epharm.auth.dto.AuthTokens
import kz.epharm.auth.dto.RefreshResponse
import kz.epharm.auth.service.JwtService
import kz.epharm.mobile.auth.dto.MeDto
import kz.epharm.mobile.auth.dto.ActivationStatusResponse
import kz.epharm.mobile.auth.dto.ActivationVerifyResponse
import kz.epharm.mobile.auth.dto.MobileAuthResponse
import kz.epharm.mobile.auth.dto.SmsRequestResponse
import kz.epharm.mobile.auth.dto.VerifySmsResponse
import kz.epharm.pharmacists.entity.PharmacistEntity
import kz.epharm.pharmacists.entity.PharmacistStatus
import kz.epharm.pharmacists.entity.PharmacistTier
import kz.epharm.pharmacists.repository.PharmacistRepository
import kz.epharm.pharmacists.repository.StandardNPharmacistRepository
import kz.epharm.pharmacists.service.PharmacistPhoneOwners
import kz.epharm.shared.PhoneUtil
import kz.epharm.shared.error.AppException
import kz.epharm.shared.error.ErrorCode
import org.springframework.http.HttpStatus
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/**
 * Бизнес-логика аутентификации мобильного приложения фармацевта.
 *
 * Флоу (решение пользователя — саморегистрация → pending → активация админом):
 *   1. requestSms  — выдать OTP на номер.
 *   2. verifySms   — сверить код. Номер уже фармацевта → сразу токены. Новый → registered=false.
 *   3. register    — для нового номера: ФИО+ИИН → pharmacist(status=pending) → токены.
 *   4. refresh / logout / me — стандартный JWT-цикл под роль PHARMACIST.
 */
@Service
class MobileAuthService(
    private val staffPhoneLock: kz.epharm.posm.staff.StaffPhoneLock,
    private val otpService: OtpService,
    private val pharmacistRepository: PharmacistRepository,
    private val standardNPharmacistRepository: StandardNPharmacistRepository,
    private val passwordEncoder: PasswordEncoder,
    private val jwtService: JwtService,
    private val mobileRefreshTokenService: MobileRefreshTokenService,
    private val credentialVault: kz.epharm.learnercredentials.LearnerPasswordVault,
    private val phoneOwners: PharmacistPhoneOwners,
    private val cabinetLinks: CabinetLinkService? = null,
    /** A cabinet opened from a till (shared computer) stays signed in for one shift at most. */
    @org.springframework.beans.factory.annotation.Value("\${app.posm.cabinet-session-hours:12}")
    private val cabinetSessionHours: Long = 12,
) {

    /** One-time link from the till (no password): opens the cabinet signed in as the person known from Standard-N. */
    @Transactional
    fun loginWithCabinetLink(token: String): MobileAuthResponse {
        val pharmacistId = cabinetLinks?.consume(token)
            ?: throw AppException(ErrorCode.INVALID_CREDENTIALS, "Ссылка устарела. Откройте кабинет заново кнопкой на кассе", HttpStatus.UNAUTHORIZED)
        val pharmacist = pharmacistRepository.findById(pharmacistId).orElseThrow {
            AppException(ErrorCode.USER_NOT_FOUND, "Фармацевт не найден", HttpStatus.UNAUTHORIZED)
        }
        ensureNotBlocked(pharmacist)
        val now = Instant.now()
        val sessionEndsAt = now.plus(java.time.Duration.ofHours(cabinetSessionHours.coerceIn(1, 24)))
        return MobileAuthResponse(tokens = issueTokens(pharmacist, now, sessionEndsAt), pharmacist = MeDto.of(pharmacist))
    }

    @Transactional
    fun login(rawIin: String, password: String): MobileAuthResponse =
        passwordLogin(pharmacistRepository.findByIinForUpdate(rawIin.trim()), password, "Неверный ИИН или пароль")

    /**
     * Sign-in by the phone the pharmacist saved at the till (owner's decision 25.11.2026), with the same password
     * checks as by IIN. The number must belong to exactly one card: a number two cards share signs in nobody, with
     * the same refusal as a wrong password. The card is locked like the IIN login and its number checked again.
     */
    @Transactional
    fun loginByPhone(rawPhone: String, password: String): MobileAuthResponse {
        val phone = PhoneUtil.canonicalOrNull(rawPhone)
        val ownerId = phone?.let { phoneOwners.owners(it).singleOrNull()?.id }
        val pharmacist = ownerId?.let(pharmacistRepository::findByIdForUpdate)
            ?.takeIf { PhoneUtil.normalize(it.phone) == phone }
        return passwordLogin(pharmacist, password, "Неверный номер телефона или пароль")
    }

    private fun passwordLogin(pharmacist: PharmacistEntity?, password: String, refusal: String): MobileAuthResponse {
        if (pharmacist == null) throw AppException(ErrorCode.INVALID_CREDENTIALS, refusal, HttpStatus.UNAUTHORIZED)
        ensureNotBlocked(pharmacist)
        val passwordHash = pharmacist.passwordHash
        if (passwordHash.isNullOrBlank() || !passwordEncoder.matches(password, passwordHash)) {
            throw AppException(ErrorCode.INVALID_CREDENTIALS, refusal, HttpStatus.UNAUTHORIZED)
        }
        credentialVault.capture(pharmacist.id,passwordHash,password)
        return MobileAuthResponse(tokens = issueTokens(pharmacist), pharmacist = MeDto.of(pharmacist))
    }

    @Transactional(readOnly = true)
    fun activationStatus(rawIin: String): ActivationStatusResponse {
        val identity = findActivationIdentity(rawIin)
        val pharmacist = identity.pharmacist
        return ActivationStatusResponse(
            passwordSet = !pharmacist?.passwordHash.isNullOrBlank(),
            phoneMasked = pharmacist?.phone?.takeIf(String::isNotBlank)?.let(PhoneUtil::mask) ?: "",
        )
    }

    @Transactional
    @kz.epharm.mobile.auth.service.OtpTransactionAdmission
    fun requestActivationSms(rawIin: String, rawPhone: String): SmsRequestResponse {
        val identity = findActivationIdentity(rawIin)
        val phone = resolveActivationPhone(identity, rawPhone)
        identity.pharmacist?.let(::ensurePasswordNotSet)
        val requested = otpService.request(phone)
        return SmsRequestResponse(
            sent = true,
            phoneMasked = PhoneUtil.mask(phone),
            ttlSeconds = requested.ttlSeconds,
            devCode = requested.devCode,
        )
    }

    @Transactional
    @kz.epharm.mobile.auth.service.OtpTransactionAdmission
    fun verifyActivationSms(rawIin: String, rawPhone: String, code: String): ActivationVerifyResponse {
        val identity = findActivationIdentity(rawIin)
        val phone = resolveActivationPhone(identity, rawPhone)
        identity.pharmacist?.let(::ensurePasswordNotSet)
        otpService.verify(phone, code)
        return ActivationVerifyResponse(verified = true, phoneMasked = PhoneUtil.mask(phone))
    }

    @Transactional
    @kz.epharm.mobile.auth.service.OtpTransactionAdmission
    fun setInitialPassword(rawIin: String, rawPhone: String, password: String): MobileAuthResponse {
        // Validate before taking locks or consuming a proof: POSM must accept the same credential.
        kz.epharm.shared.validation.PharmacistPasswordPolicy.requireValid(password, 8)
        // Lock before loading the account: a concurrent staff activation must not be overwritten.
        staffPhoneLock.lock(PhoneUtil.normalize(rawPhone))
        val identity = findActivationIdentity(rawIin,lock=true)
        val phone = resolveActivationPhone(identity, rawPhone)
        identity.pharmacist?.let(::ensurePasswordNotSet)
        otpService.requireVerified(phone)
        val pharmacist = identity.pharmacist ?: PharmacistEntity(
            id = generateId(),
            name = identity.standardNName!!,
            iin = identity.iin,
            phone = phone,
            pharmacyId = null,
            pharmacyName = null,
            city = identity.standardNCity.orEmpty(),
            joinedAt = LocalDate.now(),
        ).also {
            it.tier = PharmacistTier.Silver
            it.status = PharmacistStatus.pending
        }
        if (pharmacist.phone.isBlank()) pharmacist.phone = phone
        pharmacist.passwordHash = passwordEncoder.encode(password)
        val saved = pharmacistRepository.saveAndFlush(pharmacist)
        credentialVault.capture(saved.id,saved.passwordHash!!,password)
        otpService.consume(phone)
        return MobileAuthResponse(tokens = issueTokens(saved), pharmacist = MeDto.of(saved))
    }

    @Transactional
    @kz.epharm.mobile.auth.service.OtpTransactionAdmission
    fun requestSms(rawPhone: String): SmsRequestResponse {
        val phone = PhoneUtil.normalize(rawPhone)
        val requested = otpService.request(phone)
        return SmsRequestResponse(
            sent = true,
            phoneMasked = PhoneUtil.mask(phone),
            ttlSeconds = requested.ttlSeconds,
            devCode = requested.devCode,
        )
    }

    @Transactional
    @kz.epharm.mobile.auth.service.OtpTransactionAdmission
    fun verifySms(rawPhone: String, code: String): VerifySmsResponse {
        val phone = PhoneUtil.normalize(rawPhone)
        otpService.verify(phone, code)
        staffPhoneLock.lock(phone)
        otpService.requireVerified(phone)

        val pharmacist = pharmacistRepository.findByPhone(phone)
            ?: return VerifySmsResponse(registered = false, tokens = null, pharmacist = null)

        ensureNotBlocked(pharmacist)
        // Существующий фармацевт — OTP больше не нужен.
        otpService.consume(phone)
        return VerifySmsResponse(
            registered = true,
            tokens = issueTokens(pharmacist),
            pharmacist = MeDto.of(pharmacist),
        )
    }

    @Transactional
    @kz.epharm.mobile.auth.service.OtpTransactionAdmission
    fun register(rawPhone: String, fio: String, iin: String): MobileAuthResponse {
        val phone = PhoneUtil.normalize(rawPhone)
        // Номер должен быть подтверждён недавно (окно из OtpService).
        otpService.requireVerified(phone)

        pharmacistRepository.findByPhone(phone)?.let {
            throw AppException(ErrorCode.CONFLICT, "Этот номер уже зарегистрирован", HttpStatus.CONFLICT)
        }
        pharmacistRepository.findByIin(iin.trim())?.let {
            throw AppException(ErrorCode.CONFLICT, "Этот ИИН уже зарегистрирован", HttpStatus.CONFLICT)
        }

        val entity = PharmacistEntity(
            id = generateId(),
            name = fio.trim(),
            iin = iin.trim(),
            phone = phone,
            // Аптека ещё не назначена — её привяжет админ при активации.
            pharmacyId = null,
            pharmacyName = null,
            city = "",
            joinedAt = LocalDate.now(),
        ).also {
            it.tier = PharmacistTier.Silver
            it.status = PharmacistStatus.pending
        }
        val saved = pharmacistRepository.save(entity)
        otpService.consume(phone)

        return MobileAuthResponse(tokens = issueTokens(saved), pharmacist = MeDto.of(saved))
    }

    @Transactional
    fun refresh(rawRefreshToken: String): RefreshResponse {
        val pharmacistId = mobileRefreshTokenService.pharmacistIdOf(rawRefreshToken)
            ?: throw AppException(
                ErrorCode.INVALID_REFRESH_TOKEN,
                "Refresh-токен недействителен или истёк",
                HttpStatus.UNAUTHORIZED,
            )
        val pharmacist = pharmacistRepository.findByIdForUpdate(pharmacistId) ?: throw AppException(ErrorCode.USER_NOT_FOUND, "Фармацевт не найден", HttpStatus.UNAUTHORIZED)
        val now = Instant.now()
        val rotated = mobileRefreshTokenService.rotateSession(rawRefreshToken, now)
            ?.takeIf { it.pharmacistId == pharmacist.id }
            ?: throw AppException(ErrorCode.INVALID_REFRESH_TOKEN, "Refresh-токен недействителен или истёк", HttpStatus.UNAUTHORIZED)
        if (pharmacist.status == PharmacistStatus.blocked) {
            mobileRefreshTokenService.revokeAllForPharmacist(pharmacist.id)
            throw AppException(ErrorCode.PHARMACIST_BLOCKED, "Аккаунт заблокирован", HttpStatus.FORBIDDEN)
        }
        return RefreshResponse(tokens = issueTokens(pharmacist, now, rotated.sessionEndsAt))
    }

    @Transactional
    fun logout(pharmacistId: String) {
        mobileRefreshTokenService.revokeAllForPharmacist(pharmacistId)
    }

    @Transactional(readOnly = true)
    fun me(pharmacistId: String): MeDto {
        val pharmacist = pharmacistRepository.findById(pharmacistId).orElseThrow {
            AppException(ErrorCode.USER_NOT_FOUND, "Фармацевт не найден", HttpStatus.UNAUTHORIZED)
        }
        return MeDto.of(pharmacist)
    }

    /** Internal caller has atomically consumed an account/password-bound recovery grant. */
    @Transactional
    internal fun issueAfterVerifiedPasswordReset(pharmacistId: String): MobileAuthResponse {
        val pharmacist = pharmacistRepository.findById(pharmacistId).orElseThrow {
            AppException(ErrorCode.USER_NOT_FOUND, "Фармацевт не найден", HttpStatus.UNAUTHORIZED)
        }
        ensureNotBlocked(pharmacist)
        return MobileAuthResponse(tokens = issueTokens(pharmacist), pharmacist = MeDto.of(pharmacist))
    }

    // ── helpers ──────────────────────────────────────────────────────────────

    private fun ensureNotBlocked(pharmacist: PharmacistEntity) {
        if (pharmacist.status == PharmacistStatus.blocked) {
            throw AppException(ErrorCode.PHARMACIST_BLOCKED, "Аккаунт заблокирован", HttpStatus.FORBIDDEN)
        }
    }

    private fun findActivationIdentity(rawIin: String,lock:Boolean=false): ActivationIdentity {
        val iin = rawIin.trim()
        (if(lock) pharmacistRepository.findByIinForUpdate(iin) else pharmacistRepository.findByIin(iin))?.let {
            ensureNotBlocked(it)
            return ActivationIdentity(iin = iin, pharmacist = it)
        }
        val source = standardNPharmacistRepository
            .findFirstByIinAndSourceStatusOrderBySourceProfileIdAsc(iin, 0)
            ?: throw AppException(
                ErrorCode.INVALID_CREDENTIALS,
                "Фармацевт с таким ИИН не найден",
                HttpStatus.UNAUTHORIZED,
            )
        return ActivationIdentity(
            iin = iin,
            standardNName = source.fullName,
            standardNCity = source.profileCity,
        )
    }

    private fun resolveActivationPhone(identity: ActivationIdentity, rawPhone: String): String {
        identity.pharmacist?.takeIf { it.phone.isNotBlank() }?.let { return requireBoundPhone(it, rawPhone) }
        // INK-600, 18.12.2026: a card without a phone (made from Standard-N) and a Standard-N person without a card are no
        // longer activated here. The IIN alone is no proof of the person, so whoever knew it could bind their own number
        // and take the cabinet with its earnings. The number is bound at the till, where Standard-N knows who is signed in
        // (block «Заполните профиль», PosmSelfService), as the web cabinet has done since 25.11.2026.
        throw AppException(
            ErrorCode.FORBIDDEN,
            "Номер телефона привязывается на кассе: значок ePharm у часов, блок «Заполните профиль»",
            HttpStatus.FORBIDDEN,
        )
    }

    private fun requireBoundPhone(pharmacist: PharmacistEntity, rawPhone: String): String {
        val phone = PhoneUtil.normalize(rawPhone)
        val boundPhone = PhoneUtil.normalize(pharmacist.phone)
        if (phone != boundPhone) {
            throw AppException(
                ErrorCode.INVALID_CREDENTIALS,
                "ИИН и номер телефона не совпадают",
                HttpStatus.UNAUTHORIZED,
            )
        }
        return phone
    }

    private fun ensurePasswordNotSet(pharmacist: PharmacistEntity) {
        if (!pharmacist.passwordHash.isNullOrBlank()) {
            throw AppException(
                ErrorCode.CONFLICT,
                "Пароль для этого ИИН уже создан. Войдите по ИИН и паролю",
                HttpStatus.CONFLICT,
            )
        }
    }

    private data class ActivationIdentity(
        val iin: String,
        val pharmacist: PharmacistEntity? = null,
        val standardNName: String? = null,
        val standardNCity: String? = null,
    )

    private fun issueTokens(pharmacist: PharmacistEntity, now: Instant = Instant.now(), sessionEndsAt: Instant? = null): AuthTokens {
        val access = jwtService.issuePharmacistToken(pharmacist.id, pharmacist.name, pharmacist.phone, now)
        val refresh = mobileRefreshTokenService.issue(pharmacist.id, now, sessionEndsAt)
        return AuthTokens(
            accessToken = access,
            accessTokenExpiresAt = now.plus(jwtService.accessTtl),
            refreshToken = refresh.raw,
            refreshTokenExpiresAt = refresh.expiresAt,
        )
    }

    private fun generateId(): String = "u_${UUID.randomUUID().toString().substring(0, 8)}"
}
