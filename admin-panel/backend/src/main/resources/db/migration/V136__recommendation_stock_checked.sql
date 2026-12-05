-- Owner, 05.12.2026: the till shows an offer only when its pharmacy has the product (till 1.0.107). The server then sends
-- spare offers and records every one of them; the till confirms only those it showed (displayed_at). An offer from such
-- an answer (stock_checked) counts as shown only once the till confirmed it or it was sold, so hidden offers never reach
-- the analytics, the rules' conversion, the pharmacist feed or the campaign reports.
ALTER TABLE recommendation_events ADD COLUMN stock_checked BOOLEAN NOT NULL DEFAULT FALSE;

-- Every report reads offers through this view. It lists the table's columns as of V136: a column added later must be
-- added here too (CREATE OR REPLACE VIEW with the new column at the end).
CREATE VIEW recommendation_shows AS
SELECT *
FROM recommendation_events
WHERE NOT stock_checked OR displayed_at IS NOT NULL OR sold_at IS NOT NULL;

-- Offers since the server learned the stock check (v0.2.80, live 05.12.2026 16:52 Almaty) came from stock-checked
-- answers once the tills took 1.0.107 (pilot 16:53, every till from 17:57): mark them, so the offers the tills hid
-- leave the reports. Unconfirmed offers of the few tills still on 1.0.106 in that hour leave with them.
UPDATE recommendation_events SET stock_checked = TRUE WHERE shown_at >= TIMESTAMPTZ '2026-12-05 11:52:00+00';
