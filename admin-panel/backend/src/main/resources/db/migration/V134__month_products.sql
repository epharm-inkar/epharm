-- «Товары месяца» (Ivan's motivation list, 04.12.2026): products the network pushes this month. The pharmacist's
-- «Бонусы» tab shows them first, without a bonus unless a running promo pays one for the same product.
CREATE TABLE month_products (
    month       VARCHAR(7)  NOT NULL CHECK (month ~ '^[0-9]{4}-[0-9]{2}$'),
    product_id  VARCHAR(64) NOT NULL REFERENCES products(id),
    position    INT         NOT NULL DEFAULT 0,
    source      TEXT        NOT NULL DEFAULT '',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (month, product_id)
);
