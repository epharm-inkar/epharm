-- Course reviewers (owner, 29.11.2026: «я как админ хочу быстренько проходить курсы… 5 минут я же не буду смотреть»).
-- A reviewer's card passes a course like any pharmacist, but the lesson video winds forward and the server does not
-- hold its progress back by real watching time. Only test cards get it; a real pharmacist never does.
ALTER TABLE pharmacists ADD COLUMN course_reviewer BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN pharmacists.course_reviewer IS
    'Test card of a course reviewer (HQ, a course owner): video seeks freely, no watch-time check. Never for real pharmacists.';

-- The Petrovax test cards HQ and the course owners use (29.11.2026); absent on a fresh database, so nothing changes there.
UPDATE pharmacists SET course_reviewer = true
WHERE id IN ('ph_test_petrovax_1', 'ph_test_petrovax_2', 'ph_test_petrovax_3', 'ph_demo_petrovax_20261126');
