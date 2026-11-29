-- A course's own handout (owner, 29.11.2026: «на её странице видеть вот эту общую презентацию, которую они предоставили,
-- чтобы её можно было где-то скачать сверху»): a file the pharmacist downloads from the top of the course page.
ALTER TABLE courses ADD COLUMN handout_url TEXT;
ALTER TABLE courses ADD COLUMN handout_title TEXT;

COMMENT ON COLUMN courses.handout_url IS 'File to download from the top of the course page (the producer''s deck), or NULL.';
COMMENT ON COLUMN courses.handout_title IS 'Name of that file as the pharmacist sees it.';

-- Petrovax «7 решений для первого стола»: the producer's approved deck as a PDF, and the lesson mini-tests pass at
-- 4 of 5 (3 of 4) instead of 3 of 5 (owner, 29.11.2026: «Пускай будет четыре из пяти»). Absent on a fresh database.
UPDATE courses
SET handout_url = '/downloads/petrovax-7-resheniy-2026-11.pdf',
    handout_title = 'Презентация Петровакс «7 решений для первого стола»'
WHERE id = 'crs_891df9da3c80';

UPDATE course_lessons SET quiz_passing_score = 75
WHERE course_id = 'crs_891df9da3c80' AND kind = 'quiz';
