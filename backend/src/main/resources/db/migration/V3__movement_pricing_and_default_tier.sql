-- Stockroom V3: Default price tier in product_prices + price capture on Stock Out movements

ALTER TABLE product_prices
    ADD COLUMN is_default BOOLEAN NOT NULL DEFAULT FALSE AFTER active;

-- Ensure every existing product has a Default price tier in product_prices synced with products.default_price
INSERT IGNORE INTO product_prices (id, product_id, tier_name, min_qty, price, currency, active, is_default)
SELECT UUID(), id, 'Default', 1, default_price, 'PHP', TRUE, TRUE
FROM products;

-- Capture selected price tier & amount on movements (especially Stock Out)
ALTER TABLE movements
    ADD COLUMN price_tier_id VARCHAR(36) NULL AFTER qty,
    ADD COLUMN price_tier_name VARCHAR(80) NULL AFTER price_tier_id,
    ADD COLUMN unit_price DECIMAL(12, 2) NULL AFTER price_tier_name,
    ADD COLUMN line_total DECIMAL(12, 2) NULL AFTER unit_price;
