-- Stockroom V2: Product Cost, Default Selling Price, and Multi-Price Tiers

ALTER TABLE products
    ADD COLUMN unit_cost DECIMAL(12, 2) NOT NULL DEFAULT 0.00 AFTER reorder_level,
    ADD COLUMN default_price DECIMAL(12, 2) NOT NULL DEFAULT 0.00 AFTER unit_cost;

CREATE TABLE product_prices (
    id VARCHAR(36) PRIMARY KEY,
    product_id VARCHAR(36) NOT NULL,
    tier_name VARCHAR(80) NOT NULL,
    min_qty INT NOT NULL DEFAULT 1,
    price DECIMAL(12, 2) NOT NULL,
    currency VARCHAR(10) NOT NULL DEFAULT 'PHP',
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_price_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
    UNIQUE KEY uq_product_tier_minqty (product_id, tier_name, min_qty),
    INDEX idx_price_product (product_id)
);

-- Backfill realistic costs & default prices for existing seeded products
UPDATE products SET unit_cost = 1150.00, default_price = 1350.00 WHERE sku = 'RICE-25';
UPDATE products SET unit_cost = 92.00,   default_price = 115.00  WHERE sku = 'OIL-1L';
UPDATE products SET unit_cost = 64.00,   default_price = 82.00   WHERE sku = 'SUG-1K';
UPDATE products SET unit_cost = 21.50,   default_price = 28.00   WHERE sku = 'SARD-155';
UPDATE products SET unit_cost = 11.00,   default_price = 15.00   WHERE sku = 'NOOD-60';
UPDATE products SET unit_cost = 9.50,    default_price = 15.00   WHERE sku = 'WATER-500';
UPDATE products SET unit_cost = 118.00,  default_price = 148.00  WHERE sku = 'DET-1K';
UPDATE products SET unit_cost = 185.00,  default_price = 230.00  WHERE sku = 'COF-3IN1';

-- Seed multi-price tiers (Wholesale & Distributor) for existing seeded products
INSERT IGNORE INTO product_prices (id, product_id, tier_name, min_qty, price, currency, active)
SELECT UUID(), id, 'Wholesale', 10, ROUND(default_price * 0.92, 2), 'PHP', TRUE
FROM products WHERE sku IN ('RICE-25', 'OIL-1L', 'SUG-1K', 'SARD-155', 'NOOD-60', 'WATER-500', 'DET-1K', 'COF-3IN1');

INSERT IGNORE INTO product_prices (id, product_id, tier_name, min_qty, price, currency, active)
SELECT UUID(), id, 'Distributor', 50, ROUND(default_price * 0.86, 2), 'PHP', TRUE
FROM products WHERE sku IN ('RICE-25', 'OIL-1L', 'SUG-1K', 'SARD-155', 'NOOD-60', 'WATER-500', 'DET-1K', 'COF-3IN1');
