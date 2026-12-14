-- 14.12.2026, owner (INK-527): «апи было прямо полноценным, стопроцентным… недостающие данные подтягивать раз в день…
-- в сжатом виде, чтобы сервер не раздувало… за последние три месяца». ePharm sees the receipts of its own tills only; the
-- whole sales of every INKAR pharmacy, with the supplier of each batch, are read once a day from the central Standard-N
-- database and kept here for [app.standardn-sales.keep-days] days (92 by default).
--
-- Compact form: one row per Standard-N day (DOCDATE, the shift day) and profile (pharmacy). The lines of that day are
-- summed by product and supplier into parallel arrays; arrays over 2 kB are compressed by TOAST (lz4). About 41 000
-- product x supplier x pharmacy groups a day become about 470 rows a day.

CREATE TABLE sn_products (
    id           SERIAL       PRIMARY KEY,
    ware_uuid    VARCHAR(64)  NOT NULL UNIQUE,
    name         TEXT         NOT NULL DEFAULT '',
    manufacturer TEXT         NOT NULL DEFAULT '',
    category     TEXT         NOT NULL DEFAULT '',
    atc          TEXT         NOT NULL DEFAULT '',
    updated_at   TIMESTAMPTZ  NOT NULL DEFAULT now()
);
COMMENT ON TABLE sn_products IS 'Standard-N WARES (+ WARE_ATTRIBUTE) the stored sales refer to; id is ours, ware_uuid is WARES.ID.';

CREATE TABLE sn_suppliers (
    id   SERIAL PRIMARY KEY,
    name TEXT   NOT NULL UNIQUE
);
COMMENT ON TABLE sn_suppliers IS 'Suppliers (distributors) as Standard-N writes them on the batch (PARTS.SAGENT); empty name = not given.';

CREATE TABLE sn_profiles (
    id         BIGINT      PRIMARY KEY,
    caption    TEXT        NOT NULL DEFAULT '',
    city       TEXT        NOT NULL DEFAULT '',
    status     INTEGER,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
COMMENT ON TABLE sn_profiles IS 'Standard-N G$PROFILES: the pharmacy (or warehouse) a profile is, also when ePharm has no card for it.';

CREATE TABLE sn_sales_day (
    day            DATE      NOT NULL,
    profile_id     BIGINT    NOT NULL,
    receipts       INTEGER   NOT NULL,
    amount_tiyn    BIGINT    NOT NULL,
    returns        INTEGER   NOT NULL,
    returns_tiyn   BIGINT    NOT NULL,
    product_ids    INTEGER[] NOT NULL,
    supplier_ids   INTEGER[] NOT NULL,
    lines          INTEGER[] NOT NULL,
    qty_milli      BIGINT[]  NOT NULL,
    sum_tiyn       BIGINT[]  NOT NULL,
    PRIMARY KEY (day, profile_id)
);
ALTER TABLE sn_sales_day ALTER COLUMN product_ids SET COMPRESSION lz4;
ALTER TABLE sn_sales_day ALTER COLUMN supplier_ids SET COMPRESSION lz4;
ALTER TABLE sn_sales_day ALTER COLUMN lines SET COMPRESSION lz4;
ALTER TABLE sn_sales_day ALTER COLUMN qty_milli SET COMPRESSION lz4;
ALTER TABLE sn_sales_day ALTER COLUMN sum_tiyn SET COMPRESSION lz4;
COMMENT ON TABLE sn_sales_day IS
    'Sales (DOC_TYPE 3) minus returns (DOC_TYPE 9) of one Standard-N day and profile; the arrays are parallel: element i is one product x supplier. Money in tiyn, quantity in thousandths of a pack, sales positive. Derived: safe to truncate with sn_sales_days.';

CREATE TABLE sn_sales_sellers (
    day          DATE        NOT NULL,
    profile_id   BIGINT      NOT NULL,
    user_id      BIGINT      NOT NULL,
    iin          VARCHAR(32),
    name         TEXT        NOT NULL DEFAULT '',
    receipts     INTEGER     NOT NULL,
    amount_tiyn  BIGINT      NOT NULL,
    returns      INTEGER     NOT NULL,
    returns_tiyn BIGINT      NOT NULL,
    PRIMARY KEY (day, profile_id, user_id)
);
COMMENT ON TABLE sn_sales_sellers IS 'Receipts and returns of one Standard-N day by profile and cash-desk user (user_id 0: no session user).';

CREATE TABLE sn_sales_days (
    day      DATE        PRIMARY KEY,
    read_at  TIMESTAMPTZ NOT NULL,
    receipts INTEGER     NOT NULL,
    final    BOOLEAN     NOT NULL
);
COMMENT ON TABLE sn_sales_days IS
    'Days held in sn_sales_day. final: read after the next day was over, late receipts included; otherwise the job reads it again.';
