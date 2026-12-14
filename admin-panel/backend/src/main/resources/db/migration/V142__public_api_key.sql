-- The read-only API for dashboards (owner, 14.12.2026: «создать какой-то API… придумать какой-то пароль сложный, чтобы я
-- сам его задал»). One key at a time, set in Settings by the head of HQ; only its SHA-256 is kept. No row: the API is off.
CREATE TABLE public_api_keys (
    id           SMALLINT     PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    key_sha256   CHAR(64)     NOT NULL,
    key_ending   VARCHAR(4)   NOT NULL,
    set_by       VARCHAR(255) NOT NULL,
    set_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
    last_used_at TIMESTAMPTZ
);
COMMENT ON TABLE public_api_keys IS
    'Key of /api/public/v1 (dashboards): SHA-256 of the key and its last four characters. No row: the API answers 503.';
