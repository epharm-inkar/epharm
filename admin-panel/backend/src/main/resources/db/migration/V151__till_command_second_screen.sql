-- V151: the customer screen that is connected but off in Windows («Только экран компьютера», Win+P), switched on without
-- AnyDesk (INK-738, 26.12.2026). Sixteen all-in-one tills had it, and their diagnostics showed one monitor.
SET LOCAL lock_timeout = '5s';

ALTER TABLE till_commands DROP CONSTRAINT till_commands_action_check;
ALTER TABLE till_commands ADD CONSTRAINT till_commands_action_check
    CHECK (action IN ('diagnostics', 'restart', 'brightness', 'second_screen'));
