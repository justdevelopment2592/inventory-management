-- Stockroom Inventory Management Schema (MySQL 8+)

CREATE TABLE products (
    id VARCHAR(36) PRIMARY KEY,
    sku VARCHAR(64) NOT NULL UNIQUE,
    name VARCHAR(255) NOT NULL,
    unit VARCHAR(64) NOT NULL,
    reorder_level INT NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE movements (
    id VARCHAR(36) PRIMARY KEY,
    movement_date DATE NOT NULL,
    product_id VARCHAR(36) NOT NULL,
    type VARCHAR(16) NOT NULL,
    qty INT NOT NULL,
    ref_type VARCHAR(100) NOT NULL,
    ref_no VARCHAR(120) NOT NULL,
    party VARCHAR(255),
    note VARCHAR(500),
    created_by VARCHAR(255) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_mov_product FOREIGN KEY (product_id) REFERENCES products(id),
    INDEX idx_mov_date (movement_date),
    INDEX idx_mov_product_date (product_id, movement_date),
    INDEX idx_mov_type_ref (type, ref_type, ref_no)
);

CREATE TABLE count_sessions (
    id VARCHAR(36) PRIMARY KEY,
    count_date DATE NOT NULL,
    ref_no VARCHAR(120) NOT NULL,
    counted_by VARCHAR(255) NOT NULL,
    items_counted INT NOT NULL,
    items_adjusted INT NOT NULL,
    created_by VARCHAR(255) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_count_date (count_date DESC)
);
