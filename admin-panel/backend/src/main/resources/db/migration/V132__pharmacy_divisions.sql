-- Divisions of the network by Standard-N profile (the pharmacy code of the INKAR division table). Owner, 03.12.2026:
-- substitutions «в разрезе аптек… переключатель: фармацевты, аптеки и города, возможно, дивизионы».
-- The rows are loaded from the division table on the server: names of people do not belong in the repository.
CREATE TABLE pharmacy_divisions (
    standardn_profile_id BIGINT       PRIMARY KEY,
    division             SMALLINT     NOT NULL CHECK (division > 0),
    director             VARCHAR(255) NOT NULL DEFAULT '',
    updated_at           TIMESTAMPTZ  NOT NULL DEFAULT now()
);
COMMENT ON TABLE pharmacy_divisions IS
    'INKAR division of a pharmacy, by pharmacies.standardn_profile_id. No row: the division is unknown.';
