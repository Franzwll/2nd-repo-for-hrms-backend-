"""Provider configuration, OpenAI-compatible HTTP caller, and HTTP error mapping."""
from __future__ import annotations

import json
import logging
import math
import re
import warnings
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path

import requests

logger = logging.getLogger(__name__)

_QUOTA_MARKERS = ("per day", "perday", "daily", "day limit")
_AUTH_HEADER_RE = re.compile(r"Authorization\s*[:=]\s*\S+(?:\s+\S+)?", re.IGNORECASE)
_BEARER_RE = re.compile(r"Bearer\s+\S+", re.IGNORECASE)


class ProviderError(Exception):
    """Base exception for LLM provider call failures."""


class RateLimited(ProviderError):
    """Temporary HTTP 429 rate limit, optionally carrying Retry-After seconds."""

    def __init__(
        self, message: str = "rate limited", retry_after: float | None = None
    ) -> None:
        super().__init__(message)
        self.retry_after = retry_after


class QuotaExhausted(ProviderError):
    """Daily provider quota exhausted."""


class ServerError(ProviderError):
    """Retryable upstream 5xx, timeout, or network failure."""


class AuthError(ProviderError):
    """Invalid or unauthorized API key (401/403)."""


class BadRequest(ProviderError):
    """Non-retryable client/model request error or empty reply."""


class ConfigError(ValueError):
    """Invalid or incomplete provider configuration."""


@dataclass(frozen=True)
class ProviderSpec:
    """Configuration for a single OpenAI-compatible LLM provider."""

    name: str
    base_url: str
    model: str
    api_key_env: str
    min_gap_seconds: float
    max_tokens: int | None = None
    extra_body: dict | None = None


def _redact(text: str, api_key: str = "") -> str:
    """Strip secrets and Authorization headers from error text before raising or logging."""
    cleaned = text
    if api_key:
        cleaned = cleaned.replace(api_key, "[REDACTED]")
    cleaned = _AUTH_HEADER_RE.sub("[REDACTED_HEADER]", cleaned)
    cleaned = _BEARER_RE.sub("Bearer [REDACTED]", cleaned)
    return cleaned


def load_env(path: Path) -> dict[str, str]:
    """Load KEY=VALUE pairs from a .env file, ignoring blanks and # comments."""
    env_path = Path(path)
    if not env_path.exists():
        return {}

    values: dict[str, str] = {}
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, raw_val = line.partition("=")
        key = key.strip()
        if not key:
            continue
        value = raw_val.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in ('"', "'"):
            value = value[1:-1]
        values[key] = value
    return values


def load_providers(path: Path, env: Mapping[str, str]) -> list[ProviderSpec]:
    """Load enabled providers whose API keys exist in `env`, validating model names."""
    cfg_path = Path(path)
    try:
        payload = json.loads(cfg_path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise ConfigError(f"Could not read providers config {cfg_path}: {exc}") from exc

    entries = payload.get("providers") if isinstance(payload, dict) else None
    if not isinstance(entries, list):
        raise ConfigError(f"Providers config {cfg_path} must contain a 'providers' list")

    specs: list[ProviderSpec] = []
    for entry in entries:
        if not isinstance(entry, dict):
            raise ConfigError("Each provider entry must be a JSON object")
        try:
            name = str(entry["name"])
            base_url = str(entry["base_url"]).rstrip("/")
            model = str(entry["model"])
            api_key_env = str(entry["api_key_env"])
            min_gap_seconds = float(entry["min_gap_seconds"])
            max_tokens = entry.get("max_tokens")
            if max_tokens is not None:
                max_tokens = int(max_tokens)
                if max_tokens < 1:
                    raise ValueError("max_tokens must be positive")
            extra_body = entry.get("extra_body")
            if extra_body is not None and not isinstance(extra_body, dict):
                raise ValueError("extra_body must be a JSON object")
        except (KeyError, TypeError, ValueError) as exc:
            raise ConfigError(f"Invalid provider entry {entry!r}: {exc}") from exc

        key_value = env.get(api_key_env, "")
        if not isinstance(key_value, str) or not key_value.strip():
            msg = (
                f"Skipping provider {name!r}: environment variable {api_key_env!r} "
                "is missing or empty."
            )
            warnings.warn(msg, UserWarning, stacklevel=2)
            logger.warning(msg)
            continue

        if not model or model == "CHECK_DOCS":
            raise ConfigError(
                f"Provider {name!r} has unconfigured model {model!r}; update providers.json."
            )

        specs.append(
            ProviderSpec(
                name=name,
                base_url=base_url,
                model=model,
                api_key_env=api_key_env,
                min_gap_seconds=min_gap_seconds,
                max_tokens=max_tokens,
                extra_body=extra_body,
            )
        )

    if not specs:
        raise ConfigError("No providers remain after skipping missing API keys.")
    return specs


def _parse_retry_after(headers: Mapping[str, str]) -> float | None:
    """Return numeric Retry-After seconds ignoring header case, or None."""
    for header, value in headers.items():
        if header.lower() == "retry-after":
            try:
                parsed = float(str(value).strip())
            except ValueError:
                return None
            if math.isfinite(parsed) and parsed >= 0:
                return parsed
            return None
    return None


def classify_http_error(
    status: int, headers: Mapping[str, str], body: str
) -> ProviderError:
    """Map an HTTP status, response headers, and body to a ProviderError subclass."""
    snippet = _redact(body[:300].strip())
    if status == 429:
        lowered = body.lower()
        if any(marker in lowered for marker in _QUOTA_MARKERS):
            return QuotaExhausted(f"HTTP 429 daily quota exhausted: {snippet}")
        retry_after = _parse_retry_after(headers)
        return RateLimited(f"HTTP 429 rate limited: {snippet}", retry_after=retry_after)
    if status == 408 or status >= 500:
        return ServerError(f"HTTP {status} server error: {snippet}")
    if status in (401, 403):
        return AuthError(f"HTTP {status} authentication error: {snippet}")
    return BadRequest(f"HTTP {status} bad request: {snippet}")


def call_openai_compat(
    spec: ProviderSpec,
    api_key: str,
    system: str,
    user: str,
    timeout: float = 90.0,
) -> str:
    """Call an OpenAI-compatible /chat/completions endpoint and return message content."""
    url = f"{spec.base_url.rstrip('/')}/chat/completions"
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    payload = {
        "model": spec.model,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ],
        "temperature": 0.8,
        "max_tokens": spec.max_tokens if spec.max_tokens is not None else 2000,
    }
    if spec.extra_body:
        payload.update(spec.extra_body)

    try:
        response = requests.post(url, headers=headers, json=payload, timeout=timeout)
    except (requests.Timeout, requests.ConnectionError, requests.RequestException) as exc:
        raise ServerError(
            _redact(f"{spec.name} request failed: {exc}", api_key)
        ) from None

    if not (200 <= response.status_code < 300):
        err = classify_http_error(
            response.status_code,
            response.headers,
            _redact(response.text, api_key),
        )
        err.args = (_redact(str(err), api_key),)
        raise err

    try:
        data = response.json()
    except ValueError:
        raise BadRequest(f"{spec.name} returned invalid JSON body") from None

    choices = data.get("choices") if isinstance(data, dict) else None
    if not isinstance(choices, list) or not choices:
        raise BadRequest(f"{spec.name} returned no choices")

    first = choices[0]
    message = first.get("message") if isinstance(first, dict) else None
    content = message.get("content") if isinstance(message, dict) else None
    if not isinstance(content, str) or not content.strip():
        raise BadRequest(f"{spec.name} returned empty content")
    return content
