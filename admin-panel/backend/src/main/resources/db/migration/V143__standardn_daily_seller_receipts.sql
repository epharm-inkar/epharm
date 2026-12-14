-- 13.12.2026, owner: «всё исправляй, чтоб всё было максимально верно». Sellers were matched by day: a Standard-N IIN of
-- day D counted as recognised when an ePharm receipt printed on D carried it. Standard-N dates a receipt by its shift
-- (DOCS.DOCDATE): a shift opened on the 12th and still open on the 13th puts the 13th's receipts on the 12th, while
-- ePharm prints them on the 13th. On 12.12.2026 140 sellers whose receipts all reached ePharm under their own names
-- were counted as unknown (71.5 % instead of about 93 %). Now each receipt is matched by DOCS.ID: per day, profile and
-- Standard-N user, how many receipts they sold, how many ePharm got from the till, and how many of those ePharm put
-- on a pharmacist with the same IIN.
CREATE TABLE standardn_daily_seller_receipts (
    day                date        NOT NULL,
    profile_id         bigint      NOT NULL,
    user_id            bigint      NOT NULL,
    iin                varchar(32),
    receipts           integer     NOT NULL,
    epharm_receipts    integer     NOT NULL,
    own_name_receipts  integer     NOT NULL,
    PRIMARY KEY (day, profile_id, user_id)
);

COMMENT ON TABLE standardn_daily_seller_receipts IS
    'Standard-N receipts per shift day, profile and user, matched to ePharm by DOCS.ID (central import not counted).';
COMMENT ON COLUMN standardn_daily_seller_receipts.own_name_receipts IS
    'Of the receipts ePharm got from the till, those it put on a pharmacist whose IIN is the Standard-N user''s IIN.';
