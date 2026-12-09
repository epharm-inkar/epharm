-- INK-444, 09.12.2026: the intro video «Как работает ePharm» is a welcome, not an urgent task. Permanent courses are
-- now assigned with normal priority; the assignments already made with «Высокий приоритет» get the same.
UPDATE training_assignments ta
   SET priority = 'normal',
       updated_at = now()
  FROM training_program_versions tpv
  JOIN training_programs tp ON tp.id = tpv.program_id
 WHERE ta.program_version_id = tpv.id
   AND tp.auto_assign_all = TRUE
   AND ta.priority = 'high';
