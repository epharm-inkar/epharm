-- Tills online by day (owner, 02.12.2026: «на главной не хватает графика по подключению ePharm к кассам, сколько касс
-- выходили в онлайн»). fulfillment_devices keeps only the last contact, so the day is written down while it is running.
CREATE TABLE till_presence_daily (
    day         DATE        NOT NULL,
    till_id     UUID        NOT NULL REFERENCES fulfillment_devices(id) ON DELETE CASCADE,
    pharmacy_id VARCHAR(64) NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
    PRIMARY KEY (day, till_id)
);
COMMENT ON TABLE till_presence_daily IS
    'Till (active credential) that contacted the server on this Almaty day. Filled by TillPresenceJob every 5 minutes.';

-- Days before the table existed: the most tills and pharmacies online at one moment of the day, from monitoring
-- (epharm_posm_devices_online, epharm_posm_devices_pharmacies_online; minutes of bulk registrations left out).
CREATE TABLE till_presence_history (
    day        DATE    PRIMARY KEY,
    tills      INTEGER NOT NULL CHECK (tills >= 0),
    pharmacies INTEGER NOT NULL CHECK (pharmacies >= 0)
);
COMMENT ON TABLE till_presence_history IS
    'Peak tills and pharmacies online by day before till_presence_daily: a lower bound of the tills seen that day.';

-- Production only: a fresh database has no pharmacies and no history.
INSERT INTO till_presence_history (day, tills, pharmacies)
SELECT v.day::date, v.tills, v.pharmacies
FROM (VALUES
    ('2026-11-24', 516, 434),
    ('2026-11-25', 525, 436),
    ('2026-11-26', 533, 441),
    ('2026-11-27', 545, 449),
    ('2026-11-28', 522, 441),
    ('2026-11-29', 516, 435),
    ('2026-11-30', 540, 447),
    ('2026-12-01', 553, 453)
) AS v(day, tills, pharmacies)
WHERE (SELECT COUNT(*) FROM pharmacies WHERE active) > 400;
