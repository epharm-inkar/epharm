-- V150: the brightness of the pharmacist's screen without AnyDesk (INK-738, 25.12.2026). On the all-in-one tills this
-- one number decides whether the customer screen is lit and whether the pharmacist can work, and it differs from till to
-- till: Кошкарбаева 48 could not work at the common 90%. The only action that carries a value: a percent, 0 to 100.
SET LOCAL lock_timeout = '5s';

ALTER TABLE till_commands ADD COLUMN percent SMALLINT;
ALTER TABLE till_commands DROP CONSTRAINT till_commands_action_check;
ALTER TABLE till_commands ADD CONSTRAINT till_commands_action_check
    CHECK (action IN ('diagnostics', 'restart', 'brightness'));
ALTER TABLE till_commands ADD CONSTRAINT ck_till_commands_percent
    CHECK ((action = 'brightness') = (percent IS NOT NULL) AND (percent IS NULL OR percent BETWEEN 0 AND 100));
