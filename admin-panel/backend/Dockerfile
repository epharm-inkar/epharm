# ── Backend (Kotlin + Spring Boot) — multi-stage prod-образ ──────────────────
# Сборка исполняемого jar внутри образа (не нужен локальный JDK), затем лёгкий JRE-runtime.
# Контекст сборки: admin-panel/backend (см. docker-compose.prod.yml).

FROM eclipse-temurin:22-jdk AS build
WORKDIR /app
# Gradle и зависимости живут в кэше сборщика (BuildKit cache mount epharm-gradle) и переживают и сборки, и правки
# файлов сборки: после правки build.gradle.kts докачивается только новое. Отдельный слой `gradlew dependencies` (#221)
# терял кэш при каждой такой правке и качал зависимости всех конфигураций, тестовых тоже: 941 с на сервере 25.11.2026.
# Docker 29 на сервере держит такой кэш между сборками docker compose build (проверено 25.11.2026, INK-199).
# Номер выпуска сюда не передаётся: ARG перед RUN сбрасывал бы кэш слоёв каждый раз.
COPY gradlew settings.gradle.kts build.gradle.kts gradle.properties ./
COPY gradle ./gradle
COPY src ./src
# Тесты гоняет CI до слияния, здесь -x test.
RUN --mount=type=cache,id=epharm-gradle,target=/root/.gradle,sharing=locked \
    chmod +x gradlew && ./gradlew --no-daemon clean bootJar verifyMerchandisingArtifact -x test

FROM eclipse-temurin:22-jre AS runtime
ARG RELEASE_ID=dev
ARG RELEASE_COMMIT=unknown
LABEL org.opencontainers.image.title="Epharm backend" \
      org.opencontainers.image.version="$RELEASE_ID" \
      org.opencontainers.image.revision="$RELEASE_COMMIT"
WORKDIR /app
ENV RELEASE_ID="$RELEASE_ID" \
    RELEASE_COMMIT="$RELEASE_COMMIT"
COPY --from=build /app/build/libs/app.jar app.jar
EXPOSE 8080
# Старт может занять время (Flyway-миграции) → start-period.
# The check uses bash's own /dev/tcp: no curl, so the image needs no Ubuntu archive (29.11.2026 the archive was down
# and every CI image build failed on apt-get). While starting it looks every 2 s, so a release sees «healthy» sooner.
HEALTHCHECK --interval=15s --timeout=5s --retries=10 --start-period=90s --start-interval=2s \
    CMD ["bash", "-c", "exec 3<>/dev/tcp/127.0.0.1/8080 && printf 'GET /api/health HTTP/1.1\\r\\nHost: localhost\\r\\nConnection: close\\r\\n\\r\\n' >&3 && head -n 1 <&3 | grep -q ' 200'"]
# Bound heap within the 2 GiB production budget even when JVM ergonomics see host RAM.
ENTRYPOINT ["java", "-Xmx1280m", "-jar", "/app/app.jar"]
