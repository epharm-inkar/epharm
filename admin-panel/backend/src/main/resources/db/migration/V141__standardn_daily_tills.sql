-- 11.12.2026, owner: «их надо начинать учитывать и указывать их тогда в админке, чтобы покрытие было честным». A pharmacy
-- often sells from two or three tills and ePharm stood on one of them: the pharmacy counted as covered while its other
-- tills sent nothing. Coverage now also counts tills: every Standard-N workstation (SESSIONS.WS_ID) that sold that day,
-- and of them those whose receipts ePharm got from the till itself (matched by DOCS.ID, the central import not counted).
CREATE TABLE standardn_daily_tills (
    day             date         NOT NULL,
    profile_id      bigint       NOT NULL,
    ws_id           bigint       NOT NULL,
    receipts        integer      NOT NULL,
    epharm_receipts integer      NOT NULL,
    PRIMARY KEY (day, profile_id, ws_id)
);

ALTER TABLE standardn_daily_coverage ADD COLUMN sn_tills integer NOT NULL DEFAULT 0;
ALTER TABLE standardn_daily_coverage ADD COLUMN covered_tills integer NOT NULL DEFAULT 0;
COMMENT ON COLUMN standardn_daily_coverage.sn_tills IS 'Standard-N workstations that sold that day (0: tills not read yet).';
COMMENT ON COLUMN standardn_daily_coverage.covered_tills IS 'Of them, those whose own receipts reached ePharm from the till.';
