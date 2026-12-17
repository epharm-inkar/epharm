-- 17.12.2026, INK-542 (Sasha Rybkin): a product fell, «а он вообще есть в аптеках или нет… в каких аптеках есть, в каких
-- нет… и когда последняя продажа». The current stock of every pharmacy, read from the central Standard-N view WAREBASE_G
-- (lots of every profile) a few times a day and kept as one snapshot: one row per profile, the stock summed by product into
-- parallel arrays, like sn_sales_day. Measured 17.12.2026: 1.29 M profile x product pairs, 559 profiles, about 40 s to read.

CREATE TABLE sn_stock (
    profile_id  BIGINT      PRIMARY KEY,
    product_ids INTEGER[]   NOT NULL,
    qty_milli   BIGINT[]    NOT NULL,
    read_at     TIMESTAMPTZ NOT NULL
);
ALTER TABLE sn_stock ALTER COLUMN product_ids SET COMPRESSION lz4;
ALTER TABLE sn_stock ALTER COLUMN qty_milli SET COMPRESSION lz4;
COMMENT ON TABLE sn_stock IS
    'Current Standard-N stock (WAREBASE_G, positive sums only) of each profile: element i of the arrays is one product (sn_products.id) and its quantity in thousandths of a pack. Replaced whole on every read; derived, safe to truncate.';
