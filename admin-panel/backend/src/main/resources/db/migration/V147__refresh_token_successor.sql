-- Which token replaced this one at rotation. A refresh whose response was lost (network, two tabs) may present the
-- old token once more for a short while; it is accepted only while that successor is still active (17.12.2026).
ALTER TABLE refresh_tokens ADD COLUMN replaced_by uuid;
