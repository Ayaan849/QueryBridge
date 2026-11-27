"""SQL validation service using sqlglot to enforce read-only, schema-safe queries."""

from __future__ import annotations

import re
from typing import Iterable, Optional

from pydantic import BaseModel, Field

try:
    import sqlglot
    from sqlglot import exp
    from sqlglot.errors import SqlglotError
except ImportError:  # pragma: no cover
    sqlglot = None  # type: ignore[assignment]
    exp = None  # type: ignore[assignment]
    SqlglotError = Exception  # type: ignore[assignment,misc]

DEFAULT_SCHEMA_TABLES = ("customers", "products", "orders", "order_items")

FORBIDDEN_STATEMENT_KEYWORDS = frozenset(
    {
        "INSERT",
        "UPDATE",
        "DELETE",
        "DROP",
        "ALTER",
        "CREATE",
        "TRUNCATE",
        "PRAGMA",
        "ATTACH",
    }
)


class ValidationResult(BaseModel):
    """Structured result from SQL validation."""

    is_valid: bool
    errors: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    statement_type: str = "UNKNOWN"


class SQLValidator:
    """Validates generated SQL queries against safety and schema rules."""

    @staticmethod
    def _strip_sql_comments(sql: str) -> str:
        without_block = re.sub(r"/\*[\s\S]*?\*/", " ", sql)
        without_line = re.sub(r"--[^\n]*", " ", without_block)
        return without_line.strip()

    @staticmethod
    def _extract_leading_keyword(sql: str) -> str:
        cleaned = SQLValidator._strip_sql_comments(sql)
        match = re.match(r"([A-Za-z_]+)", cleaned)
        return match.group(1).upper() if match else "UNKNOWN"

    @staticmethod
    def _detect_statement_type(stmt: Any, raw_sql: str) -> str:
        if exp is None:
            return SQLValidator._extract_leading_keyword(raw_sql)

        if isinstance(stmt, exp.Select):
            return "SELECT"
        if isinstance(stmt, exp.Union):
            return "SELECT"
        if isinstance(stmt, exp.Insert):
            return "INSERT"
        if isinstance(stmt, exp.Update):
            return "UPDATE"
        if isinstance(stmt, exp.Delete):
            return "DELETE"
        if isinstance(stmt, exp.Drop):
            return "DROP"
        if isinstance(stmt, exp.Alter):
            return "ALTER"
        if isinstance(stmt, exp.Create):
            return "CREATE"

        # Handle Command / Pragma / Truncate / Attach expressions across sqlglot versions.
        for attr_name in ("Pragma", "Attach", "TruncateTable"):
            cls_type = getattr(exp, attr_name, None)
            if cls_type is not None and isinstance(stmt, cls_type):
                return attr_name.replace("Table", "").upper()

        if isinstance(stmt, exp.Command):
            cmd_name = str(stmt.this or "").strip().upper()
            if cmd_name:
                return cmd_name

        key = getattr(stmt, "key", None)
        if isinstance(key, str) and key.strip():
            return key.strip().upper()

        return SQLValidator._extract_leading_keyword(raw_sql)

    @staticmethod
    def _is_select_or_cte_select(stmt: Any) -> bool:
        """Return True if statement is a SELECT (including CTEs) or set operation of SELECTs."""
        if isinstance(stmt, exp.Select):
            return True
        if isinstance(stmt, (exp.Union, exp.Intersect, exp.Except)):
            left = stmt.args.get("this")
            right = stmt.args.get("expression")
            return (
                left is not None
                and right is not None
                and SQLValidator._is_select_or_cte_select(left)
                and SQLValidator._is_select_or_cte_select(right)
            )
        if isinstance(stmt, exp.Subquery):
            return stmt.this is not None and SQLValidator._is_select_or_cte_select(stmt.this)
        return False

    @staticmethod
    def _forbidden_nodes_in_ast(stmt: Any) -> list[str]:
        forbidden_types: list[tuple[type, str]] = []
        for cls_name, label in (
            ("Insert", "INSERT"),
            ("Update", "UPDATE"),
            ("Delete", "DELETE"),
            ("Drop", "DROP"),
            ("Alter", "ALTER"),
            ("Create", "CREATE"),
            ("TruncateTable", "TRUNCATE"),
            ("Pragma", "PRAGMA"),
            ("Attach", "ATTACH"),
        ):
            cls_type = getattr(exp, cls_name, None)
            if cls_type is not None:
                forbidden_types.append((cls_type, label))

        found: list[str] = []
        for node in stmt.walk():
            for cls_type, label in forbidden_types:
                if isinstance(node, cls_type) and label not in found:
                    found.append(label)
            if isinstance(node, exp.Command):
                cmd = str(node.this or "").strip().upper()
                if cmd in FORBIDDEN_STATEMENT_KEYWORDS and cmd not in found:
                    found.append(cmd)
        return found

    def validate(
        self,
        sql: Optional[str],
        schema_tables: Optional[Iterable[str]] = None,
    ) -> ValidationResult:
        """Validate SQL syntax, read-only safety, statement count, and referenced tables."""
        errors: list[str] = []
        warnings: list[str] = []

        # 1. Non-empty check.
        if not sql or not self._strip_sql_comments(sql):
            return ValidationResult(
                is_valid=False,
                errors=["SQL query cannot be empty."],
                warnings=[],
                statement_type="UNKNOWN",
            )

        if sqlglot is None or exp is None:
            return ValidationResult(
                is_valid=False,
                errors=["sqlglot dependency is not installed."],
                warnings=[],
                statement_type=self._extract_leading_keyword(sql),
            )

        # 2. Parse with sqlglot using SQLite dialect.
        try:
            parsed = sqlglot.parse(sql, dialect="sqlite")
        except SqlglotError as exc:
            return ValidationResult(
                is_valid=False,
                errors=[f"SQL syntax parse error: {exc}"],
                warnings=[],
                statement_type=self._extract_leading_keyword(sql),
            )
        except Exception as exc:
            return ValidationResult(
                is_valid=False,
                errors=[f"Failed to parse SQL: {exc}"],
                warnings=[],
                statement_type=self._extract_leading_keyword(sql),
            )

        statements = [stmt for stmt in parsed if stmt is not None]
        if not statements:
            return ValidationResult(
                is_valid=False,
                errors=["SQL query contains no executable statements."],
                warnings=[],
                statement_type="UNKNOWN",
            )

        # 3. Exactly one statement.
        if len(statements) > 1:
            stmt_types = [self._detect_statement_type(s, sql) for s in statements]
            errors.append(
                f"Expected exactly 1 SQL statement, found {len(statements)} ({', '.join(stmt_types)})."
            )
            for stype in stmt_types:
                if stype in FORBIDDEN_STATEMENT_KEYWORDS:
                    errors.append(f"Forbidden SQL statement type: {stype}.")
            return ValidationResult(
                is_valid=False,
                errors=errors,
                warnings=warnings,
                statement_type=stmt_types[0],
            )

        stmt = statements[0]
        statement_type = self._detect_statement_type(stmt, sql)

        # 4, 5, 6. Ensure statement is SELECT / CTE ending in SELECT and not forbidden DML/DDL/PRAGMA/ATTACH.
        forbidden_found = self._forbidden_nodes_in_ast(stmt)
        if statement_type in FORBIDDEN_STATEMENT_KEYWORDS and statement_type not in forbidden_found:
            forbidden_found.insert(0, statement_type)

        if forbidden_found:
            errors.append(
                f"Forbidden SQL operation(s) detected: {', '.join(forbidden_found)}. Only SELECT queries are allowed."
            )
        elif not self._is_select_or_cte_select(stmt):
            errors.append(
                f"Statement type '{statement_type}' is not allowed. Only SELECT queries (or CTEs ending in SELECT) are permitted."
            )

        # 7. Table validation against schema (excluding CTE aliases).
        allowed_tables = (
            {t.strip().lower() for t in schema_tables if str(t).strip()}
            if schema_tables is not None
            else {t.lower() for t in DEFAULT_SCHEMA_TABLES}
        )

        cte_names = {
            cte.alias_or_name.strip().lower()
            for cte in stmt.find_all(exp.CTE)
            if getattr(cte, "alias_or_name", None)
        }

        unknown_tables: list[str] = []
        for table_node in stmt.find_all(exp.Table):
            table_name = (table_node.name or "").strip()
            if not table_name:
                continue
            lower_name = table_name.lower()
            if lower_name in cte_names:
                continue
            if lower_name not in allowed_tables and table_name not in unknown_tables:
                unknown_tables.append(table_name)

        if unknown_tables:
            errors.append(
                f"Unknown table(s) referenced: {', '.join(unknown_tables)}. "
                f"Allowed tables: {', '.join(sorted(allowed_tables))}."
            )

        # Non-blocking best-practice warnings.
        if any(isinstance(star, exp.Star) for star in stmt.find_all(exp.Star)):
            # Only warn for SELECT * (not COUNT(*)).
            for select_node in stmt.find_all(exp.Select):
                if any(isinstance(proj, exp.Star) for proj in select_node.expressions):
                    warnings.append("Query uses SELECT *; explicit column selection is recommended.")
                    break

        return ValidationResult(
            is_valid=len(errors) == 0,
            errors=errors,
            warnings=warnings,
            statement_type=statement_type,
        )
