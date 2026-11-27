"""LLM service for generating SQLite queries via OpenAI-compatible APIs."""

from __future__ import annotations

import json
import logging
import os
import re
from typing import Any, Optional

try:
    import openai
    from openai import AsyncOpenAI
except ImportError:  # pragma: no cover
    openai = None  # type: ignore[assignment]
    AsyncOpenAI = None  # type: ignore[assignment,misc]

logger = logging.getLogger(__name__)

_DEFAULT_MODEL = "gpt-4o-mini"
_DEFAULT_TIMEOUT = 30.0
_REQUIRED_KEYS = (
    "sql",
    "explanation",
    "tables_used",
    "assumptions",
    "needs_clarification",
    "clarification_question",
)


class LLMService:
    """Async client wrapper for LLM-based text-to-SQL generation."""

    def __init__(
        self,
        api_key: Optional[str] = None,
        model: str = _DEFAULT_MODEL,
        base_url: Optional[str] = None,
        timeout: float = _DEFAULT_TIMEOUT,
    ) -> None:
        self.api_key = (api_key or "").strip() or None
        self.model = model or _DEFAULT_MODEL
        self.base_url = (base_url or "").strip() or None
        self.timeout = timeout
        self.client: Optional[Any] = None

        if self.api_key and AsyncOpenAI is not None:
            client_kwargs: dict[str, Any] = {
                "api_key": self.api_key,
                "timeout": self.timeout,
            }
            if self.base_url:
                client_kwargs["base_url"] = self.base_url
            self.client = AsyncOpenAI(**client_kwargs)

    @property
    def is_configured(self) -> bool:
        """Return True when an API key and OpenAI client are available."""
        return bool(self.api_key and self.client is not None)

    @staticmethod
    def _empty_response(
        *,
        sql: str = "",
        explanation: str = "",
        tables_used: Optional[list[str]] = None,
        assumptions: Optional[list[str]] = None,
        needs_clarification: bool = False,
        clarification_question: Optional[str] = None,
        error: Optional[str] = None,
    ) -> dict[str, Any]:
        return {
            "sql": sql,
            "explanation": explanation,
            "tables_used": tables_used if tables_used is not None else [],
            "assumptions": assumptions if assumptions is not None else [],
            "needs_clarification": needs_clarification,
            "clarification_question": clarification_question,
            "error": error,
        }

    @staticmethod
    def _coerce_str_list(value: Any) -> list[str]:
        if isinstance(value, list):
            return [str(item).strip() for item in value if str(item).strip()]
        if isinstance(value, str) and value.strip():
            return [value.strip()]
        return []

    @classmethod
    def _normalize_payload(cls, data: dict[str, Any]) -> dict[str, Any]:
        sql_raw = data.get("sql")
        sql = str(sql_raw).strip() if sql_raw is not None else ""
        if sql.startswith("```"):
            sql = re.sub(r"^```(?:sql)?\s*|\s*```$", "", sql, flags=re.IGNORECASE | re.DOTALL).strip()

        explanation_raw = data.get("explanation")
        explanation = str(explanation_raw).strip() if explanation_raw is not None else ""

        needs_clarification_raw = data.get("needs_clarification", False)
        if isinstance(needs_clarification_raw, str):
            needs_clarification = needs_clarification_raw.strip().lower() in {"true", "1", "yes"}
        else:
            needs_clarification = bool(needs_clarification_raw)

        clarification_raw = data.get("clarification_question")
        clarification_question = (
            str(clarification_raw).strip()
            if clarification_raw is not None and str(clarification_raw).strip()
            else None
        )

        return cls._empty_response(
            sql=sql,
            explanation=explanation,
            tables_used=cls._coerce_str_list(data.get("tables_used")),
            assumptions=cls._coerce_str_list(data.get("assumptions")),
            needs_clarification=needs_clarification,
            clarification_question=clarification_question,
            error=None,
        )

    @classmethod
    def extract_json(cls, raw_text: str) -> Optional[dict[str, Any]]:
        """Extract a JSON object from raw LLM text, including markdown-wrapped output."""
        if not raw_text or not raw_text.strip():
            return None

        text = raw_text.strip()

        # 1. Direct JSON parse.
        parsed = cls._try_parse_dict(text)
        if parsed is not None:
            return parsed

        # 2. Extract from markdown fenced code blocks (```json ... ``` or ``` ... ```).
        fence_pattern = re.compile(r"```(?:json)?\s*([\s\S]*?)```", re.IGNORECASE)
        for match in fence_pattern.finditer(text):
            candidate = match.group(1).strip()
            parsed = cls._try_parse_dict(candidate)
            if parsed is not None:
                return parsed

        # 3. Scan for the first valid JSON object anywhere in the text.
        decoder = json.JSONDecoder()
        for idx, ch in enumerate(text):
            if ch != "{":
                continue
            try:
                obj, _ = decoder.raw_decode(text[idx:])
                if isinstance(obj, dict):
                    return obj
            except json.JSONDecodeError:
                # Attempt trailing-comma cleanup on the slice up to the matching brace.
                end_idx = cls._find_matching_brace(text, idx)
                if end_idx != -1:
                    cleaned = cls._strip_trailing_commas(text[idx : end_idx + 1])
                    parsed = cls._try_parse_dict(cleaned)
                    if parsed is not None:
                        return parsed

        return None

    @staticmethod
    def _strip_trailing_commas(candidate: str) -> str:
        return re.sub(r",\s*([}\]])", r"\1", candidate)

    @classmethod
    def _try_parse_dict(cls, candidate: str) -> Optional[dict[str, Any]]:
        for attempt in (candidate, cls._strip_trailing_commas(candidate)):
            try:
                loaded = json.loads(attempt)
                if isinstance(loaded, dict):
                    return loaded
            except json.JSONDecodeError:
                continue
        return None

    @staticmethod
    def _find_matching_brace(text: str, start: int) -> int:
        depth = 0
        in_string = False
        escaped = False
        for idx in range(start, len(text)):
            ch = text[idx]
            if escaped:
                escaped = False
                continue
            if ch == "\\" and in_string:
                escaped = True
                continue
            if ch == '"':
                in_string = not in_string
                continue
            if in_string:
                continue
            if ch == "{":
                depth += 1
            elif ch == "}":
                depth -= 1
                if depth == 0:
                    return idx
        return -1

    async def _call_chat_completion(self, messages: list[dict[str, str]]) -> Any:
        request_kwargs: dict[str, Any] = {
            "model": self.model,
            "messages": messages,
            "temperature": 0.0,
            "response_format": {"type": "json_object"},
        }
        try:
            return await self.client.chat.completions.create(**request_kwargs)
        except Exception as exc:
            # Some OpenAI-compatible endpoints reject response_format; retry once without it.
            if (
                openai is not None
                and isinstance(exc, openai.BadRequestError)
                and "response_format" in str(exc).lower()
            ):
                request_kwargs.pop("response_format", None)
                return await self.client.chat.completions.create(**request_kwargs)
            raise

    async def generate_sql(self, messages: list[dict[str, str]]) -> dict[str, Any]:
        """Send chat messages to the LLM and return a normalized SQL response dict."""
        if AsyncOpenAI is None or openai is None:
            logger.error("openai package is not installed.")
            return self._empty_response(
                explanation="LLM unavailable: openai Python package is not installed.",
                error="Missing dependency: openai package is not installed.",
            )

        if not self.api_key or self.client is None:
            logger.warning("LLMService.generate_sql called without an API key.")
            return self._empty_response(
                explanation="LLM unavailable: OpenAI API key is missing.",
                error="Missing OpenAI API key. Set OPENAI_API_KEY in configuration or environment.",
            )

        try:
            response = await self._call_chat_completion(messages)
        except openai.APITimeoutError as exc:
            logger.warning("OpenAI request timed out: %s", exc)
            return self._empty_response(
                explanation="The LLM request timed out before returning a response.",
                error=f"LLM request timed out: {exc}",
            )
        except openai.APIConnectionError as exc:
            logger.warning("OpenAI network/connection error: %s", exc)
            return self._empty_response(
                explanation="Could not reach the LLM service due to a network error.",
                error=f"LLM network error: {exc}",
            )
        except openai.AuthenticationError as exc:
            logger.warning("OpenAI authentication failed: %s", exc)
            return self._empty_response(
                explanation="LLM authentication failed. Check the configured API key.",
                error=f"LLM authentication error: {exc}",
            )
        except openai.OpenAIError as exc:
            logger.error("OpenAI API error: %s", exc)
            return self._empty_response(
                explanation="The LLM API returned an error.",
                error=f"LLM API error: {exc}",
            )
        except TimeoutError as exc:
            logger.warning("Timeout during LLM call: %s", exc)
            return self._empty_response(
                explanation="The LLM request timed out.",
                error=f"LLM timeout error: {exc}",
            )
        except OSError as exc:
            logger.warning("Network OS error during LLM call: %s", exc)
            return self._empty_response(
                explanation="A network error occurred while calling the LLM.",
                error=f"Network error: {exc}",
            )
        except Exception as exc:
            logger.exception("Unexpected error during LLM call")
            return self._empty_response(
                explanation="An unexpected error occurred while calling the LLM.",
                error=f"Unexpected LLM error: {exc}",
            )

        content = ""
        try:
            choices = getattr(response, "choices", None) or []
            if choices:
                content = getattr(choices[0].message, "content", "") or ""
        except Exception as exc:
            logger.warning("Failed to read message content from LLM response: %s", exc)
            return self._empty_response(
                explanation="Received an unexpected response structure from the LLM.",
                error=f"Malformed LLM response structure: {exc}",
            )

        if not content.strip():
            return self._empty_response(
                explanation="The LLM returned an empty response.",
                error="Empty response from LLM.",
            )

        parsed = self.extract_json(content)
        if parsed is None:
            logger.warning("Could not extract valid JSON from LLM response: %s", content[:200])
            return self._empty_response(
                explanation="The LLM response was not valid JSON.",
                error="Malformed or non-JSON response from LLM.",
            )

        if not any(key in parsed for key in _REQUIRED_KEYS):
            logger.warning("Extracted JSON lacks expected SQL response keys: %s", list(parsed.keys()))
            return self._empty_response(
                explanation="The LLM returned JSON without expected SQL response fields.",
                error="JSON response missing expected SQL fields.",
            )

        return self._normalize_payload(parsed)


def _load_config_settings() -> tuple[Optional[str], str, Optional[str], float]:
    """Load LLM configuration from app.config if present, otherwise environment variables."""
    settings_obj: Any = None
    try:
        from ..config import settings as imported_settings  # type: ignore[import-not-found]

        settings_obj = imported_settings
    except Exception:
        try:
            from ..config import get_settings  # type: ignore[import-not-found]

            settings_obj = get_settings()
        except Exception:
            settings_obj = None

    def _pick(*names: str, default: Optional[str] = None) -> Optional[str]:
        if settings_obj is not None:
            for name in names:
                val = getattr(settings_obj, name, None)
                if val is not None and str(val).strip():
                    return str(val).strip()
        for name in names:
            val = os.getenv(name.upper()) or os.getenv(name)
            if val is not None and val.strip():
                return val.strip()
        return default

    api_key = _pick("openai_api_key", "OPENAI_API_KEY", "llm_api_key")
    model = _pick("openai_model", "llm_model", "OPENAI_MODEL", default=_DEFAULT_MODEL) or _DEFAULT_MODEL
    base_url = _pick("openai_base_url", "llm_base_url", "OPENAI_BASE_URL")

    timeout_val = _DEFAULT_TIMEOUT
    if settings_obj is not None:
        raw_timeout = getattr(settings_obj, "llm_timeout", None) or getattr(settings_obj, "query_timeout_seconds", None)
        if raw_timeout is not None:
            try:
                timeout_val = float(raw_timeout)
            except (TypeError, ValueError):
                pass

    return api_key, model, base_url, timeout_val


def get_llm_service() -> LLMService:
    """Factory returning an LLMService configured from application settings."""
    api_key, model, base_url, timeout = _load_config_settings()
    return LLMService(api_key=api_key, model=model, base_url=base_url, timeout=timeout)
