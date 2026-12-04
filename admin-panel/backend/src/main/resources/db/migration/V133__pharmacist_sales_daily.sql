-- The report by pharmacist reads these sums instead of the receipts. 03.12.2026: the report read every receipt line of the
-- period on each request, held the connection pool and the tills got 502. One day is computed at a time in the background.
CREATE TABLE pharmacist_sales_daily (
    day           DATE         NOT NULL,
    pharmacist_id VARCHAR(64)  NOT NULL,
    pharmacy_id   VARCHAR(64)  NOT NULL,
    reported_name TEXT,
    receipts      INTEGER      NOT NULL,
    amount        BIGINT       NOT NULL,
    packs         NUMERIC      NOT NULL,
    promo_packs   NUMERIC      NOT NULL,
    promo_amount  NUMERIC      NOT NULL,
    PRIMARY KEY (day, pharmacist_id, pharmacy_id)
);
COMMENT ON TABLE pharmacist_sales_daily IS
    'Receipts (no refunds) by Almaty day, pharmacist and pharmacy; a blank pharmacist is an unknown seller. Derived: safe to truncate together with pharmacist_sales_days.';
CREATE TABLE pharmacist_sales_days (
    day         DATE        PRIMARY KEY,
    promo_key   TEXT        NOT NULL,
    computed_at TIMESTAMPTZ NOT NULL
);
COMMENT ON TABLE pharmacist_sales_days IS
    'Days of pharmacist_sales_daily that are computed, when, and for which promo products (the key changes with the list).';
