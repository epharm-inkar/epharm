-- What pharmacists open in the cabinet (INK-681, 22.12.2026). Until now only sign-ins were stored, so nobody could say
-- which sections people use, where they stop in a course, or that a page broke on their screen. Names and targets only:
-- no typed text, no IIN, no phone. Rows older than app.analytics.cabinet-keep-days (180) are removed every night.
CREATE TABLE cabinet_events (
    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    pharmacist_id VARCHAR(64)  NOT NULL REFERENCES pharmacists(id) ON DELETE CASCADE,
    visit         VARCHAR(16)  NOT NULL,
    name          VARCHAR(16)  NOT NULL CHECK (name IN ('open', 'section', 'course', 'lesson', 'product', 'error')),
    target        VARCHAR(120) NOT NULL DEFAULT '',
    source        VARCHAR(8)   NOT NULL CHECK (source IN ('till', 'app', 'browser')),
    device        VARCHAR(8)   NOT NULL CHECK (device IN ('phone', 'desktop')),
    occurred_at   TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX idx_cabinet_events_time ON cabinet_events (occurred_at);
CREATE INDEX idx_cabinet_events_person ON cabinet_events (pharmacist_id, occurred_at);
COMMENT ON TABLE cabinet_events IS
    'Screens of the /learn cabinet opened by a signed-in pharmacist, and errors on them. Analytics only, safe to truncate.';
