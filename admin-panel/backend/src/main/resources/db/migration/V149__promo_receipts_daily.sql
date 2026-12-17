-- 17.12.2026: the promo block of Analytics reads the daily sums instead of unpacking every receipt line of the period
-- (17 s for 30 days on prod, over the 15 s page limit). The one figure the other daily tables cannot give is the
-- number of receipts with at least one promo product: a receipt with two promos would count twice in promo_sales_daily.
CREATE TABLE promo_receipts_daily (
    day            DATE    PRIMARY KEY,
    promo_receipts INTEGER NOT NULL
);

COMMENT ON TABLE promo_receipts_daily IS
    'Receipts (no refunds) with at least one active promo product, by Almaty day. Derived: safe to truncate together with pharmacist_sales_days.';

ALTER TABLE pharmacist_sales_days ADD COLUMN promo_receipts BOOLEAN NOT NULL DEFAULT FALSE;
COMMENT ON COLUMN pharmacist_sales_days.promo_receipts IS 'promo_receipts_daily holds this day too.';
