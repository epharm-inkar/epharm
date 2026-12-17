# Pharmacist cabinet (`/learn`): what it does, item by item

Inventory taken from `origin/main` a87e0cce on 17.12.2026, before the cabinet redesign. Every item must
work the same after the redesign. The cabinet is already React 19 (same app as the admin,
`admin-panel/frontend/src/features/learner`); the redesign changes look and layout, not the API, routes,
saved data or rules.

How an item is checked:

- **J**: `artifact-tests/learner-course-journey.spec.ts`, the built app against an in-memory mobile API,
  at 375×812 and 1440×900 (walk «signs in and passes a whole course» and «every cabinet section opens»);
- **U**: the existing Vitest suites of `features/learner`, `app/router.learner*.test.tsx`, `features/merch`;
- **A**: the existing artifact test `learner-personal-data.spec.ts`;
- **M**: looked at by hand in the browser (screenshots in the PR).

## Routes

| Route | Screen | Check |
| --- | --- | --- |
| `/learn` | sign-in, or home | J, U |
| `/learn/enter` | one-time entry from the till (`LearnerOneTimeEntryPage`, `POST /api/mobile/auth/one-time`) | U |
| `/learn/training` | all courses: «Мои курсы» / «История обучения» | J, U |
| `/learn/earn` | «Бонусы» (`EarnSection`) | J, U |
| `/learn/certificates` | certificates | J, U |
| `/learn/profile` | profile | J, U |
| `/learn/recommendations` | «Что предлагать» (out of the menu, opens by address) | J, U |
| `/learn/catalog`, `/learn/receipts` | open home (old addresses) | U |
| `/learn/course/:assignmentId` | course page | J, U |
| `/learn/course/:assignmentId/lesson/:lessonId` | lesson page | J, U |
| `/learn/merch/visits` | monthly visit (`MonthlyVisitPanel`) | U |
| `/learn/merch/tasks/:taskId` | merch task (`LearnerMerchTask`) | U |
| `/learn/merch/claim` | CRM executor confirmation (`MerchClaimPage`, own sign-in, SMS) | U |

## Session and sign-in

1. Sign-in by IIN or phone and password (`POST /api/mobile/auth/login`, IIN in the old `{iin, password}` body). J, U
2. The button stays off until the identifier parses and the password has 4+ characters. U
3. Server error text shown in an alert (wrong password). J
4. «Нет пароля? Задайте его на кассе…» note; secure-connection note. M
5. Show/hide password. U
6. Language switch RU/ҚАЗ on the sign-in page; a language picked before sign-in goes to the card after it (`PUT /api/mobile/me/language`). U
7. Tokens in `localStorage` (`epharm.learner.tokens`), session fallback when storage is blocked, old `sessionStorage` tokens migrated. U
8. Refresh on 401 (`POST /api/mobile/auth/refresh`, one refresh per token), expired session returns to sign-in. U, A
9. Requests of a replaced session are dropped (no data of account A shown to account B). A, U
10. Sign-out: local session cleared at once, `POST /api/mobile/auth/logout` best effort; from the header (phone), the sidebar (desktop) and the profile. J, U
11. Pending account (`status: pending`): «Аккаунт ожидает подтверждения HQ», no balance polling. U
12. PWA: manifest, Apple tags and the `/learn` service worker only while the cabinet is open. U
13. Page title «ePharm — Обучение», `body.learner-portal` class while mounted. U

## Navigation and shell

14. Five sections: Главная, Бонусы, Обучение, Сертификаты, Профиль; bottom bar on a phone, sidebar from 1024 px; active item marked (`aria-current`). J, U
15. Labels never cut on a phone (ru and kk); bar scrolls sideways with enlarged system text. U, M
16. Page header: section title, pharmacy and city on home, «Обновить» (reloads everything), language, sign-out on a phone. J, M
17. Course and lesson pages hide the portal header and the navigation (focus mode). J
18. Page-level error banner; a refused lesson save scrolls it into view. U

## Home

19. Personal balance (`GET /api/mobile/me/balance`), refreshed every 30 s, on focus and visibility; loading, error with «Повторить». J, U, A
20. Pre-launch note under the balance when `preLaunch`. U
21. «Установите ePharm на телефон» card (Chromium «Установить», iPhone hint, «Не сейчас» remembered). U
22. «Фотоотчёт аптеки» → `/learn/merch/visits`, and «На главную» back. U
23. «Ваши курсы»: only courses available now, not completed; started first, then priority, then due date; «Все курсы». J, U
24. Course card: title opens the course, the whole card opens it, «Обязательно», progress «N из M уроков», status, «Пройти до …», «Дальше: …», button «Начать курс» / «Продолжить обучение» / «Открыть курс» / «Повторить материалы», «Скачать сертификат» for a finished one. J, U
25. Empty: «Сейчас нет курсов к прохождению». U

## Training list

26. «Все доступные курсы», count; filter «Мои курсы» / «История обучения» with counts. J
27. Empty states «Новых курсов пока нет», «Завершённых курсов пока нет». U

## Course page

28. Back to «Обучение»; title; status, «Обязательно», «Высокий/Критический приоритет». J, M
29. Course handout download («Памятка…», «Скачать PDF»). J
30. Short description; progress bar and «N из M уроков»; «Пройти до …» (red while open), pharmacy and city, result. J
31. Main button «Начать курс» (starts: `POST …/start`, then the first lesson) / «Продолжить» + next lesson title. J, U
32. «Программа откроется …» for a scheduled course. U
33. Offline part: event card (date, address, seats, map link), «Отметить посещение по QR»; event choice list (`GET …/events`, `POST …/events/:id`), «Мест нет». U
34. Attendance dialog: camera QR scan (jsQR), six-digit code or link, errors (no camera, denied), `POST …/events/check-in/:token` or `…/check-in-code/:code`. U
35. Stage card: «Уроки курса», course description folded («О курсе подробнее»/«Свернуть»), lessons and minutes. J
36. Course path: done / next / locked lessons, lesson kind and minutes, «самопроверка», lesson test as a sub-step, «Начать»/«Продолжить» on the next one, certificate at the end (or none for an introduction course). J, U
37. Stage without lessons: «Открыть материал», «Завершить этап» (`PATCH …/stages/:id`). U
38. Finished course: «Программа завершена», result, «Начислено …», «Открыть сертификат». J

## Lesson page

39. «К содержанию курса»; «Урок N из M» (lesson test as «тест урока»); title, description, minutes, kind chips, materials count. J
40. Locked lesson: «Урок пока недоступен», which lesson to finish first. U
41. Text read part by part with a reading pause («Читайте ещё N с»), «Назад», «Дальше», «К самопроверке». J, U
42. Self-check one question at a time, «Проверить», «Верно!»/«Не совсем» with the explanation, wrong ones come back, «Все ответы верные», passed state with «Повторить». J, U
43. Video: no seeking ahead, speed 1×, resume from the saved second, «Просмотрено N%», «Для завершения нужно N%», progress saved every 5% and at the threshold (`PATCH …/lessons/:id` with `mediaDurationSeconds`). J, U
44. Course reviewer card: video winds forward, text does not wait. U
45. Lesson test and final test: rules card, one question per screen, «Назад»/«Дальше», «К отправке», answer review grid, «Отправить ответы» (`POST …/quiz`), passed, failed with lessons to repeat, «Пройти тест снова» with new option order, «Вернуться к видеоуроку». J, U
46. Finish button states: «Сначала пройдите тест», «Дождитесь окончания эфира», «Досмотрите видео», «Дочитайте урок», «Ответьте на вопросы самопроверки», «Урок изучен, дальше», «Следующий урок», «Завершить курс». J, U
47. Materials: images with a full-screen viewer, video, audio, files with size; external link; «Материалы этого урока пока не добавлены». U
48. Live lesson: status, schedule, participants, embedded YouTube/Vimeo or an external link, reactions, polls with voting, chat and questions, polling every 4/15 s. U
49. Course preview in the admin reuses the lesson screen (`preview`): nothing saved, nothing locked. U (lms `CoursePreview.test.tsx`)

## Bonuses (`EarnSection`)

50. Today's bonus, week place, level and progress to the next level. J, U
51. Product lists: «Товары месяца», «С бонусом», «Есть в моей аптеке», sort «Чаще продают»/«Больше бонус», «Показать ещё». J, U
52. Product card dialog: when to offer, what to say, facts, advantages, Q&A. U
53. Sales by period (today/week/month): bonus, receipts, units, products. U
54. Leaderboard: pharmacists / pharmacies, period, own place. U

## Recommendations, certificates, profile

55. «Вы чаще всего продаёте» (`GET /api/mobile/me/top-products?days=30`) and all till hints (`GET /api/mobile/me/recommendations`), trigger and extra conditions, offers with price, bonus, script, advantages; loading, error, empty. J, U
56. Certificates list: program, number, date, score, PDF link; empty «Сертификатов пока нет». J, U
57. Profile: name, tier, balance (loading/error/retry, pre-launch), phone, IIN, pharmacy (wrapped, never cut), city, «N из M завершено», language kept on the card. J, U
58. «ИИН и ФИО» sources and the full-name claim (`GET/POST /api/mobile/me/identity…`). U
59. Bank card placeholder: «Не подключена», «Функционал выплат находится в разработке», no card fields. J, U
60. «Безопасность»: text and «Выйти из профиля». J

## Merch inside the cabinet

61. Monthly visit: pharmacies, month, «Начать или продолжить визит». U
62. Merch task with photos (upload via form, photo preview fetched with the session). U
63. CRM executor confirmation with SMS code and hand-off back to CRM. U
