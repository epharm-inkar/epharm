package kz.epharm.shared.error

import org.springframework.http.HttpStatus

/**
 * Доменное исключение бизнес-слоя. Содержит ErrorCode для машинной идентификации
 * на фронте + HTTP status.
 */
class AppException(
    val code: ErrorCode,
    message: String,
    val status: HttpStatus = HttpStatus.BAD_REQUEST,
    cause: Throwable? = null,
    val retryAfterSeconds: Long? = null,
    val retryAction: RetryAction? = null,
) : RuntimeException(message, cause)

enum class RetryAction { REQUEST_NEW_OTP }

/**
 * Машинные коды ошибок. Фронт может switch'ить по ним для локализации/UX.
 */
enum class ErrorCode {
    INVALID_CREDENTIALS,
    INVALID_REFRESH_TOKEN,
    USER_NOT_FOUND,
    USER_NOT_ACTIVE,
    VALIDATION_FAILED,
    UNAUTHORIZED,
    FORBIDDEN,
    NOT_FOUND,
    CONFLICT,
    COMPLETE_PROFILE,
    INTERNAL,

    // Внешний сервис (Medusa-витрина Module 3) недоступен/ответил ошибкой.
    // Мобилка switch'ит по нему → показывает «каталог временно недоступен» + кнопку «Повторить».
    UPSTREAM_UNAVAILABLE,

    // Мобильная аутентификация (OTP-флоу). Фронт-мобилка switch'ит по ним для UX.
    OTP_NOT_REQUESTED,
    OTP_EXPIRED,
    OTP_INVALID,
    OTP_TOO_MANY_ATTEMPTS,
    OTP_NOT_VERIFIED,
    // Повторный запрос кода раньше кулдауна (анти-спам: реальные SMS платные).
    OTP_RESEND_TOO_SOON,
    // SMS-провайдер недоступен/отклонил отправку — код не ушёл, OTP-строка откатана.
    SMS_SEND_FAILED,
    // Внешний провайдер принял SMS-запрос, но временно недоступен на этапе проверки кода.
    OTP_PROVIDER_UNAVAILABLE,
    PHARMACIST_BLOCKED,
    // POSM assignment diagnostics are disclosed only after successful employee password proof.
    STAFF_PHARMACY_ASSIGNMENT_REQUIRED,
    STAFF_PHARMACY_MISMATCH,

    // The Standard-N user at a till is not a known person yet: no IIN in the central directory and no confirmed
    // self-reported claim. The till (1.0.101) answers with a form for IIN and full name; older tills show the message.
    STANDARDN_USER_UNKNOWN,

    // The read-only API for dashboards has no key set in Settings, so it answers nobody.
    PUBLIC_API_DISABLED,
}
