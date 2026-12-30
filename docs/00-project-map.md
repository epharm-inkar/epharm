# Карта проекта (00)

Единственная актуальная карта репозитория. Цель — найти нужный код/док за один переход,
не сканируя дерево. Обновлять при структурных изменениях (перенос папок, новые модули).

## Верхний уровень

```text
PharmaPayV2/
├── AGENTS.md                ← входной контракт и маршруты для Codex
├── PLAN.md                  ← единственный действующий план объединения и журнал исполнения
├── CLAUDE.md                ← контракт для Claude (грузится автоматически каждую сессию)
├── README.md                ← обзор репо + quick start (для людей/GitHub)
├── CONTRIBUTING.md          ← git-конвенции (commitlint, PR)
├── docs/                    ← ВСЯ документация (см. docs/README.md — индекс)
│
├── lib/                     ← Flutter мобильное приложение (Dart)
├── test/                    ← Flutter-тесты
├── android/ ios/ macos/     ← платформенные обвязки Flutter
├── assets/                  ← шрифты/картинки мобилки
│
├── admin-panel/
│   ├── backend/             ← Kotlin 2.0 + Spring Boot 3.3 (ЕДИНЫЙ бэкенд всего продукта)
│   ├── frontend/            ← React 19 + Vite + TS (HQ-админка)
│   ├── claude-admin-notes.md← рабочая память админки/бэка/POSM (живой док)
│   ├── design-tokens-admin.md
│   ├── POSM_INTEGRATION.md  ← как POSM говорит с бэком
│   └── PLAN.md              ← исторический план (не источник правды)
│
├── App/                     ← C#/WPF .NET 10 POSM-клиент кассы (Стандарт-Н)
│   ├── scripts/             ← автозапуск/watchdog/разведка Стандарт-Н (.ps1/.bat)
│   ├── POSM_DEPLOY.md, WINDOWS_RUNBOOK.md  ← модульные доки POSM
├── Models/                  ← общие C#-модели (POSM DTO)
│
├── docker-compose.yml       ← dev-инфра (Postgres 16, Redis, MinIO)
├── docker-compose.prod.yml  ← прод-стек (+ backend, frontend, Caddy)
├── Caddyfile                ← reverse-proxy прод (/api, /s3, staff-only /merch, /)
├── ops/merch-portal-patches/ ← проверяемый патч внешнего QR-портала (не его полный исходник)
├── .env.prod.example        ← шаблон прод-секретов (сам .env.prod ТОЛЬКО на сервере)
│
├── builds/                  ← архив собранных релизов (APK/zip) + build_all.sh
├── tools/                   ← серверные утилиты (pg-backup.sh)
│   └── unification/         ← guard функций/API и изолированная репетиция переноса; без доступа к production
├── _reference/              ← дизайн-токены и handoff (исторический контекст)
└── dist/, build*/           ← артефакты сборок (gitignored, можно сносить)
```

## Модули и их входные точки

Сверка объединения и машинная карта переноса:
[`docs/reports/unification-2026-10-29/README.md`](reports/unification-2026-10-29/README.md).
Это evidence исходного среза, а задачи/решения ведутся только в корневом PLAN.md.
Технический контракт общих данных/доступа: [23-unified-admin-data-and-access.md](23-unified-admin-data-and-access.md).
Ядра: backend `shared/identity/SourceIdentity.kt`, `auth/policy/UnifiedAccessPolicy.kt`;
opt-in серверный адаптер — `auth/access/` (права, каталог маршрутов, SQL scope).
Старые аккаунты автоматически не переводятся. Исторические wire fixtures:
`App.Tests/Fixtures/LegacyPosm/`, общие с backend `LegacyPosmWireContractTest`.

| Модуль          | Код                                                                                  | Тесты                                     | Ключевые файлы                                                                                                                           |
| --------------- | ------------------------------------------------------------------------------------ | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| **Backend**     | `admin-panel/backend/src/main/kotlin/kz/epharm/`                                     | `src/test/kotlin/`                        | `application.yml` (вся конфигурация + env-переменные); Flyway: `src/main/resources/db/migration/` (V001–V059)                            |
| **Админ-фронт** | `admin-panel/frontend/src/`                                                          | `*.test.tsx` рядом с кодом                | `features/*/Page.tsx` (12 разделов), `ui/` (общие компоненты: `HelpTip` «?», `TableScroll`, `Disclosure`), `lib/api-types.ts`, `lib/queries/*`, `i18n/dict.ts` (ru+kk) |
| **Мобилка**     | `lib/`                                                                               | `test/`                                   | `core/config/api_config.dart` (USE_API/API_BASE), `core/network/api_client.dart`, `features/*/{data,application,presentation}`           |
| **POSM**        | `App/` + `Models/`                                                                   | `App.Tests/`, `App.Ui.Tests/` + VM        | `MainWindow.xaml.cs` (лог кассы), `MainWindow.Recommendations.cs`, `Services/` (Api/Outbox/MediaCache/Updater), `Config/EpharmConfig.cs` |
| **Merch QR**    | legacy bridge + opt-in `merch/delivery/`; source patch в `ops/merch-portal-patches/` | patch tests + Caddy smoke                 | `Caddyfile`, `MerchTaskClient.kt`, `App/MainWindow.TaskKiosk.cs`                                                                         |
| **Заказы**      | `ops/acc-order-bridge/`, backend `fulfillment/`, POSM                                | `App.Tests/`, backend tests, bridge tests | `FulfillmentService.kt`, `App/MainWindow.Fulfillment.cs`                                                                                 |

## Backend: пакеты kz.epharm.\*

| Пакет                                             | Отвечает за                                                                                                               |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `auth`                                            | JWT-вход админки (admin_users, refresh)                                                                                   |
| `mobile.auth`                                     | OTP-вход фармацевта (Daribar gateway, локальный кулдаун/TTL/anti-bruteforce)                                              |
| `mobile.catalog`                                  | каталог мобилки из сайта Inkar с резервным снимком + рекомендации карточки                                                |
| `mobile.usage` | счётчик экранов кабинета `/learn` (V149 `cabinet_events`), сводка в «Аналитике» `GET /api/admin/dashboard/cabinet` |
| `mobile` (остальное)                              | me/баланс, чеки, аптеки рядом                                                                                             |
| `posm`                                            | recommend/sales/heartbeat/плейлисты касс + атрибуция показ→продажа (V032)                                                 |
| `posm.staff`                                      | Независимые от device key вход РПС, SMS challenge и отзыв персональных сессий                                             |
| `posm.commands`                                   | Задания кассам без AnyDesk (диагностика, перезапуск), архивы в закрытом бакете MinIO (V117)                               |
| `posm.attill`                                     | Кто сейчас за кассой: Redis-запись «человек у кассы» рядом с присутствием касс, правило 20 минут, страница HQ «Сейчас за кассой», флаг в списке фармацевтов; `docs/02-backend.md` «Notices to people who have not finished a course» (V127) |
| `posm.identity`                                   | Что фармацевт ввёл о себе: ИИН и ФИО с кассы, полное ФИО из кабинета; подтверждение HQ; уступка справочнику Стандарт-Н (V126); `docs/02-backend.md` «Identity claims» |
| `finance.service` / `finance.merch`               | Единый денежный журнал, атомарные начисления/резервы и проверенный исполнитель QR; `docs/22-unified-pharmacist-wallet.md` |
| `finance.premium`                                 | Премия за продажи из Стандарт-Н: суточный расчёт на сервере (задача, матрица, ведомость), загрузка накопленных сумм по ИИН, начисление и корректировка в кошельке, ожидающие продавцы (V124, V125) |
| `learnercredentials`                              | D9: отдельный vault и ограниченная выдача текущих учётных данных; `docs/23-unified-admin-data-and-access.md`              |
| `training`                                        | программы, маршруты, назначения, события, результаты, сертификаты, бонусы; `tasks/`: задания для кассы                    |
| `training.partner` | кабинет владельца курса `/partner` (INK-942, V154): свой логин, состав и результаты курса без имён; выдача «Доступ клиенту»; фронт `features/partner/` и `features/lms/access/` |
| `reporting.training` | Выгрузки обучения; `PeopleReport*`: «Отчёты» (один курс или «кто пользуется ePharm», период, свои колонки и листы, INK-705), фронт `features/lms/report/` |
| `rules`                                           | движок правил замены/кросс-селла (read-only, источник = Промо)                                                            |
| `promo`                                           | Промо-кампании (1 кампания = 1 товар; правила создаются отсюда)                                                           |
| `medusa`                                          | исторический каталог и резервный снимок товаров                                                                           |
| `storefront`                                      | read-only клиент нового сайта Inkar и преобразование товаров/категорий                                                    |
| `screens`                                         | слайды/плейлисты видео для 2-х экранов касс (MinIO)                                                                       |
| `receipts`/`reconcile`                            | чеки мобилки + модерация бонусов                                                                                          |
| `dashboard`                                       | сводка + журнал показов/продаж (RecommendationAnalytics)                                                                  |
| `reporting`                                       | HQ-only JSON/PDF одной кампании: ACK, подтверждённые продажи, 0–120 с, методика                                           |
| `publicapi`                                       | API для дашбордов только на чтение `/api/public/v1` (ключ `X-Api-Key` из Настроек, хранится SHA-256, V142), Swagger `/api/public/v1/docs` |
| `snsales`                                         | Все продажи Стандарт-Н раз в сутки, 92 дня, сжато (V144, `SnSalesJob`), API `/api/public/v1/standardn/*` по товарам, поставщикам, аптекам и кассирам |
| `helper`                                          | «Помощник» (INK-542, демо только для `admin@epharm.kz`, `app.helper.allowed-emails`): отчёт по сети, дивизиону, МАС или аптеке из `sn_sales_day`, ходовые товары, которых нет, промо, жалобы (`helper_signals`), разбор ИИ через OpenRouter/OpenAI с ключом со страницы (V145), фронт: отдельное приложение `src/helper-app/` на `/helper` вне оболочки админки, свой светлый простой вид для совещаний на ТВ (`?tv=1`, стрелки ← → по дивизионам и МАС), импорт из админки запрещён линтером; нажатие на товар открывает наличие по городам и аптекам (`GET /api/admin/helper/product`, остатки `sn_stock` из `SnStockJob`); отзывы (с «Ответить» как пример) и прослушка на демо-примерах (`demo.ts`) |
| `kabinet`                                         | «Кабинет» дивизионера и МАС (INK-861, пока только `KABINET_ALLOWED_EMAILS`, который смотрит глазами любого из них): что сделать, аптеки, жалобы до закрытия, отзывы 2ГИС, задания аптекам с фотоотчётом по ссылке, обучение, сообщения в WhatsApp. Фронт: своя сборка `src/kabinet-app/` на `/kabinet/`. Наружу ничего не уходит без `KABINET_DELIVERY_ENABLED`. Подробно: [02-backend](02-backend.md) |
| `pharmacies`/`pharmacists`/`finance`/`lms`/`exam` | справочники, обучение (включая live-комнаты) и разделы админки                                                            |
| `shared`                                          | SecurityConfig, ошибки (`AppException`/`ErrorCode`), `PhoneUtil`, ProdBootstrap                                           |

## Важные файлы (когда что-то надо быстро)

| Задача                           | Файл                                                                                            |
| -------------------------------- | ----------------------------------------------------------------------------------------------- |
| Конфиг/env бэка (все переменные) | `admin-panel/backend/src/main/resources/application.yml`                                        |
| Прод-деплой (как катить)         | `docs/06-deployment-and-ops.md` §Deploy From Git                                                |
| Прод-координаты/операции         | `docs/RUNBOOK.md` + `tools/pg-backup.sh`                                                        |
| SMS-вход (Daribar gateway)       | `…/mobile/auth/service/DaribarOtpProvider.kt` + `OtpService.kt`                                 |
| PDF производителю / план РПС     | `…/reporting/`, frontend `features/reports/`, `docs/21-rps-rollout-and-manufacturer-reports.md` |
| Рекомендации в карточке мобилки  | `…/mobile/catalog/service/MobileCatalogService.kt`                                              |
| POSM: живой чек Стандарт-Н       | `App/MainWindow.StandardNReceipt.cs` + `Services/StandardNDbLookup.cs`                          |
| POSM: fallback-парсер лога       | `App/MainWindow.xaml.cs` (`ProcessLogLine`/`TryParseAdd2Cheque`)                                |
| Показ + печать → бронь бонуса    | `…/posm/service/RecommendationSaleBonusService.kt`; включается отдельно, только HQ-модерация    |
| POSM: сборка дистрибутива        | `~/Desktop/work/epharm-demo/publish-exe.ps1` (вне git, шара Z:)                                 |
| Разведка Стандарт-Н на VM        | `App/scripts/standartn-discover.ps1`                                                            |
| Мобилка: вход/OTP-экран          | `lib/features/auth/presentation/otp_screen.dart`                                                |
| Мобилка: сборка APK/iOS          | `docs/DEV-ONBOARDING.md`; APK всегда → MinIO `epharm-demo.apk`                                  |
| Секреты витрины/SSH              | `docs/STOREFRONT-CREDENTIALS.md` (untracked!)                                                   |

## Внешние системы

| Система                 | Адрес                                                           | Заметки                                                                           |
| ----------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Прод-сервер             | `adm-quasar@inkpim.inkar.kz`, каталог `/home/adm-quasar/epharm` | деплой = git archive + scp + compose build                                        |
| Публичный хост          | `https://epharm.inkar.kz`                                       | `/api`→backend, `/s3`→MinIO, `/`→админка                                          |
| Новый сайт Inkar        | `https://www.aptekasosklada.kz`                                 | при включённом флаге — приоритетный read-only каталог; резерв — локальный снимок  |
| Medusa (исторический)   | legacy origin задан в production-конфигурации                   | старый origin выведен из эксплуатации; не полагаться на него для холодного чтения |
| Daribar OTP gateway     | `https://prod-backoffice.daribar.com/api/v2/{sms,auth}`         | SMS и проверка кода на стороне Daribar; ключи агрегатора в ePharm не передаются   |
| p1sms (legacy fallback) | `https://admin.p1sms.kz/apiSms/create`                          | используется только при явном `OTP_PROVIDER=p1sms`                                |
| Стандарт-Н ДЕМО         | VM пользователя, `C:\Standart-N_DEMO`                           | Firebird `db/ztrade.fdb` (localhost, SYSDBA/masterkey), лог `Kassir/zkassa.log`   |
| Шара Mac↔VM             | Mac `~/Desktop/work` = VM `Z:\`                                 | `Z:\epharm-demo` — стейджинг POSM                                                 |

Нативный кандидат объединения: `admin-panel/backend/src/main/kotlin/kz/epharm/merch/`
(фонд, размещения, кабинет производителя, задания и доставка QR),
`reporting/{exports,producers,xlsx}` (отдельные XLSX). Контракты доступа и переноса —
`docs/23-unified-admin-data-and-access.md`; статусы и ограничения только в корневом
`PLAN.md`. Legacy CRM gateway сохраняется до полной приёмки, новые runtime-флаги
выключены по умолчанию.
