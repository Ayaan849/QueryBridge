"""Offline demo service providing pre-built SQL responses for common questions."""

from __future__ import annotations

import re
from copy import deepcopy
from typing import Any, Optional


class DemoService:
    """Matches natural-language questions against pre-built verified SQLite responses."""

    DEMO_RESPONSES: dict[str, dict[str, Any]] = {
        "total revenue": {
            "sql": (
                "SELECT SUM(oi.quantity * oi.unit_price) AS total_revenue "
                "FROM order_items oi "
                "JOIN orders o ON oi.order_id = o.order_id "
                "WHERE o.status = 'completed';"
            ),
            "explanation": (
                "Joins order_items with orders, filters for completed orders, and sums "
                "quantity multiplied by unit_price to compute total revenue."
            ),
            "tables_used": ["order_items", "orders"],
            "assumptions": [
                "Revenue includes only orders with status = 'completed'.",
                "Uses order_items.unit_price at time of purchase.",
            ],
            "needs_clarification": False,
            "clarification_question": None,
            "demo_mode": True,
        },
        "top 5 products by sales": {
            "sql": (
                "SELECT p.product_name, SUM(oi.quantity * oi.unit_price) AS total_sales "
                "FROM products p "
                "JOIN order_items oi ON p.product_id = oi.product_id "
                "JOIN orders o ON oi.order_id = o.order_id "
                "WHERE o.status = 'completed' "
                "GROUP BY p.product_id, p.product_name "
                "ORDER BY total_sales DESC "
                "LIMIT 5;"
            ),
            "explanation": (
                "Joins products, order_items, and completed orders, sums sales revenue per "
                "product, and returns the top 5 products in descending order."
            ),
            "tables_used": ["products", "order_items", "orders"],
            "assumptions": [
                "Sales refers to completed order revenue (oi.quantity * oi.unit_price).",
                "Only orders with status = 'completed' are included.",
            ],
            "needs_clarification": False,
            "clarification_question": None,
            "demo_mode": True,
        },
        "revenue by region": {
            "sql": (
                "SELECT c.region, SUM(oi.quantity * oi.unit_price) AS total_revenue "
                "FROM customers c "
                "JOIN orders o ON c.customer_id = o.customer_id "
                "JOIN order_items oi ON o.order_id = oi.order_id "
                "WHERE o.status = 'completed' "
                "GROUP BY c.region "
                "ORDER BY total_revenue DESC;"
            ),
            "explanation": (
                "Joins customers, orders, and order_items, filters to completed orders, "
                "and aggregates total revenue grouped by customer region."
            ),
            "tables_used": ["customers", "orders", "order_items"],
            "assumptions": [
                "Revenue includes only orders with status = 'completed'.",
            ],
            "needs_clarification": False,
            "clarification_question": None,
            "demo_mode": True,
        },
        "monthly orders 2025": {
            "sql": (
                "SELECT strftime('%Y-%m', order_date) AS month, COUNT(*) AS total_orders "
                "FROM orders "
                "WHERE order_date >= '2025-01-01' AND order_date < '2026-01-01' "
                "GROUP BY month "
                "ORDER BY month;"
            ),
            "explanation": (
                "Filters orders placed during 2025, buckets them by year-month using "
                "strftime, and counts total orders chronologically."
            ),
            "tables_used": ["orders"],
            "assumptions": [
                "Includes orders across all statuses in calendar year 2025.",
            ],
            "needs_clarification": False,
            "clarification_question": None,
            "demo_mode": True,
        },
        "customers never ordered": {
            "sql": (
                "SELECT c.customer_name, c.email, c.region "
                "FROM customers c "
                "LEFT JOIN orders o ON c.customer_id = o.customer_id "
                "WHERE o.order_id IS NULL;"
            ),
            "explanation": (
                "Performs a LEFT JOIN from customers to orders and filters for NULL "
                "order_id values to identify customers with zero orders."
            ),
            "tables_used": ["customers", "orders"],
            "assumptions": [
                "Any customer without a matching row in orders has never placed an order.",
            ],
            "needs_clarification": False,
            "clarification_question": None,
            "demo_mode": True,
        },
        "average order value": {
            "sql": (
                "SELECT AVG(order_total) AS average_order_value "
                "FROM ("
                "SELECT o.order_id, SUM(oi.quantity * oi.unit_price) AS order_total "
                "FROM orders o "
                "JOIN order_items oi ON o.order_id = oi.order_id "
                "WHERE o.status = 'completed' "
                "GROUP BY o.order_id"
                ");"
            ),
            "explanation": (
                "Computes the total monetary value of each completed order in a subquery "
                "and averages those order totals."
            ),
            "tables_used": ["orders", "order_items"],
            "assumptions": [
                "Average order value is computed over completed orders only.",
            ],
            "needs_clarification": False,
            "clarification_question": None,
            "demo_mode": True,
        },
        "products electronics": {
            "sql": (
                "SELECT product_name, category, unit_price "
                "FROM products "
                "WHERE category = 'Electronics' "
                "ORDER BY product_name;"
            ),
            "explanation": (
                "Filters the products table for items in the 'Electronics' category and "
                "sorts alphabetically by product name."
            ),
            "tables_used": ["products"],
            "assumptions": [
                "Category name matches 'Electronics' exactly.",
            ],
            "needs_clarification": False,
            "clarification_question": None,
            "demo_mode": True,
        },
        "highest revenue region": {
            "sql": (
                "SELECT c.region, SUM(oi.quantity * oi.unit_price) AS total_revenue "
                "FROM customers c "
                "JOIN orders o ON c.customer_id = o.customer_id "
                "JOIN order_items oi ON o.order_id = oi.order_id "
                "WHERE o.status = 'completed' "
                "GROUP BY c.region "
                "ORDER BY total_revenue DESC "
                "LIMIT 1;"
            ),
            "explanation": (
                "Aggregates completed order revenue by customer region, sorts descending, "
                "and returns the single highest-revenue region."
            ),
            "tables_used": ["customers", "orders", "order_items"],
            "assumptions": [
                "Revenue includes only orders with status = 'completed'.",
            ],
            "needs_clarification": False,
            "clarification_question": None,
            "demo_mode": True,
        },
        "orders by status": {
            "sql": (
                "SELECT status, COUNT(*) AS order_count "
                "FROM orders "
                "GROUP BY status "
                "ORDER BY order_count DESC;"
            ),
            "explanation": (
                "Groups the orders table by status and counts orders in each status, "
                "sorted from most to fewest."
            ),
            "tables_used": ["orders"],
            "assumptions": [
                "Counts all rows in the orders table grouped by status.",
            ],
            "needs_clarification": False,
            "clarification_question": None,
            "demo_mode": True,
        },
        "monthly revenue 2025": {
            "sql": (
                "SELECT strftime('%Y-%m', o.order_date) AS month, "
                "SUM(oi.quantity * oi.unit_price) AS monthly_revenue "
                "FROM orders o "
                "JOIN order_items oi ON o.order_id = oi.order_id "
                "WHERE o.status = 'completed' "
                "AND o.order_date >= '2025-01-01' "
                "AND o.order_date < '2026-01-01' "
                "GROUP BY month "
                "ORDER BY month;"
            ),
            "explanation": (
                "Filters completed orders in 2025, groups by year-month using strftime, "
                "and sums line-item revenue chronologically."
            ),
            "tables_used": ["orders", "order_items"],
            "assumptions": [
                "Monthly revenue includes only orders with status = 'completed' in 2025.",
            ],
            "needs_clarification": False,
            "clarification_question": None,
            "demo_mode": True,
        },
    }

    # Each pattern specifies required concept groups (every group must have >=1 matching token)
    # and optional boost tokens to rank more specific matches above broader ones.
    _MATCH_RULES: list[tuple[str, list[set[str]], set[str]]] = [
        (
            "highest revenue region",
            [
                {"highest", "top", "best", "most", "largest", "leading", "max"},
                {"revenue", "sales"},
                {"region", "regions"},
            ],
            {"1", "single", "which"},
        ),
        (
            "monthly revenue 2025",
            [
                {"month", "monthly"},
                {"revenue", "sales"},
                {"2025"},
            ],
            {"trend", "each", "per"},
        ),
        (
            "monthly orders 2025",
            [
                {"month", "monthly"},
                {"order", "orders"},
                {"2025"},
            ],
            {"each", "per", "count", "many", "placed"},
        ),
        (
            "top 5 products by sales",
            [
                {"top", "best", "highest", "leading"},
                {"product", "products", "item", "items"},
                {"sale", "sales", "revenue", "selling"},
            ],
            {"5", "five", "by"},
        ),
        (
            "revenue by region",
            [
                {"revenue", "sales"},
                {"region", "regions"},
            ],
            {"by", "per", "each", "total"},
        ),
        (
            "customers never ordered",
            [
                {"customer", "customers"},
                {"never", "no", "without", "zero", "not"},
                {"order", "orders", "ordered", "placed", "bought", "purchased"},
            ],
            {"any"},
        ),
        (
            "average order value",
            [
                {"average", "avg", "mean"},
                {"order", "orders"},
                {"value", "amount", "total", "size"},
            ],
            {"aov", "completed"},
        ),
        (
            "products electronics",
            [
                {"product", "products", "items"},
                {"electronics", "electronic"},
            ],
            {"category", "list", "show", "all"},
        ),
        (
            "orders by status",
            [
                {"order", "orders"},
                {"status", "statuses"},
            ],
            {"by", "each", "distribution", "count", "breakdown"},
        ),
        (
            "total revenue",
            [
                {"total", "overall", "all"},
                {"revenue", "sales"},
            ],
            {"completed"},
        ),
    ]

    _STEM_MAP: dict[str, str] = {
        "monthly": "month",
        "months": "month",
        "ordered": "order",
        "orders": "order",
        "products": "product",
        "customers": "customer",
        "regions": "region",
        "statuses": "status",
        "sales": "sale",
        "electronic": "electronics",
    }

    @classmethod
    def _tokenize(cls, text: str) -> set[str]:
        raw_tokens = re.findall(r"[a-z0-9]+", text.lower())
        tokens: set[str] = set(raw_tokens)
        for tok in raw_tokens:
            if tok in cls._STEM_MAP:
                tokens.add(cls._STEM_MAP[tok])
        return tokens

    def generate_demo_response(self, question: str) -> Optional[dict[str, Any]]:
        """Match a natural-language question by keyword similarity and return a demo response."""
        if not question or not question.strip():
            return None

        tokens = self._tokenize(question)
        best_key: Optional[str] = None
        best_score: tuple[int, int, float] = (0, 0, 0.0)

        for key, required_groups, bonus_tokens in self._MATCH_RULES:
            if all(tokens & group for group in required_groups):
                key_tokens = self._tokenize(key)
                required_hits = len(required_groups)
                bonus_hits = len(tokens & (bonus_tokens | key_tokens))
                jaccard = len(tokens & key_tokens) / max(1, len(tokens | key_tokens))
                score = (required_hits, bonus_hits, jaccard)
                if score > best_score:
                    best_score = score
                    best_key = key

        if best_key is None:
            return None

        return deepcopy(self.DEMO_RESPONSES[best_key])
