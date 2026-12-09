-- 09.12.2026, owner: the dashboard divided by every pharmacy card (537, closed ones and warehouses included) and every
-- pharmacist card (1 039). The base is now what really sold that day in the central Standard-N database.

-- Who sold on a Standard-N day: one row per profile (pharmacy), cash-desk user and day, with that user's IIN.
CREATE TABLE standardn_daily_sellers (
    day        date        NOT NULL,
    profile_id bigint      NOT NULL,
    user_id    bigint      NOT NULL,
    iin        varchar(32),
    receipts   integer     NOT NULL,
    PRIMARY KEY (day, profile_id, user_id)
);

-- The coverage of each day, computed by the hourly job from the rows above and from pos_sales. Pharmacies: profiles that
-- sold that day, and those of them whose tills sent ePharm their own receipts (the central import does not count).
-- Sellers (owner 09.12: «уволенные, заведующие и дубли убирать, а то, что человек неделю не продавал, это норм»):
-- people who sold in the 30 days up to that day, one per IIN, the shared login -1 left out; recognised: ePharm saw
-- their IIN on its own receipts in the same 30 days.
CREATE TABLE standardn_daily_coverage (
    day                 date        PRIMARY KEY,
    sn_pharmacies       integer     NOT NULL,
    covered_pharmacies  integer     NOT NULL,
    sn_receipts         integer     NOT NULL,
    epharm_receipts     integer     NOT NULL,
    sn_sellers          integer     NOT NULL,
    recognized          integer     NOT NULL,
    sn_sellers_30d      integer     NOT NULL,
    recognized_30d      integer     NOT NULL,
    complete            boolean     NOT NULL,
    computed_at         timestamptz NOT NULL DEFAULT now()
);
