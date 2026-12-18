# Admin / Backend / POSM Working Notes

Current working memory for backend, admin frontend, and POSM. Historical phase logs were removed from
this file; use git history for forensic detail.

## Product / Runtime

- Product name: Epharm.
- Active shared host: `https://epharm.inkar.kz`.
- Current production shape: one Caddy site with path routing:
  - `/api/*` -> backend;
  - `/s3/*` -> MinIO;
  - `/` -> admin frontend.
- Future `api/admin/s3.epharm.kz` split is not active unless ops changes DNS, `.env.prod`, and
  `Caddyfile` together.

## Stack

Backend:

- Kotlin 2.0.21;
- Spring Boot 3.3.5;
- JVM 22;
- PostgreSQL 16;
- Flyway V001-V034;
- Redis;
- MinIO/S3;
- Testcontainers/JUnit/MockK.

Admin:

- React 19;
- Vite 8;
- TypeScript 6;
- Tailwind 3;
- TanStack Query;
- Zustand;
- axios;
- Vitest/Testing Library/Playwright.

POSM:

- C#/WPF/.NET 10;
- LibVLCSharp;
- SQLite outbox;
- Windows-only build.

## Current Backend Domains

`auth`, `mobile.auth`, `mobile.profile`, `mobile.catalog`, `mobile.promotions`, `mobile.receipts`,
`mobile.pharmacies`, `catalog`, `promo`, `rules`, `receipts`, `pharmacies`, `pharmacists`, `finance`,
`screens`, `banners`, `medusa`, `posm`, `appupdate`, `lms`, `ai_exam`, `lift`, `dashboard`, `shared`.

## Current Admin Sections

- Dashboard (tabs: «Аналитика», «Отчёт по фармацевтам», «Отчёт по промо-товарам»; the last two read day sums from
  `pharmacist_sales_daily` / `promo_sales_daily`, one job computes both);
- Promo;
- Rules;
- Screens/Banners and Internet orders (module «Экраны и кассы»);
- Finance and Ledger;
- Lift;
- LMS: «Курсы» and «Сертификаты» only (17.12.2026);
- Settings.
- Removed from the admin on 17.12.2026 (owner): Pharmacies list, Pharmacists, Reconcile, AI Exam, Storefront, the
  header month picker; merch is shown inactive. Old links redirect; backend endpoints are kept. Details:
  `docs/03-admin-panel.md`, «17.12.2026: a simpler admin».

## Current POSM Facts

- POSM implementation is C#/WPF, not Electron.
- Recommendation matching is barcode/EAN-first.
- `sku` / Standard-N `iPartID` is diagnostic only.
- Backend fallback matches normalized item name only if unique.
- Ambiguous barcode/name matches are skipped. Exception (26.11.2026, analytics only): records of the products table
  that are duplicates of one product (same normalized name, or a shared barcode with the same numbers, doses and
  forms) are one product. `RulesEngineService.resolveToProductIds` resolves a name carried only by duplicates, and
  `RecommendationAttributionService` closes a tip when the sold line is the recommended record or its duplicate
  (`RulesEngineService.canonicalProductIds`). Showing tips and every money path (`resolveStrongProductIds`) stay strict.
- POSM endpoints require `X-Posm-Key`.
- Screen updates use HTTP polling; SSE mode was cancelled.
- Cash-desk online count uses heartbeat. `GET /api/admin/screens/connected` резолвит
  название+«город, адрес» аптеки по `pharmacyId` одним batch-запросом
  (`PharmacyRepository.findAllById`) → виджет «Экраны → подключено касс» показывает
  «Аспект-траст · Алматы, Достык 248а», а не сырой `sloc_…`; фронт падает на id/«без аптеки»,
  если аптека не найдена (`RegisterPresenceDto.pharmacyName/pharmacyAddress` nullable).
  Тест `ScreensIntegrationTest`: аптеке нужна родительская `ChainEntity` (FK
  `pharmacies_chain_id_fkey`), иначе autoflush pending-insert → 409 на GET.
- App auto-update uses `/api/posm/app/version` and SHA256-verified HTTPS zip.
- Дистрибутив: exe ДОЛЖЕН называться `CustomerDisplay.exe` (= csproj без AssemblyName).
  `setup-autostart.bat`/`install-tasks.ps1` принимают и `Epharm-POSM.exe`, но НЕ переименовывай
  apphost при упаковке — v1.0.25 уехала с `Epharm-POSM.exe`, и `.bat` падал «exe not found».
  Apphost грузит dll по зашитому имени (`CustomerDisplay.dll`), так что переименование exe безопасно.
- Прод-автостарт (киоск на 2-м мониторе): `install-tasks.ps1` при пустом `-ScreenMode` берёт
  `screenMode` из `posm.json` (единый источник правды). Значит `setup-autostart.bat` двойным кликом
  даёт prod, если в `posm.json` стоит `"screenMode":"prod"`. `EPHARM_DEBUG=1` (dev-лаунчер) форсит dev
  поверх конфига — поэтому dev-скрипт `run-kassa.ps1`/`publish-exe.ps1` всегда dev; для прода идём
  через setup-autostart.bat, а не run.bat. Сборка на Mac: `dotnet publish App/CustomerDisplay.csproj
-r win-x64 --self-contained -p:EnableWindowsTargeting=true -p:Version=x.y.z`.
- Админка, вид и подсказки (26.11.2026): таблица в `.admin-console main` настоящая таблица (`width: 100%`), широкая прокручивается
  в своей обёртке (`ui/TableScroll` или любой `overflow-x-auto`), не страница; правило `display: block` убрано, его возврат ловит
  `ui/TableScroll.test.tsx`. Подсказка «?» это `ui/HelpTip` (тексты `help.*` в `dict.ts`, ru и kk, каждый проверен по коду).
  Кампания: «Главное» всегда открыто, «Дополнительно» свёрнуто (`ui/Disclosure`), поля и запрос сохранения те же. В админке слово
  «Допродажа» (во мн. ч. «Допродажи»); в коде и по сети остаётся `crosssell`. Бонус платится за любую продажу товара кампании,
  замены и допродажи только показывают подсказку на кассе.
- Показ рекомендации пингуется в backend (`POST .../{eventId}/shown` → `displayed_at`) через тот же
  outbox; продажа атрибутируется к показу по `session_id` (V032: `sold_at` / `sale_id` /
  `seconds_to_sale`). Аналитика — Dashboard «Журнал показов и продаж»
  (`GET /api/admin/dashboard/recommendations`): KPI конверсии/времени + единый лог из ДВУХ таблиц
  (`recommendation_events` показ + `pos_sales` продажа) с точным временем, авто-обновление 15с.
  Атрибуция — чистая аналитика, бонусы/выплаты не трогает.
- `pharmacistId` — цепочка источников на POSM (v1.0.27): БД Стандарт-Н `ACTIVEUSERS.USER_ID`
  (приоритет) → токен `kassir=`/`cashier=` из лога (всегда-активный fallback, БД не перебивает).
  При ОШИБКЕ БД прежний кассир НЕ затирается (`TryGetActivePharmacist` различает «БД недоступна»
  от «никто не залогинен»). НЕ из `posm.json`. Диагноз прод-кассы (06.07.2026): Firebird недоступен
  POSM-клиенту — у 119/119 позиций pos_sales barcode=null и 65 чеков без фармацевта; причину
  смотреть в `C:\Epharm\customerdisplay.log` («БД Стандарт-Н недоступна: …», rate-limit 60с).
- Журнал Дашборда — ПО ПОЗИЦИЯМ: строка «Продажа» = одна позиция чека (item.total/qty),
  `LogEntryDto.saleId` связывает позиции одного чека (для проверки чека и агрегатов);
  id строки = `<saleId>#<index>`. Чип «через X после показа» — на позиции рекомендованного
  товара (matchRecommendedIndex: barcode → имя → первая). pos_sales хранится как был —
  единым документом чека.
- Офлайн на кассе: sale/shown копятся в SQLite-outbox (WAL); при возврате сети flusher сбрасывает
  backoff (`MarkAllDue`) и досылает немедленно. Идемпотентно по saleId / eventId.

## Current Product Decisions

- OCR/OFD/QR receipt validation is removed.
- Receipt validation uses POS log, Excel import, mobile photo evidence, and manual moderation.
- Mobile receipt flow no longer manually selects pharmacy/promos.
- Real SMS provider is not connected; dev OTP may be used in pilot by decision.
- Storefront/PIM is external Medusa; this repo consumes it through backend proxy.
- Medusa images may be HTTP; browser/mobile should use backend media proxy.
- No ePharm registration (24-25.11.2026): the card comes from the Standard-N directory; phone and password are
  set at the till (`POST /api/posm/self/contact`). The till may change the password (all mobile refresh tokens of
  the person are revoked), never a bound phone (409, support changes it). Till password minimum = POSM rule, 4.
- Cabinet `/learn` signs in by IIN or phone + password (`/api/mobile/auth/login` with `{iin}` or `{phone}`); the
  phone must match exactly one card in any stored format (`PharmacistPhoneOwners`) and spends that card's IIN
  attempt budget. No SMS activation, registration or reset in the cabinet UI; those endpoints stay for old clients.
- Уведомления фармацевтам на кассах (25.11.2026, POSM 1.0.99): `posm.messages`, V122, вкладка «Экраны» →
  «Уведомления на кассах» (только SYSTEM_ADMIN/HQ_HEAD). Адресаты: все, аптеки (касса аптеки и её сотрудники на любой
  кассе) или выбранные сотрудники; касса держит уведомление до ×, отметки shown/closed идут в `posm_message_receipts`.
  Касса узнаёт о новом через `messagesAt` в `GET /api/posm/notice` (минутная проверка).
- Напоминание о курсе и «Сейчас за кассой» (26.11.2026, V127, без правок кассы): аудитория `course` (не прошли курс) и
  переключатель `onlyAtTill` к любой аудитории; людей таких уведомлений выбирают при отправке и хранят в
  `posm_message_recipients` (кто сел за кассу или получил курс позже, не получает), а кто прошёл курс до показа,
  уведомления не увидит (`COURSE_STILL_OPEN`). «За кассой сейчас» = касса на связи (150 с) и назвала человека за
  последние 20 минут (`person-presence-minutes`); запись делают `/self`, `/self/tasks` и `/self/messages`, но не
  `shown`/`closed` (их касса может повторить через часы). Пакеты `posm.attill`, `posm.messages`; в админке вкладка
  «Экраны» → «Сейчас за кассой», подсчёт до отправки и поиск людей по ФИО, телефону, ИИН, аптеке.
- «Все кассы», колонка «Стандарт-Н» (26.11.2026, POSM 1.0.100): `staffSourceStatus=manager_only` значит, что на компьютере
  работает только «Менеджер» Стандарт-Н (`ManagerXP*`), то есть ePharm поставили на компьютер менеджера, а не на кассу.
  Жёлтая метка, как у `no_process`; список статусов: `StaffSourceStatus.kt` (сервер), `staffSourceStatus.ts` и
  `fleetFormat.ts` (админка). Переименованная программа кассира (`zkassa_BACKUP_2_6_88`) теперь находится кассой и
  `no_process` не даёт.
- «ИИН указали сами» (26.11.2026, POSM 1.0.101, V126): человек без ИИН в Стандарт-Н вводит ИИН и ФИО в окне кассы, HQ
  подтверждает в «Фармацевты» → «ИИН указали сами» (`posm.identity`, `IdentityClaimsModal`). Подтверждение создаёт
  карточку (`account_source=self`) или привязывает к существующей и пишет привязку с аудитом; пока заявка открыта, чеки
  без продавца и бонусов нет. Справочник Стандарт-Н главнее: заявка уступает, чужой ИИН помечается в «Расхождениях»,
  карточки не склеиваются. Источник ИИН и ФИО (`iin_source`, `name_source`) виден в реестре и в кабинете.
- Видеоурок засчитывается по настоящей длине ролика (26.11.2026): сервер сам читает длину MP4 из MinIO
  (`shared/media/Mp4Duration`, `VideoClipLengths`, кэш по URL) и по ней считает, сколько времени должно пройти
  (`TrainingService.videoGuardSeconds`). Плановые минуты и цифра из браузера нужны, только когда файл не прочитать
  (WebM, чужой адрес, MinIO не отвечает). Отказ называет, сколько секунд осталось ждать.
- Задания фармацевта (25.11.2026) = его активные назначения обучения, отдельной системы заданий нет. Касса
  читает их через `POST /api/posm/self/tasks`; правила показа, статусов и порядка в
  `training/tasks/PharmacistTaskFeed.kt` (чистая функция, `PharmacistTaskFeedTest`). Награда = `completion_bonus`
  версии программы: `courses.bonus` в кошелёк не начисляется (импорт пакета копирует его в версию).
- Премия за продажи из Стандарт-Н (26.11.2026): `finance.premium`, V124, `POST /api/admin/finance/sales-premium/import`
  (HQ_HEAD, SYSTEM_ADMIN; сначала `dryRun:true`). Файл несёт накопленные с 1-го числа суммы по ИИН, зачисляется разница
  с журналом (`sales_premium`, возврат = `sales_premium_correction`, баланс не ниже нуля, остаток в `uncoveredKzt`).
  Без активной карточки сумма ждёт в `sales_premium_pending` и начисляется сама (хук после коммита + проверка раз в
  10 минут). Срез старше уже загруженного за месяц даёт 409. Выплаты не менялись: батч резервирует весь баланс.
- Премия за продажи, расчёт на сервере (26.11.2026, V125): `SalesPremiumJob` в 06:40 по Алматы (повтор каждые 30 минут до
  11:00, пока база Стандарт-Н закрыта) читает из центральной базы чеки и возвраты по товарам матрицы месяца
  (`sales_premium_matrix`, ноябрь 188 товаров лежит в V125), считает по ИИН и отдаёт в тот же импорт. Выключена, пока
  `SALES_PREMIUM_JOB_ENABLED` не `true`. `POST .../sales-premium/recompute?dryRun=true|false` считает сейчас (только
  итоги), `GET .../statement.csv?period=2026-11` ведомость для бухгалтерии, `POST .../matrix` заменяет матрицу месяца.
  Грузится только полное чтение; продавцы без ИИН только в итогах. Новые маршруты внесены в `function-inventory.json`
  (H08.07..H08.11): без этого падает проверка CI «ops / config contracts», `tools/unification/check_inventory.py`.
- Аналитика, курсы, выплаты (26.11.2026, владелец): страница «Аналитика» начинается с блока «Фармацевты в ePharm»
  (те же данные и правило, что вкладка «Покрытие»: `GET /api/admin/pharmacists/coverage?days=366`, окно до 366 дней,
  у дня есть `active1d`, у ответа `activeToday`); пустые блоки «Пилот против контроля» и «Карта активности» убраны.
  Карточка курса в «Обучении» имеет вкладку «Как видит фармацевт»: настоящий экран урока кабинета (`LessonPage` с
  `preview`) в рамке-телефоне (iframe `srcdoc`), без сохранения прогресса. Выплаты в разработке: кнопки
  «Сформировать» и «Утвердить» выключены (`PAYOUTS_ENABLED` в `FinancePage`), сервер и cron не тронуты.
- Окно «Вам начислен бонус» на кассе (27.11.2026, INK-248, со слов Дмитрия): его показывает сам Стандарт-Н, не ePharm.
  В Стандарт-Н заведено своё правило бонусов фармацевтам по 188 товарам (тот же исходный список, что в V125), у ePharm
  промо-товаров 110, поэтому суммы не сходятся. Бонусы Стандарт-Н начисляются не всем и выплачиваются не всем. С 01.12.2026,
  когда все перейдут на ePharm, в Стандарт-Н это отключат на их стороне. В ePharm ничего не чинить и окно не
  трогать; вопросы про это окно и его суммы адресовать Дмитрию.

- Блок промо «Аналитики» (17.12.2026, INK-595): `PromoSalesQuery` считает по дням (неделя на запрос) и держит дни в памяти
  (сегодня 5 мин, вчера час, 35 дней сутки, старше до смены списка промо); `PromoSalesWarmup` прогревает 35 дней после старта.
  Раньше один проход за период шёл ~15 с при лимите страницы 15 с и падал по таймауту после каждого выпуска.
- «Помощник» (17.12.2026, INK-542, разбор с Сашей): аудитория дивизионы и МАС, показ на телевизоре на совещании с быстрым
  переключением; Иван и Дмитрий остаются с Excel. Остатки: `SnStockJob` читает `WAREBASE_G` днём раз в 6 ч в `sn_stock`
  (V148); `GET /api/admin/helper/product?role&id&days&product` даёт по товару каждую аптеку вида: остаток, последнюю
  продажу, продажи двух периодов; у товаров отчёта есть `stockPharmacies` («есть в N аптеках»).
  Фронт v3: светлый вид без стекла и градиентов (один акцент #1d4ed8, текст от 16 px), `?tv=1` крупнее для ТВ, стрелки
  ← → и клавиши листают соседей (`peersOf`: дивизионы, МАС того же дивизиона), `?p=<id>` открывает `ProductPanel`
  (вывод `stockVerdict`: «закончился» если без остатка ≥20% аптек, где товар продавался). Снимки: `e2e-tools/_ink542-studio.mjs`.
  17.12 вечером по просьбе владельца («не хватает блоков, разделения, группировки»): серый фон, блоки на белых карточках,
  в «Продажах» четыре карточки с вопросами (выручка с графиком по дням, чеки, доля промо с чертой «было», аптеки растут/ровно/падают).
- «Помощник» (16.12.2026, вторая версия по словам владельца «сложно, директор привык к Excel»): разделы Продажи, Товары,
  Отзывы, Прослушка. Главное в «Продажах» таблица как в Excel (дивизионы → МАС → аптеки, «Итого», сортировка тремя
  нажатиями), где рядом с выручкой фиолетовые демо-колонки: оценка в отзывах, жалобы, промо и вежливость из прослушки
  (`serviceOf` в demo.ts). Ниже карта Казахстана (`kz-outline.ts`, `geo.ts`), приближается к городам вида. Кнопки Telegram
  и ИИ убраны; ключ ИИ вводится на `/helper?setup=1`. Отчёт кончается последним закрытым днём (`sn_sales_days.final`):
  сегодняшний неполный день давал «просадку везде».
- «Помощник» (16.12.2026 пересобран): фронт теперь отдельное приложение `src/helper-app/` (маршрут `/helper` вне AppShell, открывается
  в новой вкладке, свой CSS `studio.css` под `.hs`, ничего из админки, кроме `@/lib/api`: правило `no-restricted-imports`).
  Продажи настоящие, «Голос клиента» и «Прослушка» на демо-примерах (`demo.ts`, без настоящих людей), отметки там живут
  только на экране. Владелец: дизайн не как у ePharm, «вау-эффект» для директора.
- «Помощник» (14.12.2026, INK-542, демо): раздел `/helper`, пакет `helper`, V145. Виден только учёткам из
  `app.helper.allowed-emails` (по умолчанию общая `admin@epharm.kz`; остальным 403 и пункта меню нет, решает
  `GET /api/admin/helper/access`). Роли: директор (сеть), дивизионер (`pharmacy_divisions`), МАС (`pharmacy_managers`,
  «Фамилия И. О.» из таблицы дивизионов 04.11.2026), аптека. Всё считается из `sn_sales_day` (полные продажи Стандарт-Н),
  кэш в памяти до прихода нового дня, прогрев `HelperWarmup` раз в 30 минут. «Не хватает»: товары, которые продают 70%+
  аптек, торговавших 20 из 28 дней; «перестали продаваться»: продавались, а за 7 дней ноль. Промо-товары ищутся по ключу
  названия и по штрихкодам, когда у `sn_products` есть `barcodes` (INK-527). Разбор ИИ: ключ OpenRouter или OpenAI
  вставляется на странице, хранится AES-GCM от `JWT_SECRET`; ответ кэшируется в `helper_briefs` на вид и день, без ключа
  или при сбое пишут правила `HelperFacts.rules`. Жалобы: 8 настоящих из обзоров бота, без имён и телефонов.

## Design

Admin and mobile use coral/cream Claude-style palette.

- Compatibility token names `brand-green-*` and `brand-blue-*` remain.
- Values are coral.
- Semantic success remains green.
- Admin design source: `admin-panel/design-tokens-admin.md`.
- Mobile design source: `_reference/design-tokens.md`.

## Security / Release Risks

Current high-priority risks:

- receipt photos are public-readable in MinIO;
- storefront/PIM/SSH credentials in existing credential docs need rotation;
- SMS provider/rate limiting/RBAC hardening remain incomplete;
- POSM device key is shared rather than per-device;
- backup/restore must be tested for release.

Do not copy secrets from existing credential files into new docs, logs, issue bodies, or screenshots.

## Engineering Rules

- Reproduction-first where feasible.
- Minimal scoped changes.
- DTOs mirror between backend and frontend.
- Backend business errors use `AppException(ErrorCode, message, status)`.
- Controllers return DTOs, not entities.
- Applied Flyway migrations are immutable.
- Keep docs/notes updated after meaningful behavior changes.
- No raw UI hexes in production feature code; use tokens.

## Commands

Backend:

```bash
cd admin-panel/backend
export JAVA_HOME=/Users/amir/Library/Java/JavaVirtualMachines/temurin-22.0.2/Contents/Home
./gradlew test
./gradlew build
```

Admin:

```bash
cd admin-panel/frontend
npm run lint
npm test
npm run build
```

Local stack:

```bash
docker compose up -d
```

Prod checks:

```bash
curl https://epharm.inkar.kz/api/health
```

POSM local smoke:

```bash
curl -s -X POST http://localhost:8080/api/posm/recommend \
  -H 'X-Posm-Key: dev-posm-key' \
  -H 'Content-Type: application/json' \
  -d '{"pharmacistId":"u_smoke","pharmacyId":"ph_smoke","sessionId":"s1","cart":[{"barcode":"4603423004936","name":"Аквалор","qty":1}]}'
```

## Current Roadmap

See `admin-panel/PLAN.md` and `docs/RELEASE-CHECKLIST.md`.
