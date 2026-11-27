"""SQLite database initialization, realistic seed data generator, and schema inspection."""

from __future__ import annotations

import logging
import sqlite3
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS customers (
    customer_id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    region TEXT NOT NULL,
    signup_date DATE NOT NULL
);

CREATE TABLE IF NOT EXISTS products (
    product_id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_name TEXT NOT NULL,
    category TEXT NOT NULL,
    unit_price REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
    order_id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER NOT NULL REFERENCES customers(customer_id),
    order_date DATE NOT NULL,
    status TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS order_items (
    order_item_id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL REFERENCES orders(order_id),
    product_id INTEGER NOT NULL REFERENCES products(product_id),
    quantity INTEGER NOT NULL,
    unit_price REAL NOT NULL
);
"""

SAMPLE_CUSTOMERS = [
    (1, "Alice Johnson", "alice@example.com", "North", "2024-01-15"),
    (2, "Bob Smith", "bob@example.com", "South", "2024-02-20"),
    (3, "Charlie Davis", "charlie@example.com", "East", "2024-03-10"),
    (4, "Diana Prince", "diana@example.com", "West", "2024-04-05"),
    (5, "Evan Wright", "evan@example.com", "North", "2024-05-12"),
    (6, "Fiona Gallagher", "fiona@example.com", "South", "2024-06-18"),
    (7, "George Clark", "george@example.com", "East", "2024-07-22"),
    (8, "Hannah Abbott", "hannah@example.com", "West", "2024-08-30"),
    (9, "Ian Malcolm", "ian@example.com", "North", "2024-09-14"),
    (10, "Julia Roberts", "julia@example.com", "South", "2024-10-01"),
]

SAMPLE_PRODUCTS = [
    (1, "Wireless Noise-Canceling Headphones", "Electronics", 199.99),
    (2, "Ergonomic Mechanical Keyboard", "Electronics", 129.50),
    (3, "4K Ultra HD Monitor 27-inch", "Electronics", 349.00),
    (4, "Standing Desk Converter", "Furniture", 220.00),
    (5, "Ergonomic Office Mesh Chair", "Furniture", 280.00),
    (6, "Solid Oak Bookshelf", "Furniture", 175.00),
    (7, "Merino Wool Sweater", "Clothing", 89.00),
    (8, "Waterproof Trail Running Shoes", "Clothing", 115.00),
    (9, "Modern Data Engineering with Python", "Books", 45.00),
    (10, "Designing Data-Intensive Applications", "Books", 55.00),
]

SAMPLE_ORDERS = [
    (1, 1, "2025-01-10", "completed"),
    (2, 2, "2025-01-18", "completed"),
    (3, 3, "2025-02-05", "completed"),
    (4, 4, "2025-02-14", "completed"),
    (5, 1, "2025-03-01", "completed"),
    (6, 5, "2025-03-15", "completed"),
    (7, 2, "2025-04-10", "completed"),
    (8, 6, "2025-04-22", "cancelled"),
    (9, 7, "2025-05-04", "completed"),
    (10, 3, "2025-05-18", "completed"),
    (11, 4, "2025-06-02", "completed"),
    (12, 5, "2025-06-20", "pending"),
    (13, 1, "2025-07-08", "completed"),
    (14, 2, "2025-07-25", "completed"),
    (15, 7, "2025-08-12", "completed"),
    (16, 6, "2025-08-28", "processing"),
    (17, 3, "2025-09-15", "completed"),
    (18, 4, "2025-10-05", "completed"),
    (19, 5, "2025-11-11", "completed"),
    (20, 1, "2025-12-20", "completed"),
    # Note: Customers 8, 9, 10 have never placed an order!
]

SAMPLE_ORDER_ITEMS = [
    (1, 1, 1, 1, 199.99),
    (2, 1, 2, 1, 129.50),
    (3, 2, 3, 1, 349.00),
    (4, 3, 7, 2, 89.00),
    (5, 4, 4, 1, 220.00),
    (6, 4, 5, 1, 280.00),
    (7, 5, 9, 1, 45.00),
    (8, 5, 10, 1, 55.00),
    (9, 6, 8, 2, 115.00),
    (10, 7, 1, 1, 199.99),
    (11, 8, 6, 1, 175.00),
    (12, 9, 2, 2, 129.50),
    (13, 10, 3, 1, 349.00),
    (14, 11, 7, 1, 89.00),
    (15, 11, 8, 1, 115.00),
    (16, 12, 1, 1, 199.99),
    (17, 13, 5, 1, 280.00),
    (18, 14, 4, 1, 220.00),
    (19, 15, 9, 3, 45.00),
    (20, 16, 10, 1, 55.00),
    (21, 17, 1, 1, 199.99),
    (22, 17, 3, 1, 349.00),
    (23, 18, 2, 1, 129.50),
    (24, 19, 6, 1, 175.00),
    (25, 20, 1, 2, 199.99),
]

BUSINESS_DEFINITIONS = [
    "Revenue = SUM(oi.quantity * oi.unit_price) WHERE o.status = 'completed'",
    "Always use order_items.unit_price (historical transaction price) rather than products.unit_price when calculating order revenue or total spending.",
    "Completed orders are identified by orders.status = 'completed'.",
    "Average Order Value (AOV) is the average of per-order totals across completed orders: compute each order's total in a subquery or CTE grouped by o.order_id first, then apply AVG(order_total).",
    "Dates are stored as ISO-8601 strings (YYYY-MM-DD). For monthly aggregation use strftime('%Y-%m', date_column), and for year filtering use half-open ranges such as order_date >= '2025-01-01' AND order_date < '2026-01-01'.",
    "Inactive or non-purchasing customers are identified using LEFT JOIN orders o ON customers.customer_id = o.customer_id WHERE o.order_id IS NULL.",
]


def init_database(db_path: str | Path, force_reseed: bool = False) -> Path:
    """Initialize SQLite database, tables, and seed sample data."""
    path = Path(db_path)
    path.parent.mkdir(parents=True, exist_ok=True)

    needs_seed = force_reseed or not path.exists()

    conn = sqlite3.connect(path)
    try:
        conn.execute("PRAGMA foreign_keys = ON;")
        conn.executescript(SCHEMA_SQL)

        # Check if rows exist
        cursor = conn.cursor()
        cursor.execute("SELECT COUNT(*) FROM customers;")
        cust_count = cursor.fetchone()[0]

        if cust_count == 0 or force_reseed:
            cursor.execute("DELETE FROM order_items;")
            cursor.execute("DELETE FROM orders;")
            cursor.execute("DELETE FROM products;")
            cursor.execute("DELETE FROM customers;")

            cursor.executemany(
                "INSERT INTO customers (customer_id, customer_name, email, region, signup_date) VALUES (?, ?, ?, ?, ?);",
                SAMPLE_CUSTOMERS,
            )
            cursor.executemany(
                "INSERT INTO products (product_id, product_name, category, unit_price) VALUES (?, ?, ?, ?);",
                SAMPLE_PRODUCTS,
            )
            cursor.executemany(
                "INSERT INTO orders (order_id, customer_id, order_date, status) VALUES (?, ?, ?, ?);",
                SAMPLE_ORDERS,
            )
            cursor.executemany(
                "INSERT INTO order_items (order_item_id, order_id, product_id, quantity, unit_price) VALUES (?, ?, ?, ?, ?);",
                SAMPLE_ORDER_ITEMS,
            )
            conn.commit()
            logger.info("Seeded database at %s with e-commerce dataset.", path)
    finally:
        conn.close()

    return path


def get_schema_metadata(db_path: str | Path) -> dict[str, Any]:
    """Inspect SQLite schema and return table/column/foreign-key metadata for UI and prompts."""
    path = Path(db_path)
    if not path.exists():
        init_database(path)

    conn = sqlite3.connect(f"{path.resolve().as_uri()}?mode=ro", uri=True)
    try:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name;"
        )
        table_names = [row[0] for row in cursor.fetchall()]

        tables: list[dict[str, Any]] = []
        for tbl in table_names:
            cursor.execute(f"PRAGMA table_info('{tbl}');")
            # cid, name, type, notnull, dflt_value, pk
            cols = [
                {
                    "name": col[1],
                    "type": col[2] or "ANY",
                    "notnull": bool(col[3]),
                    "pk": bool(col[5]),
                }
                for col in cursor.fetchall()
            ]

            cursor.execute(f"PRAGMA foreign_key_list('{tbl}');")
            # id, seq, table, from, to, on_update, on_delete, match
            fks = [
                {
                    "from_column": fk[3],
                    "to_table": fk[2],
                    "to_column": fk[4],
                }
                for fk in cursor.fetchall()
            ]

            tables.append({
                "name": tbl,
                "columns": cols,
                "foreign_keys": fks,
            })

        return {
            "tables": tables,
            "business_definitions": BUSINESS_DEFINITIONS,
        }
    finally:
        conn.close()
