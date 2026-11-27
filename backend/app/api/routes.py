"""FastAPI API router – wires all QueryBridge endpoints."""

from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import Any, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from ..config import settings
from ..database import get_schema_metadata, init_database
from ..services.demo_service import DemoService
from ..services.evaluation_service import EvaluationService
from ..services.llm_service import get_llm_service
from ..services.prompt_builder import PromptBuilder
from ..services.query_executor import QueryExecutor
from ..services.sql_validator import SQLValidator

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api")

# ---------------------------------------------------------------------------
# Shared service singletons (created once at import time)
# ---------------------------------------------------------------------------
_prompt_builder = PromptBuilder(examples_path=settings.few_shot_path)
_sql_validator = SQLValidator()
_query_executor = QueryExecutor()
_demo_service = DemoService()
_queries_executed: int = 0


# ---------------------------------------------------------------------------
# Request / Response models
# ---------------------------------------------------------------------------
class GenerateRequest(BaseModel):
    question: str
    strategy: str = "enhanced"


class ExecuteRequest(BaseModel):
    sql: str


class EvaluateRequest(BaseModel):
    strategy: str = "enhanced"


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def _db_path() -> Path:
    """Return (and ensure existence of) the database path."""
    return init_database(settings.database_path)


def _schema_context() -> str:
    """Return CREATE TABLE DDL for use as LLM context."""
    import sqlite3

    db = _db_path()
    conn = sqlite3.connect(f"{db.resolve().as_uri()}?mode=ro", uri=True)
    try:
        rows = conn.execute(
            "SELECT sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name;"
        ).fetchall()
        return "\n".join(row[0] for row in rows if row[0])
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# 1. Health
# ---------------------------------------------------------------------------
@router.get("/health")
async def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "database": str(settings.database_path.name),
        "demo_mode": settings.is_demo_mode,
    }


# ---------------------------------------------------------------------------
# 2. Schema
# ---------------------------------------------------------------------------
@router.get("/schema")
async def schema() -> dict[str, Any]:
    db = _db_path()
    return get_schema_metadata(db)


# ---------------------------------------------------------------------------
# 3. Example questions
# ---------------------------------------------------------------------------
@router.get("/examples")
async def examples() -> list[str]:
    benchmark = settings.benchmark_path
    if benchmark.is_file():
        try:
            with benchmark.open("r", encoding="utf-8") as fh:
                data = json.load(fh)
            if isinstance(data, list):
                return [str(item.get("question", "")) for item in data[:10] if isinstance(item, dict)]
        except Exception:
            pass
    return [
        "What is the total revenue from completed orders?",
        "List the top 5 products by sales volume.",
        "What is the total revenue by customer region?",
        "How many orders were placed each month in 2025?",
        "Find customers who have never placed an order.",
    ]


# ---------------------------------------------------------------------------
# 4. Generate SQL (LLM or demo fallback)
# ---------------------------------------------------------------------------
@router.post("/generate")
async def generate_sql(req: GenerateRequest) -> dict[str, Any]:
    question = req.question.strip()
    if not question:
        raise HTTPException(status_code=422, detail="Question cannot be empty.")

    db = _db_path()
    schema_ctx = _schema_context()

    # Try LLM first, fall back to demo mode
    if not settings.is_demo_mode:
        try:
            llm = get_llm_service()
            messages = _prompt_builder.build_prompt(
                question=question,
                strategy=req.strategy,
                schema_context=schema_ctx,
            )
            result = await llm.generate_sql(messages)
            if not result.get("error"):
                result["demo_mode"] = False
                result["strategy"] = req.strategy
                return result
            # If LLM returned an error, log and fall through to demo
            logger.warning("LLM returned error, trying demo fallback: %s", result.get("error"))
        except Exception as exc:
            logger.warning("LLM call failed, trying demo fallback: %s", exc)

    # Demo mode fallback
    demo_response = _demo_service.generate_demo_response(question)
    if demo_response is not None:
        demo_response["demo_mode"] = True
        demo_response["strategy"] = req.strategy
        return demo_response

    # Nothing matched – return an informative response
    return {
        "sql": "",
        "explanation": (
            "No matching demo response found for this question. "
            "Configure an OpenAI API key in the backend .env file for live AI-powered SQL generation."
        ),
        "tables_used": [],
        "assumptions": [],
        "needs_clarification": True,
        "clarification_question": "Could you rephrase using terms like 'revenue', 'orders', 'products', or 'customers'?",
        "demo_mode": True,
        "strategy": req.strategy,
    }


# ---------------------------------------------------------------------------
# 5. Execute SQL
# ---------------------------------------------------------------------------
@router.post("/execute")
async def execute_sql(req: ExecuteRequest) -> dict[str, Any]:
    global _queries_executed
    sql = req.sql.strip()
    if not sql:
        raise HTTPException(status_code=422, detail="SQL query cannot be empty.")

    # Validate first
    validation = _sql_validator.validate(sql)
    if not validation.is_valid:
        return {
            "columns": [],
            "rows": [],
            "row_count": 0,
            "execution_time_ms": 0.0,
            "truncated": False,
            "error": "; ".join(validation.errors),
        }

    db = _db_path()
    result = _query_executor.execute(
        sql=sql,
        db_path=db,
        max_rows=settings.max_result_rows,
        timeout_seconds=settings.query_timeout_seconds,
    )
    _queries_executed += 1

    return result.model_dump()


# ---------------------------------------------------------------------------
# 6. Evaluation
# ---------------------------------------------------------------------------
@router.post("/evaluate")
async def run_evaluation(req: EvaluateRequest) -> dict[str, Any]:
    db = _db_path()
    llm = None if settings.is_demo_mode else get_llm_service()
    service = EvaluationService(
        llm_service=llm,
        prompt_builder=_prompt_builder,
        sql_validator=_sql_validator,
        query_executor=_query_executor,
        demo_service=_demo_service,
    )

    results = await service.run_evaluation(
        strategy=req.strategy,
        db_path=db,
        benchmark_path=settings.benchmark_path,
        results_path=settings.results_path,
        use_demo=settings.is_demo_mode,
    )
    return results.model_dump()


@router.get("/evaluate/results")
async def get_evaluation_results() -> dict[str, Any]:
    service = EvaluationService()
    results = service.load_results(settings.results_path)
    if results is None:
        raise HTTPException(status_code=404, detail="No saved evaluation results found.")
    return results.model_dump()


# ---------------------------------------------------------------------------
# 7. Prompt preview
# ---------------------------------------------------------------------------
@router.get("/prompts/preview")
async def prompt_preview(strategy: str = "enhanced", question: str = "") -> list[dict[str, str]]:
    q = question.strip() or "What is the total revenue from completed orders?"
    db = _db_path()
    schema_ctx = _schema_context()

    sections = _prompt_builder.get_prompt_sections(
        strategy=strategy,
        question=q,
        schema_context=schema_ctx,
    )

    # Map internal keys → human-readable titles
    title_map = {
        "system_message": "System Instructions",
        "database_schema": "Database Schema Context",
        "business_definitions": "Business Definitions",
        "few_shot_examples": "Few-shot Examples",
        "sql_generation_rules": "SQL Generation Rules",
        "safety_rules": "SQL Generation Rules",
        "user_question": "User Question",
        "required_output_format": "Expected Output Format",
    }

    return [
        {
            "title": title_map.get(key, key.replace("_", " ").title()),
            "content": value,
        }
        for key, value in sections.items()
    ]


# ---------------------------------------------------------------------------
# 8. Dashboard stats
# ---------------------------------------------------------------------------
@router.get("/dashboard/stats")
async def dashboard_stats() -> dict[str, Any]:
    db = _db_path()
    metadata = get_schema_metadata(db)

    benchmark_count = 0
    if settings.benchmark_path.is_file():
        try:
            with settings.benchmark_path.open("r", encoding="utf-8") as fh:
                data = json.load(fh)
            if isinstance(data, list):
                benchmark_count = len(data)
        except Exception:
            pass

    latest_accuracy: Optional[float] = None
    if settings.results_path.is_file():
        try:
            service = EvaluationService()
            prev = service.load_results(settings.results_path)
            if prev is not None:
                latest_accuracy = prev.accuracy
        except Exception:
            pass

    return {
        "total_tables": len(metadata.get("tables", [])),
        "total_benchmark_questions": benchmark_count,
        "queries_executed": _queries_executed,
        "latest_accuracy": latest_accuracy,
        "recent_queries": [],
    }
