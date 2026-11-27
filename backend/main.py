"""QueryBridge FastAPI application entry point."""

from __future__ import annotations

import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.api.routes import router
from app.database import init_database

# ---------------------------------------------------------------------------
# Logging
# ---------------------------------------------------------------------------
logging.basicConfig(
    level=logging.DEBUG if settings.debug else logging.INFO,
    format="%(asctime)s  %(levelname)-8s  %(name)s  %(message)s",
)
logger = logging.getLogger("querybridge")

# ---------------------------------------------------------------------------
# Application
# ---------------------------------------------------------------------------
app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description="AI-powered Natural Language to SQL query engine for SQLite databases.",
)

# CORS – allow the Vite dev server and any configured origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount the API router
app.include_router(router)


# ---------------------------------------------------------------------------
# Startup event – initialize the SQLite database
# ---------------------------------------------------------------------------
@app.on_event("startup")
async def _startup() -> None:
    db_path = init_database(settings.database_path)
    logger.info("Database ready at %s", db_path)
    logger.info(
        "Mode: %s",
        "DEMO (no API key)" if settings.is_demo_mode else f"LIVE ({settings.openai_model})",
    )
    logger.info("QueryBridge v%s is running at http://localhost:8000", settings.app_version)


# ---------------------------------------------------------------------------
# CLI entry point – python main.py
# ---------------------------------------------------------------------------
if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=8000,
        reload=True,
    )
