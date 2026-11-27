"""Read-only SQLite query execution service with timeout and row truncation."""

from __future__ import annotations

import sqlite3
import time
from pathlib import Path
from typing import Any, Optional

from pydantic import BaseModel, Field


class ExecutionResult(BaseModel):
    """Structured result from executing a SQL query."""

    columns: list[str] = Field(default_factory=list)
    rows: list[list[Any]] = Field(default_factory=list)
    row_count: int = 0
    execution_time_ms: float = 0.0
    truncated: bool = False
    error: Optional[str] = None


class QueryExecutor:
    """Executes read-only SQLite queries safely with row limits and opcode timeout."""

    PROGRESS_OPCODE_INTERVAL = 10_000

    def execute(
        self,
        sql: str,
        db_path: str | Path,
        max_rows: int = 1000,
        timeout_seconds: float = 30.0,
    ) -> ExecutionResult:
        """Execute a SQL query against a read-only SQLite database."""
        start_time = time.perf_counter()

        if not sql or not sql.strip():
            return ExecutionResult(
                execution_time_ms=round((time.perf_counter() - start_time) * 1000.0, 3),
                error="SQL query is empty.",
            )

        if max_rows < 0:
            return ExecutionResult(
                execution_time_ms=round((time.perf_counter() - start_time) * 1000.0, 3),
                error="max_rows must be non-negative.",
            )

        db_file = Path(db_path)
        if not db_file.is_file():
            return ExecutionResult(
                execution_time_ms=round((time.perf_counter() - start_time) * 1000.0, 3),
                error=f"Database file not found: {db_file}",
            )

        conn: Optional[sqlite3.Connection] = None
        timed_out = False

        try:
            ro_uri = f"{db_file.resolve().as_uri()}?mode=ro"
            conn = sqlite3.connect(ro_uri, uri=True, timeout=max(1.0, float(timeout_seconds)))

            if timeout_seconds and timeout_seconds > 0:
                deadline = start_time + float(timeout_seconds)

                def _progress_handler() -> int:
                    nonlocal timed_out
                    if time.perf_counter() > deadline:
                        timed_out = True
                        raise TimeoutError(f"Query exceeded {timeout_seconds}s timeout")
                    return 0

                conn.set_progress_handler(_progress_handler, self.PROGRESS_OPCODE_INTERVAL)

            cursor = conn.cursor()
            cursor.execute(sql)

            columns = [desc[0] for desc in cursor.description] if cursor.description else []
            fetched = cursor.fetchmany(max_rows + 1)
            truncated = len(fetched) > max_rows
            rows = [list(row) for row in fetched[:max_rows]]
            elapsed_ms = round((time.perf_counter() - start_time) * 1000.0, 3)

            return ExecutionResult(
                columns=columns,
                rows=rows,
                row_count=len(rows),
                execution_time_ms=elapsed_ms,
                truncated=truncated,
                error=None,
            )

        except sqlite3.OperationalError as exc:
            elapsed_ms = round((time.perf_counter() - start_time) * 1000.0, 3)
            if timed_out:
                return ExecutionResult(
                    execution_time_ms=elapsed_ms,
                    error=f"Query execution timed out after {timeout_seconds}s.",
                )
            return ExecutionResult(
                execution_time_ms=elapsed_ms,
                error=f"SQLite operational error: {exc}",
            )
        except sqlite3.Error as exc:
            elapsed_ms = round((time.perf_counter() - start_time) * 1000.0, 3)
            return ExecutionResult(
                execution_time_ms=elapsed_ms,
                error=f"SQLite error: {exc}",
            )
        except Exception as exc:
            elapsed_ms = round((time.perf_counter() - start_time) * 1000.0, 3)
            return ExecutionResult(
                execution_time_ms=elapsed_ms,
                error=f"Unexpected query execution error: {exc}",
            )
        finally:
            if conn is not None:
                try:
                    conn.set_progress_handler(None, 0)
                except Exception:
                    pass
                try:
                    conn.close()
                except Exception:
                    pass
