"""Benchmark evaluation service for Text-to-SQL strategies."""

from __future__ import annotations

import json
import logging
import math
import sqlite3
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from pydantic import BaseModel, Field

from .demo_service import DemoService
from .llm_service import LLMService, get_llm_service
from .prompt_builder import PromptBuilder
from .query_executor import QueryExecutor
from .sql_validator import DEFAULT_SCHEMA_TABLES, SQLValidator

logger = logging.getLogger(__name__)


class EvaluationItemResult(BaseModel):
    """Per-question outcome within a benchmark evaluation run."""

    id: str
    question: str
    difficulty: str
    category: str
    ordered: bool = False
    reference_sql: str
    generated_sql: Optional[str] = ""
    valid_sql: bool = False
    validation_errors: list[str] = Field(default_factory=list)
    execution_success: bool = False
    result_match: bool = False
    latency_ms: float = 0.0
    error: Optional[str] = None


class EvaluationResults(BaseModel):
    """Aggregate evaluation metrics and per-question details."""

    strategy: str
    total: int = 0
    executed_count: int = 0
    correct_count: int = 0
    accuracy: float = 0.0
    invalid_sql_count: int = 0
    failed_count: int = 0
    avg_latency_ms: float = 0.0
    accuracy_by_difficulty: dict[str, float] = Field(default_factory=dict)
    accuracy_by_category: dict[str, float] = Field(default_factory=dict)
    breakdown_by_difficulty: dict[str, dict[str, Any]] = Field(default_factory=dict)
    breakdown_by_category: dict[str, dict[str, Any]] = Field(default_factory=dict)
    timestamp: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    details: list[EvaluationItemResult] = Field(default_factory=list)


class EvaluationService:
    """Runs benchmark evaluations comparing generated SQL against reference queries."""

    def __init__(
        self,
        llm_service: Optional[LLMService] = None,
        prompt_builder: Optional[PromptBuilder] = None,
        sql_validator: Optional[SQLValidator] = None,
        query_executor: Optional[QueryExecutor] = None,
        demo_service: Optional[DemoService] = None,
    ) -> None:
        self.llm_service = llm_service
        self.prompt_builder = prompt_builder or PromptBuilder()
        self.sql_validator = sql_validator or SQLValidator()
        self.query_executor = query_executor or QueryExecutor()
        self.demo_service = demo_service or DemoService()

    def load_benchmark(self, benchmark_path: str | Path) -> list[dict[str, Any]]:
        """Load benchmark questions and reference SQL from a JSON file."""
        path = Path(benchmark_path)
        if not path.is_file():
            raise FileNotFoundError(f"Benchmark file not found: {path}")
        with path.open("r", encoding="utf-8") as fh:
            data = json.load(fh)
        if not isinstance(data, list):
            raise ValueError(f"Benchmark file {path} must contain a JSON list.")
        return data

    @staticmethod
    def _inspect_schema(db_path: str | Path) -> tuple[list[str], str]:
        """Inspect SQLite table names and CREATE TABLE schema context from db_path."""
        db_file = Path(db_path)
        if not db_file.is_file():
            return list(DEFAULT_SCHEMA_TABLES), ""
        conn: Optional[sqlite3.Connection] = None
        try:
            ro_uri = f"{db_file.resolve().as_uri()}?mode=ro"
            conn = sqlite3.connect(ro_uri, uri=True)
            rows = conn.execute(
                "SELECT name, sql FROM sqlite_master "
                "WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name;"
            ).fetchall()
            tables = [row[0] for row in rows if row[0]]
            ddl = "\n".join(row[1] for row in rows if row[1])
            return (tables or list(DEFAULT_SCHEMA_TABLES)), ddl
        except Exception as exc:
            logger.warning("Failed to inspect schema from %s: %s", db_path, exc)
            return list(DEFAULT_SCHEMA_TABLES), ""
        finally:
            if conn is not None:
                try:
                    conn.close()
                except Exception:
                    pass

    @staticmethod
    def _normalize_value(value: Any) -> Any:
        if value is None:
            return None
        if isinstance(value, bool):
            return value
        if isinstance(value, (int, float)):
            return float(value)
        if isinstance(value, str):
            return value
        return str(value)

    @staticmethod
    def _values_equal(a: Any, b: Any, tol: float = 1e-6) -> bool:
        if a is None and b is None:
            return True
        if a is None or b is None:
            return False
        if isinstance(a, bool) or isinstance(b, bool):
            return a is b
        if isinstance(a, (int, float)) and isinstance(b, (int, float)):
            fa, fb = float(a), float(b)
            if math.isnan(fa) and math.isnan(fb):
                return True
            return abs(fa - fb) < tol
        return a == b

    @classmethod
    def _rows_equal(cls, row_a: tuple[Any, ...], row_b: tuple[Any, ...]) -> bool:
        if len(row_a) != len(row_b):
            return False
        return all(cls._values_equal(a, b) for a, b in zip(row_a, row_b))

    @staticmethod
    def _sort_key(row: tuple[Any, ...]) -> tuple[tuple[int, Any], ...]:
        key_parts: list[tuple[int, Any]] = []
        for val in row:
            if val is None:
                key_parts.append((0, 0))
            elif isinstance(val, bool):
                key_parts.append((1, int(val)))
            elif isinstance(val, (int, float)):
                fval = float(val)
                if math.isnan(fval):
                    key_parts.append((2, float("inf")))
                else:
                    key_parts.append((2, fval))
            else:
                key_parts.append((3, str(val)))
        return tuple(key_parts)

    @classmethod
    def compare_results(
        cls,
        gen_columns: list[str],
        gen_rows: list[list[Any]],
        ref_columns: list[str],
        ref_rows: list[list[Any]],
        ordered: bool = False,
    ) -> bool:
        """Compare generated and reference SQL result sets."""
        norm_gen_cols = [str(c).strip().lower() for c in gen_columns]
        norm_ref_cols = [str(c).strip().lower() for c in ref_columns]

        if len(norm_gen_cols) != len(norm_ref_cols):
            return False
        if len(gen_rows) != len(ref_rows):
            return False

        # Align columns by lowercase name when the same unique column names appear in a different order.
        col_indices: Optional[list[int]] = None
        if (
            norm_gen_cols != norm_ref_cols
            and len(set(norm_gen_cols)) == len(norm_gen_cols)
            and sorted(norm_gen_cols) == sorted(norm_ref_cols)
        ):
            index_map = {col: idx for idx, col in enumerate(norm_gen_cols)}
            col_indices = [index_map[col] for col in norm_ref_cols]

        gen_tuples: list[tuple[Any, ...]] = []
        for row in gen_rows:
            reordered = [row[idx] for idx in col_indices] if col_indices is not None else row
            gen_tuples.append(tuple(cls._normalize_value(v) for v in reordered))

        ref_tuples: list[tuple[Any, ...]] = [
            tuple(cls._normalize_value(v) for v in row) for row in ref_rows
        ]

        if ordered:
            return all(cls._rows_equal(g, r) for g, r in zip(gen_tuples, ref_tuples))

        sorted_gen = sorted(gen_tuples, key=cls._sort_key)
        sorted_ref = sorted(ref_tuples, key=cls._sort_key)
        return all(cls._rows_equal(g, r) for g, r in zip(sorted_gen, sorted_ref))

    @staticmethod
    def _compute_group_accuracy(
        items: list[EvaluationItemResult],
        attr: str,
    ) -> tuple[dict[str, float], dict[str, dict[str, Any]]]:
        counts: dict[str, dict[str, int]] = {}
        for item in items:
            key = str(getattr(item, attr))
            if key not in counts:
                counts[key] = {"total": 0, "correct": 0}
            counts[key]["total"] += 1
            if item.result_match:
                counts[key]["correct"] += 1

        accuracy_map: dict[str, float] = {}
        breakdown_map: dict[str, dict[str, Any]] = {}
        for key, stats in counts.items():
            acc = round(stats["correct"] / stats["total"], 4) if stats["total"] > 0 else 0.0
            accuracy_map[key] = acc
            breakdown_map[key] = {
                "total": stats["total"],
                "correct": stats["correct"],
                "accuracy": acc,
            }
        return accuracy_map, breakdown_map

    def save_results(self, results: EvaluationResults, results_path: str | Path) -> Path:
        """Persist evaluation results to a JSON file."""
        path = Path(results_path)
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("w", encoding="utf-8") as fh:
            json.dump(results.model_dump(), fh, indent=2)
        return path

    def load_results(self, results_path: str | Path) -> Optional[EvaluationResults]:
        """Load previously saved evaluation results from JSON."""
        path = Path(results_path)
        if not path.is_file():
            return None
        with path.open("r", encoding="utf-8") as fh:
            data = json.load(fh)
        return EvaluationResults.model_validate(data)

    async def run_evaluation(
        self,
        strategy: str,
        db_path: str | Path,
        benchmark_path: str | Path,
        results_path: Optional[str | Path] = None,
        use_demo: bool = False,
    ) -> EvaluationResults:
        """Run end-to-end evaluation over a benchmark dataset."""
        benchmark_items = self.load_benchmark(benchmark_path)
        schema_tables, ddl_context = self._inspect_schema(db_path)
        schema_context = ddl_context or None

        llm = self.llm_service if self.llm_service is not None else (None if use_demo else get_llm_service())

        details: list[EvaluationItemResult] = []
        executed_count = 0
        correct_count = 0
        invalid_sql_count = 0
        failed_count = 0
        total_latency_ms = 0.0

        for idx, item in enumerate(benchmark_items, start=1):
            item_id = str(item.get("id", f"ITEM_{idx}"))
            question = str(item.get("question", ""))
            difficulty = str(item.get("difficulty", "unknown"))
            category = str(item.get("category", "unknown"))
            reference_sql = str(item.get("reference_sql", ""))
            ordered = bool(item.get("ordered", False))

            item_start = time.perf_counter()
            generated_sql = ""
            valid_sql = False
            validation_errors: list[str] = []
            executed = False
            correct = False
            item_error: Optional[str] = None

            try:
                # 1. Build prompt and generate SQL (via LLM or demo).
                if use_demo:
                    gen_response = self.demo_service.generate_demo_response(question)
                    if gen_response is None:
                        item_error = "No matching demo response found for benchmark question."
                        gen_response = {}
                else:
                    messages = self.prompt_builder.build_prompt(
                        question=question,
                        strategy=strategy,
                        schema_context=schema_context,
                    )
                    assert llm is not None
                    gen_response = await llm.generate_sql(messages)
                    if gen_response.get("error"):
                        item_error = str(gen_response["error"])

                generated_sql = str(gen_response.get("sql") or "").strip()

                # 2. Validate generated SQL.
                if generated_sql:
                    validation = self.sql_validator.validate(generated_sql, schema_tables)
                    valid_sql = validation.is_valid
                    validation_errors = validation.errors
                    if not valid_sql:
                        invalid_sql_count += 1
                        item_error = item_error or "; ".join(validation_errors)
                else:
                    invalid_sql_count += 1
                    validation_errors = ["No SQL was generated."]
                    item_error = item_error or "No SQL was generated."

                # 3. Execute generated SQL.
                if valid_sql:
                    gen_exec = self.query_executor.execute(generated_sql, db_path)
                    if gen_exec.error is None:
                        executed = True
                        executed_count += 1

                        # 4. Execute reference SQL.
                        ref_exec = self.query_executor.execute(reference_sql, db_path)
                        if ref_exec.error is not None:
                            item_error = f"Reference SQL error: {ref_exec.error}"
                            failed_count += 1
                        else:
                            # 5. Compare results.
                            correct = self.compare_results(
                                gen_exec.columns,
                                gen_exec.rows,
                                ref_exec.columns,
                                ref_exec.rows,
                                ordered=ordered,
                            )
                            if correct:
                                correct_count += 1
                    else:
                        failed_count += 1
                        item_error = gen_exec.error
                else:
                    failed_count += 1

            except Exception as exc:
                logger.exception("Evaluation failed for %s", item_id)
                failed_count += 1
                item_error = f"Evaluation error: {exc}"

            # 6. Record timing and outcome.
            latency_ms = round((time.perf_counter() - item_start) * 1000.0, 3)
            total_latency_ms += latency_ms

            details.append(
                EvaluationItemResult(
                    id=item_id,
                    question=question,
                    difficulty=difficulty,
                    category=category,
                    ordered=ordered,
                    reference_sql=reference_sql,
                    generated_sql=generated_sql,
                    valid_sql=valid_sql,
                    validation_errors=validation_errors,
                    execution_success=executed,
                    result_match=correct,
                    latency_ms=latency_ms,
                    error=item_error,
                )
            )

        total = len(benchmark_items)
        accuracy = round(correct_count / total, 4) if total > 0 else 0.0
        avg_latency_ms = round(total_latency_ms / total, 3) if total > 0 else 0.0

        accuracy_by_difficulty, breakdown_by_difficulty = self._compute_group_accuracy(
            details, "difficulty"
        )
        accuracy_by_category, breakdown_by_category = self._compute_group_accuracy(
            details, "category"
        )

        results = EvaluationResults(
            strategy=strategy,
            total=total,
            executed_count=executed_count,
            correct_count=correct_count,
            accuracy=accuracy,
            invalid_sql_count=invalid_sql_count,
            failed_count=failed_count,
            avg_latency_ms=avg_latency_ms,
            accuracy_by_difficulty=accuracy_by_difficulty,
            accuracy_by_category=accuracy_by_category,
            breakdown_by_difficulty=breakdown_by_difficulty,
            breakdown_by_category=breakdown_by_category,
            details=details,
        )

        if results_path is not None:
            self.save_results(results, results_path)

        return results
