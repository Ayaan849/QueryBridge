"""Prompt construction service supporting baseline and enhanced SQL strategies."""

from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import Any, Optional

logger = logging.getLogger(__name__)

SAFETY_RULE = (
    "NEVER generate INSERT, UPDATE, DELETE, DROP, ALTER, CREATE, TRUNCATE, ATTACH, "
    "or PRAGMA statements. Only generate SELECT queries."
)

DEFAULT_SCHEMA_CONTEXT = """Tables:
- customers(customer_id INTEGER PK, customer_name TEXT, email TEXT, region TEXT, signup_date DATE)
- products(product_id INTEGER PK, product_name TEXT, category TEXT, unit_price REAL)
- orders(order_id INTEGER PK, customer_id INTEGER FK->customers.customer_id, order_date DATE, status TEXT)
- order_items(order_item_id INTEGER PK, order_id INTEGER FK->orders.order_id, product_id INTEGER FK->products.product_id, quantity INTEGER, unit_price REAL)"""

DEFAULT_BUSINESS_DEFINITIONS = """- Revenue = SUM(oi.quantity * oi.unit_price) WHERE o.status = 'completed'
- Always use order_items.unit_price (historical transaction price) rather than products.unit_price when calculating order revenue or total spending.
- Completed orders are identified by orders.status = 'completed'.
- Average Order Value (AOV) is the average of per-order totals across completed orders: compute each order's total in a subquery or CTE grouped by o.order_id first, then apply AVG(order_total).
- Dates are stored as ISO-8601 strings (YYYY-MM-DD). For monthly aggregation use strftime('%Y-%m', date_column), and for year filtering use half-open ranges such as order_date >= '2025-01-01' AND order_date < '2026-01-01'."""

BASELINE_SYSTEM_MESSAGE = (
    "You are an SQL assistant for SQLite databases. Generate SQL queries based on the "
    "provided database schema. Always respond with valid JSON."
)

ENHANCED_SYSTEM_MESSAGE = (
    "You are an expert SQLite data analyst and SQL engineer for QueryBridge. "
    "Your job is to translate natural-language analytics questions into accurate, efficient, "
    "read-only SQLite SELECT queries strictly grounded in the provided schema and business definitions.\n\n"
    "Critical Safety & Grounding Rules:\n"
    f"- {SAFETY_RULE}\n"
    "- Generate exactly one SQL statement (a SELECT query or WITH CTE ending in SELECT).\n"
    "- Only use table and column names explicitly defined in the provided schema.\n"
    "- If the user's question is ambiguous, unanswerable from the schema, or asks for unsupported mutations, "
    "set needs_clarification to true, provide a clear clarification_question, and leave sql empty.\n"
    "- Always respond with a single valid JSON object matching the required output schema."
)

OUTPUT_FORMAT_SPEC = """Return a single valid JSON object with exactly these keys:
{
  "sql": "<valid SQLite SELECT statement, or empty string if clarification is needed>",
  "explanation": "<concise explanation of what the query does and how joins/filters work>",
  "tables_used": ["<list of table names referenced>"],
  "assumptions": ["<list of explicit assumptions made, e.g. completed order status>"],
  "needs_clarification": false,
  "clarification_question": null
}"""

ENHANCED_SQL_RULES = f"""1. {SAFETY_RULE}
2. Output exactly one SQLite-compatible SELECT statement (WITH ... SELECT CTEs are allowed; never emit multiple statements).
3. Use explicit JOIN ... ON ... clauses with clear aliases (c for customers, p for products, o for orders, oi for order_items).
4. Always qualify shared column names (customer_id, order_id, product_id, unit_price) with table aliases.
5. For "never" / "without" / "no orders" questions, use LEFT JOIN ... WHERE right_table.pk IS NULL.
6. When grouping by entity name (e.g., product_name, customer_name), include the primary key in GROUP BY (e.g., GROUP BY p.product_id, p.product_name) to avoid merging distinct entities with identical names.
7. Apply business definitions consistently: revenue and spending queries MUST filter WHERE o.status = 'completed' unless the question specifically asks about all statuses.
8. Include ORDER BY for ranking/trend/listing queries and LIMIT when "top N" or "highest" is requested.
9. Use SQLite functions (strftime, DATE, etc.) rather than MySQL/PostgreSQL-only syntax (no DATE_TRUNC, ILIKE, or TOP)."""


class PromptBuilder:
    """Constructs baseline and enhanced prompts for Text-to-SQL generation."""

    VALID_STRATEGIES = ("baseline", "enhanced")

    def __init__(self, examples_path: Optional[str | Path] = None) -> None:
        self.examples_path = Path(examples_path) if examples_path else (
            Path(__file__).resolve().parent.parent / "prompts" / "few_shot_examples.json"
        )

    def load_few_shot_examples(self, examples_path: Optional[str | Path] = None) -> list[dict[str, Any]]:
        """Load few-shot examples from JSON file."""
        target_path = Path(examples_path) if examples_path else self.examples_path
        if not target_path.exists():
            logger.warning("Few-shot examples file not found at %s", target_path)
            return []

        try:
            with target_path.open("r", encoding="utf-8") as fh:
                data = json.load(fh)
            if isinstance(data, list):
                return [item for item in data if isinstance(item, dict)]
            logger.warning("Few-shot examples JSON at %s is not a list", target_path)
            return []
        except (OSError, json.JSONDecodeError) as exc:
            logger.warning("Failed to load few-shot examples from %s: %s", target_path, exc)
            return []

    @staticmethod
    def _format_few_shot_examples(examples: list[dict[str, Any]]) -> str:
        if not examples:
            return "(No few-shot examples provided.)"
        blocks: list[str] = []
        for idx, example in enumerate(examples, start=1):
            question = str(example.get("question", "")).strip()
            sql = str(example.get("sql", "")).strip()
            explanation = str(example.get("explanation", "")).strip()
            lines = [f"Example {idx}:", f"Question: {question}", f"SQL: {sql}"]
            if explanation:
                lines.append(f"Explanation: {explanation}")
            blocks.append("\n".join(lines))
        return "\n\n".join(blocks)

    @staticmethod
    def _normalize_strategy(strategy: str) -> str:
        normalized = (strategy or "enhanced").strip().lower()
        if normalized not in PromptBuilder.VALID_STRATEGIES:
            raise ValueError(
                f"Unsupported prompt strategy '{strategy}'. Expected one of {PromptBuilder.VALID_STRATEGIES}."
            )
        return normalized

    def get_prompt_sections(
        self,
        strategy: str,
        question: str,
        schema_context: Optional[str] = None,
        business_definitions: Optional[str] = None,
        few_shot_examples: Optional[list[dict[str, Any]]] = None,
    ) -> dict[str, str]:
        """Return a dict of labeled prompt sections for UI inspection."""
        norm_strategy = self._normalize_strategy(strategy)
        schema_text = (schema_context or DEFAULT_SCHEMA_CONTEXT).strip()
        question_text = (question or "").strip()

        if norm_strategy == "baseline":
            return {
                "system_message": BASELINE_SYSTEM_MESSAGE,
                "database_schema": schema_text,
                "safety_rules": SAFETY_RULE,
                "user_question": question_text,
                "required_output_format": OUTPUT_FORMAT_SPEC,
            }

        definitions_text = (business_definitions or DEFAULT_BUSINESS_DEFINITIONS).strip()
        examples_list = (
            few_shot_examples if few_shot_examples is not None else self.load_few_shot_examples()
        )
        examples_text = self._format_few_shot_examples(examples_list)

        return {
            "system_message": ENHANCED_SYSTEM_MESSAGE,
            "database_schema": schema_text,
            "business_definitions": definitions_text,
            "few_shot_examples": examples_text,
            "sql_generation_rules": ENHANCED_SQL_RULES,
            "user_question": question_text,
            "required_output_format": OUTPUT_FORMAT_SPEC,
        }

    def build_prompt(
        self,
        question: str,
        strategy: str = "enhanced",
        schema_context: Optional[str] = None,
        business_definitions: Optional[str] = None,
        few_shot_examples: Optional[list[dict[str, Any]]] = None,
    ) -> list[dict[str, str]]:
        """Build chat messages list for the selected prompting strategy."""
        norm_strategy = self._normalize_strategy(strategy)
        sections = self.get_prompt_sections(
            strategy=norm_strategy,
            question=question,
            schema_context=schema_context,
            business_definitions=business_definitions,
            few_shot_examples=few_shot_examples,
        )

        if norm_strategy == "baseline":
            user_content = (
                f"Database Schema:\n{sections['database_schema']}\n\n"
                f"Rules:\n{sections['safety_rules']}\n\n"
                f"Question:\n{sections['user_question']}\n\n"
                f"Output Format:\n{sections['required_output_format']}"
            )
            return [
                {"role": "system", "content": sections["system_message"]},
                {"role": "user", "content": user_content},
            ]

        user_content = (
            "=== DATABASE SCHEMA ===\n"
            f"{sections['database_schema']}\n\n"
            "=== BUSINESS DEFINITIONS ===\n"
            f"{sections['business_definitions']}\n\n"
            "=== FEW-SHOT EXAMPLES ===\n"
            f"{sections['few_shot_examples']}\n\n"
            "=== SQL GENERATION RULES ===\n"
            f"{sections['sql_generation_rules']}\n\n"
            "=== USER QUESTION ===\n"
            f"{sections['user_question']}\n\n"
            "=== REQUIRED OUTPUT FORMAT ===\n"
            f"{sections['required_output_format']}"
        )
        return [
            {"role": "system", "content": sections["system_message"]},
            {"role": "user", "content": user_content},
        ]
