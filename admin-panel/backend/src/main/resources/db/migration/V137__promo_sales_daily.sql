-- «Отчёт по промо-товарам» (Sasha, 05.12.2026: which promo products sell well and which do not) reads these sums instead
-- of the receipts: reading every receipt line of a long period holds the pool the tills share (03.12.2026). The job of
-- pharmacist_sales_daily computes both tables for one day in one transaction.
CREATE TABLE promo_sales_daily (
    day         DATE        NOT NULL,
    promo_id    VARCHAR(64) NOT NULL,
    pharmacy_id VARCHAR(64) NOT NULL,
    receipts    INTEGER     NOT NULL,
    packs       NUMERIC     NOT NULL,
    amount      NUMERIC     NOT NULL,
    PRIMARY KEY (day, promo_id, pharmacy_id)
);
CREATE INDEX ix_promo_sales_daily_promo ON promo_sales_daily (promo_id, day);
COMMENT ON TABLE promo_sales_daily IS
    'Receipt lines (no refunds) of each active promo by Almaty day and pharmacy, every seller included. Derived: safe to truncate together with pharmacist_sales_days.';

-- Days computed before this table existed have no promo sums: the job computes them again, newest first.
ALTER TABLE pharmacist_sales_days ADD COLUMN promo_products BOOLEAN NOT NULL DEFAULT FALSE;
COMMENT ON COLUMN pharmacist_sales_days.promo_products IS 'promo_sales_daily holds this day too.';
