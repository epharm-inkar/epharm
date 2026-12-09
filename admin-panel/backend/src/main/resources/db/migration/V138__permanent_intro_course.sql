-- INK-444 (owner, 09.12.2026): «убрать вот этот тестовый курс, ФармаPay убрать отовсюду… сделать ещё отдельный курс…
-- где будет одно видео… Без получения сертификата, просто ознакомление, которое можно пройти один раз… постоянный для всех
-- фармацевтов, и старых, и новых, автоматически».
-- The script is safe to run again: the integration test replays it on a seeded database.

-- 1. Two program settings. They are set here, in a committed migration, and by no API.
ALTER TABLE training_programs ADD COLUMN IF NOT EXISTS auto_assign_all BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE training_programs ADD COLUMN IF NOT EXISTS issues_certificate BOOLEAN NOT NULL DEFAULT TRUE;

COMMENT ON COLUMN training_programs.auto_assign_all IS
    'Permanent course: every active or pending pharmacist, existing and new, is enrolled automatically, without a deadline.';
COMMENT ON COLUMN training_programs.issues_certificate IS
    'FALSE: completing the program issues no certificate (an introduction, not an exam).';

-- 2. The developers' test course (lesson «Как устроена экосистема INKAR», «Связь PharmaPay, кассового модуля…»).
-- Archive the course and its programs; unfinished assignments are cancelled, finished ones stay as history.
UPDATE training_assignments a
SET status = 'cancelled', cancelled_at = now(), updated_at = now(),
    completion_reason = 'Тестовый курс снят'
FROM training_program_versions v
WHERE v.id = a.program_version_id
  AND a.status NOT IN ('completed', 'cancelled')
  AND v.program_id IN (
      SELECT tv.program_id FROM training_program_versions tv
      WHERE tv.online_course_id IN (
          SELECT course_id FROM course_lessons WHERE title ILIKE '%Как устроена экосистема INKAR%'));

UPDATE training_programs
SET status = 'archived', archived_at = COALESCE(archived_at, now()), updated_at = now()
WHERE status <> 'archived'
  AND id IN (
      SELECT tv.program_id FROM training_program_versions tv
      WHERE tv.online_course_id IN (
          SELECT course_id FROM course_lessons WHERE title ILIKE '%Как устроена экосистема INKAR%'));

UPDATE courses
SET status = 'archived', updated_at = now()
WHERE status <> 'archived'
  AND id IN (SELECT course_id FROM course_lessons WHERE title ILIKE '%Как устроена экосистема INKAR%');

-- 3. No «PharmaPay» left in any course text a pharmacist can open, including finished history.
UPDATE courses
SET title = regexp_replace(title, 'pharma ?pay', 'ePharm', 'gi'),
    description = regexp_replace(description, 'pharma ?pay', 'ePharm', 'gi'),
    updated_at = now()
WHERE title ~* 'pharma ?pay' OR description ~* 'pharma ?pay';

UPDATE course_lessons
SET title = regexp_replace(title, 'pharma ?pay', 'ePharm', 'gi'),
    description = regexp_replace(description, 'pharma ?pay', 'ePharm', 'gi'),
    content = regexp_replace(content, 'pharma ?pay', 'ePharm', 'gi'),
    quiz_questions = regexp_replace(quiz_questions::text, 'pharma ?pay', 'ePharm', 'gi')::jsonb,
    updated_at = now()
WHERE title ~* 'pharma ?pay' OR description ~* 'pharma ?pay' OR content ~* 'pharma ?pay'
   OR quiz_questions::text ~* 'pharma ?pay';

UPDATE training_programs
SET name = regexp_replace(name, 'pharma ?pay', 'ePharm', 'gi'),
    short_description = regexp_replace(short_description, 'pharma ?pay', 'ePharm', 'gi'),
    description = regexp_replace(description, 'pharma ?pay', 'ePharm', 'gi'),
    updated_at = now()
WHERE name ~* 'pharma ?pay' OR short_description ~* 'pharma ?pay' OR description ~* 'pharma ?pay';

-- 4. The introduction: one video (the owner's 3-minute «Как работает ePharm», sent to Dmitry on 01.12.2026),
-- served by the admin frontend from public/media (nginx answers Range requests with 206, so iPhone Safari plays it).
-- Owned by the oldest active administrator, preferring a system administrator. A fresh database has none: skipped.
INSERT INTO courses (id, title, status, category, lessons, duration_min, bonus, created_by, description)
SELECT 'crs_epharm_intro', 'Как работает ePharm', 'published', 'Вводный курс', 1, 3, 0, owner.id::text,
       'ePharm: инструмент дополнительного заработка для фармацевтов. Короткий ролик о том, как всё устроено.'
FROM (SELECT id FROM admin_users WHERE status = 'active'
      ORDER BY (role = 'SYSTEM_ADMIN') DESC, created_at LIMIT 1) owner
ON CONFLICT (id) DO NOTHING;

INSERT INTO course_lessons (id, course_id, title, description, kind, video_url, duration_min, order_no,
                            required_lesson, minimum_watch_pct)
SELECT 'lsn_epharm_intro_video', 'crs_epharm_intro', 'Как работает ePharm', 'Ролик на 3 минуты',
       'video', '/media/kak-rabotaet-epharm.mp4', 3, 0, TRUE, 80
FROM courses WHERE id = 'crs_epharm_intro'
ON CONFLICT (id) DO NOTHING;

INSERT INTO training_programs (id, name, short_description, description, category, allowed_formats, status,
                               published_at, normative_days, created_by, auto_assign_all, issues_certificate)
SELECT 'e9a4f1c2-7b1d-4c55-9e0a-2f5d3c8b1a01', 'Как работает ePharm', 'Вводный ролик на 3 минуты',
       'Знакомство с ePharm для всех фармацевтов. Один ролик, без теста и без сертификата.',
       'Вводный курс', 'online', 'published', now(), 14, c.created_by::uuid, TRUE, FALSE
FROM courses c WHERE c.id = 'crs_epharm_intro'
ON CONFLICT (id) DO NOTHING;

INSERT INTO training_program_versions (id, program_id, version_no, allowed_formats, online_course_id,
                                       passing_score, max_attempts, completion_bonus, snapshot_json, created_by)
SELECT 'e9a4f1c2-7b1d-4c55-9e0a-2f5d3c8b1a02', p.id, 1, 'online', 'crs_epharm_intro', 0, 1, 0,
       '{"source":"V138__permanent_intro_course"}', p.created_by
FROM training_programs p WHERE p.id = 'e9a4f1c2-7b1d-4c55-9e0a-2f5d3c8b1a01'
ON CONFLICT (id) DO NOTHING;

INSERT INTO training_program_stages (id, version_id, stage_key, type, title, order_no, required, applicable_formats)
SELECT 'e9a4f1c2-7b1d-4c55-9e0a-2f5d3c8b1a03', v.id, 'online', 'online_course', 'Как работает ePharm', 0, TRUE, 'online'
FROM training_program_versions v WHERE v.id = 'e9a4f1c2-7b1d-4c55-9e0a-2f5d3c8b1a02'
ON CONFLICT (id) DO NOTHING;
