from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path
from typing import Optional

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application configuration settings for QueryBridge."""

    app_name: str = "QueryBridge"
    app_version: str = "1.0.0"
    debug: bool = False

    # OpenAI / LLM configuration
    openai_api_key: Optional[str] = None
    openai_model: str = "gpt-4o-mini"
    openai_base_url: Optional[str] = None
    llm_timeout: float = 30.0

    # Paths
    base_dir: Path = Path(__file__).resolve().parent
    data_dir: Path = Path(__file__).resolve().parent / "data"
    database_path: Path = Path(__file__).resolve().parent / "data" / "ecommerce.db"
    benchmark_path: Path = Path(__file__).resolve().parent / "benchmark" / "benchmark.json"
    results_path: Path = Path(__file__).resolve().parent / "benchmark" / "results.json"
    few_shot_path: Path = Path(__file__).resolve().parent / "prompts" / "few_shot_examples.json"

    # Execution limits
    query_timeout_seconds: float = 15.0
    max_result_rows: int = 1000

    # CORS
    cors_origins: list[str] = ["*"]

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def is_demo_mode(self) -> bool:
        """True when no OpenAI API key is supplied."""
        return not bool(self.openai_api_key and self.openai_api_key.strip())


@lru_cache()
def get_settings() -> Settings:
    """Return cached application settings singleton."""
    return Settings()


settings = get_settings()
