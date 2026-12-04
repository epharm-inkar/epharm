-- A picture for a «Товар месяца» without a promo picture: the site card's photo or a pack shot kept in the
-- cabinet (`/earn-photos/`). Empty means the promo's own picture or none.
ALTER TABLE month_products ADD COLUMN image_url TEXT;
