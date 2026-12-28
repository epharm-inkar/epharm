-- INK-861, 28.12.2026: a task may be given to one pharmacist by name, and the cabinet keeps the orders a pharmacist made
-- for a customer from another pharmacy when the product was not on the shelf («спасённые продажи», INK-177).

ALTER TABLE kabinet_tasks DROP CONSTRAINT kabinet_tasks_executor_check;
ALTER TABLE kabinet_tasks ADD CONSTRAINT kabinet_tasks_executor_check
    CHECK (executor IN ('pharmacy', 'pharmacist', 'manager', 'division'));

ALTER TABLE kabinet_task_targets ADD COLUMN pharmacist_id VARCHAR(64);
CREATE INDEX kabinet_task_targets_pharmacist_idx ON kabinet_task_targets (pharmacist_id) WHERE pharmacist_id IS NOT NULL;

CREATE TABLE kabinet_rescues (
    id                   VARCHAR(64)  PRIMARY KEY,
    -- The pharmacy where the customer asked and the pharmacist who did not let them go.
    standardn_profile_id BIGINT       NOT NULL,
    pharmacist_id        VARCHAR(64)  NOT NULL DEFAULT '',
    pharmacist           VARCHAR(255) NOT NULL DEFAULT '',
    product              VARCHAR(500) NOT NULL DEFAULT '',
    amount               BIGINT       NOT NULL CHECK (amount >= 0),
    way                  VARCHAR(16)  NOT NULL CHECK (way IN ('pickup', 'courier')),
    -- The pharmacy that had the product.
    from_profile_id      BIGINT,
    status               VARCHAR(16)  NOT NULL CHECK (status IN ('waiting', 'paid', 'done', 'cancelled')),
    created_at           TIMESTAMPTZ  NOT NULL,
    updated_at           TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX kabinet_rescues_created_idx ON kabinet_rescues (created_at DESC);
COMMENT ON TABLE kabinet_rescues IS 'Orders made at a till from another pharmacy; amount in tenge, no data of the customer.';
