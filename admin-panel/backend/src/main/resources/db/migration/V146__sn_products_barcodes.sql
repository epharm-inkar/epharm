-- 14.12.2026, owner (INK-527): the «Продажи» tab showed +65% in Almaty and +80% on promo while Standard-N sold +3.5% and
-- +5.2% in the network: it compared receipts that reached ePharm, and ePharm reached more tills every week. The tab now
-- counts sales and promo on the whole Standard-N sales; a promo product is matched by its barcodes (WARES.BARCODE keeps
-- them in one string split by «_»), as the receipts of the tills are.
ALTER TABLE sn_products ADD COLUMN barcodes TEXT[] NOT NULL DEFAULT '{}';
COMMENT ON COLUMN sn_products.barcodes IS 'Every barcode of the product in Standard-N (WARES.BARCODE split by «_»).';
