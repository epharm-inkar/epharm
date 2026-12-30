package kz.epharm.shared

import kz.epharm.auth.security.JwtAuthenticationFilter
import org.springframework.http.HttpMethod
import kz.epharm.merch.producer.auth.ProducerAuthenticationFilter
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.security.config.annotation.web.builders.HttpSecurity
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity
import org.springframework.security.config.http.SessionCreationPolicy
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.security.web.SecurityFilterChain
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter
import org.springframework.web.cors.CorsConfiguration
import org.springframework.web.cors.UrlBasedCorsConfigurationSource

// SecurityFilterChain для HQ-консоли + мобильного API + POSM.
//
// Публичные эндпоинты:
//   GET /api/health + actuator (health/info) + Swagger (в prod Swagger выключается профилем)
//   POST /api/admin/auth/{login,refresh} — выдача/обновление admin-токенов
//   POST /api/mobile/auth/{sms/request,sms/verify,register,refresh} — вход фармацевта
//   GET  /api/mobile/catalog/** — публичный каталог витрины (лента на главной без логина)
//   /api/posm/** — касса (Module 2) аутентифицируется device-key, не JWT
//
// Разграничение по authority (КРИТИЧНО — закрывает эскалацию pharmacist→admin):
//   /api/admin/{training,lms,ai-exam}/** → только роли учебного контура
//   остальной /api/admin/** → только HQ/бизнес-роли
//   /api/mobile/** → только ROLE_PHARMACIST
//   /actuator/**   → только админ-роли (метрики/prometheus не наружу)
// Тонкая сегрегация (напр. финансовый approve → FINANCE_REVIEWER) — через @PreAuthorize
// (@EnableMethodSecurity включён ниже).
@Configuration
@EnableMethodSecurity
class SecurityConfig(
    private val jwtAuthenticationFilter: JwtAuthenticationFilter,
    private val producerAuthenticationFilter: ProducerAuthenticationFilter,
    private val apiAuthenticationEntryPoint: ApiAuthenticationEntryPoint,
    private val apiAccessDeniedHandler: ApiAccessDeniedHandler,
    @Value("\${app.cors.allowed-origins:http://localhost:5173}") private val allowedOriginsRaw: String,
) {

    @Bean
    fun filterChain(http: HttpSecurity): SecurityFilterChain {
        http
            // Authentication is bearer JWT, HMAC or device-key based and never uses a
            // browser cookie. Ignore CSRF only for those stateless API surfaces; keep
            // Spring's protection enabled for any future browser endpoint by default.
            .csrf { csrf ->
                csrf.ignoringRequestMatchers(
                    "/api/**",
                    "/actuator/**",
                )
            }
            .cors { it.configurationSource(corsConfigurationSource()) }
            .sessionManagement { it.sessionCreationPolicy(SessionCreationPolicy.STATELESS) }
            .httpBasic { it.disable() }
            .formLogin { it.disable() }
            .authorizeHttpRequests { auth ->
                auth
                    .requestMatchers(HttpMethod.POST,
                        "/api/staff/auth/code", "/api/staff/auth/qr", "/api/staff/auth/logout",
                        "/api/staff/visits", "/api/staff/visits/{visitId}/items/{itemId}/evidence",
                        "/api/staff/visits/{visitId}/submit",
                    ).permitAll()
                    .requestMatchers(HttpMethod.GET,
                        "/api/staff/auth/me", "/api/staff/workspace", "/api/staff/visits/{visitId}",
                        "/api/staff/visits/{visitId}/evidence/{evidenceId}",
                        "/api/staff/visits/{visitId}/items/{itemId}/reference",
                    ).permitAll()
                    .requestMatchers("/api/staff/**").denyAll()
                    .requestMatchers(HttpMethod.POST,
                        "/api/mobile/auth/password-reset/request",
                        "/api/mobile/auth/password-reset/verify",
                        "/api/mobile/auth/password-reset/complete",
                    ).permitAll()
                    .requestMatchers(
                        "/api/health",
                        "/actuator/health",
                        "/actuator/health/**",
                        "/actuator/info",
                        // Prometheus reaches this only through the private Docker network;
                        // Caddy exposes /api/* and cannot route /actuator/* publicly.
                        "/actuator/prometheus",
                        "/v3/api-docs/**",
                        "/swagger-ui/**",
                        "/swagger-ui.html",
                        "/api/admin/auth/login",
                        "/api/admin/auth/refresh",
                        // Мобильное приложение фармацевта: вход по OTP до выдачи JWT.
                        // /logout и /me требуют токен → НЕ в permitAll.
                        "/api/mobile/auth/sms/request",
                        "/api/mobile/auth/sms/verify",
                        "/api/mobile/auth/login",
                        "/api/mobile/auth/one-time",
                        "/api/mobile/auth/activation/**",
                        "/api/mobile/auth/register",
                        "/api/mobile/auth/refresh",
                        "/api/producer/auth/sms/request",
                        "/api/producer/auth/sms/verify",
                        "/api/producer/auth/refresh",
                        // dev-only reset (DevController существует только в profile=dev;
                        // в prod бина нет → путь отдаёт 404, permitAll безвреден).
                        "/api/admin/dev/**",
                        // Storefront worker authenticates every request with HMAC-SHA256 over
                        // timestamp/method/path/body. It has no admin JWT by design.
                        "/api/integrations/storefront/**",
                        // Both routes independently verify the financial HMAC over raw bounded bytes.
                        "/api/integrations/merch/executor-grants/redeem",
                        "/api/integrations/merch/reward-events",
                        // POSM-клиент кассы (Module 2): аутентификация не JWT, а device-key
                        // (заголовок X-Posm-Key), проверяется в PosmController. JWT-фильтр пропускает.
                        "/api/posm/**",
                        // Каталог товаров — ПУБЛИЧНЫЕ данные витрины (Medusa store API через
                        // прокси). Лента на главной доступна БЕЗ логина: фармацевт смотрит
                        // товары до входа. Логин нужен только для бонусов/чеков (/me, /receipts).
                        "/api/mobile/catalog/**",
                        // Лента баннеров главного экрана (п.5) — публичная, как promotions.
                        "/api/mobile/banners/**",
                        // Прокси изображений витрины Medusa (http→https, mixed-content fix).
                        // Публичный, как сам каталог; SSRF-guard внутри MediaProxyController.
                        "/api/media/**",
                        // Сертификат проверяется по непредсказуемому UUID-token из QR-кода.
                        // Публичный доступ нужен внешнему проверяющему без учётной записи ePharm.
                        "/api/public/training/certificates/**",
                        // Task capability is checked per object; it never establishes a pharmacist identity.
                        "/api/public/merch/tasks/**",
                        "/api/public/merch/tasks",
                        // Read-only API for dashboards: every data route checks the key of Settings itself
                        // (X-Api-Key, PublicApiKeyService); the description and its docs page are open.
                        "/api/public/v1/**",
                        // The cabinet of division heads and managers (INK-861): KabinetAccess checks every call itself (an admin
                        // token or the person's own session); /t/ is opened by an unguessable link, /bridge/ by its key.
                        "/api/kabinet/**",
                        // The cabinet of a course's owner (INK-942): CoursePartnerController checks the owner's own session on
                        // every call; a token of the console or of a pharmacist opens nothing here, and theirs opens nothing there.
                        "/api/partner/**",
                    ).permitAll()
                    .requestMatchers(HttpMethod.POST, "/api/admin/auth/password").hasAnyRole(*ADMIN_ROLES)
                    // Профиль и logout нужны любой роли HQ-консоли.
                    .requestMatchers("/api/admin/auth/me", "/api/admin/auth/logout", "/api/admin/access/me")
                    .hasAnyRole(*ADMIN_ROLES)
                    // New native merch routes also enforce explicit persisted branch/customer grants.
                    .requestMatchers("/api/admin/merch/**").hasAnyRole(*ADMIN_ROLES)
                    .requestMatchers("/api/producer/**").hasRole("PRODUCER")
                    // Учебный workspace. Права на конкретные мутации дополнительно
                    // сужаются @PreAuthorize в контроллерах.
                    .requestMatchers(
                        "/api/admin/training/**",
                        "/api/admin/lms/**",
                        "/api/admin/ai-exam/**",
                    ).hasAnyRole(*TRAINING_ROLES)
                    // Метрики и остальная HQ-консоль не доступны учебным ролям.
                    .requestMatchers("/actuator/**").hasAnyRole(*CORE_ADMIN_ROLES)
                    .requestMatchers("/api/admin/**").hasAnyRole(*CORE_ADMIN_ROLES)
                    // Мобильное приложение — строго роль фармацевта. Admin-токен сюда → 403.
                    .requestMatchers("/api/mobile/**").hasRole("PHARMACIST")
                    .anyRequest().authenticated()
            }
            // Неаутентифицированный запрос (нет/истёк/невалиден токен) → 401, ролевой
            // запрет → 403. ОБА отдают JSON-тело ApiErrorResponse {code,message} (а не
            // пустое тело дефолтного HttpStatusEntryPoint). Это критично: мобильный
            // _decode рассчитывает на {code,message} — пустое тело деградировало в
            // дефолт «Ошибка сервера» (экран «Мои чеки», п.6). 401 сохранён для
            // axios-refresh админки, который рефрешит токен только на 401.
            .exceptionHandling {
                it.authenticationEntryPoint(apiAuthenticationEntryPoint)
                    .accessDeniedHandler(apiAccessDeniedHandler)
            }
            .addFilterBefore(jwtAuthenticationFilter, UsernamePasswordAuthenticationFilter::class.java)
            .addFilterBefore(producerAuthenticationFilter, JwtAuthenticationFilter::class.java)

        return http.build()
    }

    @Bean
    fun passwordEncoder(): PasswordEncoder = BCryptPasswordEncoder()

    private fun corsConfigurationSource(): UrlBasedCorsConfigurationSource {
        val cfg = CorsConfiguration().apply {
            allowedOrigins = allowedOriginsRaw.split(",").map { it.trim() }.filter { it.isNotEmpty() }
            allowedMethods = listOf("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS")
            allowedHeaders = listOf("*")
            exposedHeaders = listOf("Authorization")
            allowCredentials = true
            maxAge = 3600L
        }
        val source = UrlBasedCorsConfigurationSource()
        source.registerCorsConfiguration("/**", cfg)
        return source
    }

    companion object {
        // Роли HQ-консоли (без префикса ROLE_ — Spring добавляет его сам в hasAnyRole).
        // Должны соответствовать enum AdminRole и CHECK-constraint в V002__auth.sql.
        private val ADMIN_ROLES = arrayOf(
            "SYSTEM_ADMIN",
            "HQ_HEAD",
            "TRAINING_MANAGER",
            "REGIONAL_MANAGER",
            "TRAINER",
            "CATEGORY_LEAD",
            "BRAND_MANAGER",
            "FINANCE_REVIEWER",
        )

        private val TRAINING_ROLES = arrayOf(
            "SYSTEM_ADMIN",
            "HQ_HEAD",
            "TRAINING_MANAGER",
            "REGIONAL_MANAGER",
            "TRAINER",
        )

        private val CORE_ADMIN_ROLES = arrayOf(
            "SYSTEM_ADMIN",
            "HQ_HEAD",
            "CATEGORY_LEAD",
            "BRAND_MANAGER",
            "FINANCE_REVIEWER",
        )
    }
}
