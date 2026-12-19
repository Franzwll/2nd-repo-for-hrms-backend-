"""Tests for provider configuration, HTTP client, and error mapping."""
import json
from dataclasses import FrozenInstanceError

import pytest
import requests

from training.synthetic.providers import (
    AuthError,
    BadRequest,
    ConfigError,
    ProviderSpec,
    QuotaExhausted,
    RateLimited,
    ServerError,
    call_openai_compat,
    classify_http_error,
    load_env,
    load_providers,
)


def test_load_env_parses_comments_and_quotes(tmp_path):
    env_path = tmp_path / ".env"
    env_path.write_text(
        "# Provider keys\n"
        "\n"
        'GEMINI_API_KEY="gem-secret-1"\n'
        "OPENROUTER_API_KEY='or-secret-2'\n"
        "GROQ_API_KEY=groq-secret-3\n"
        "  # trailing comment line\n",
        encoding="utf-8",
    )

    assert load_env(env_path) == {
        "GEMINI_API_KEY": "gem-secret-1",
        "OPENROUTER_API_KEY": "or-secret-2",
        "GROQ_API_KEY": "groq-secret-3",
    }
    assert load_env(tmp_path / "missing.env") == {}


def test_load_providers_skips_missing_keys_and_rejects_check_docs(tmp_path):
    cfg = tmp_path / "providers.json"
    cfg.write_text(
        json.dumps(
            {
                "providers": [
                    {
                        "name": "gemini",
                        "base_url": "https://generativelanguage.googleapis.com/v1beta/openai",
                        "model": "gemini-3.8-flash",
                        "api_key_env": "GEMINI_API_KEY",
                        "min_gap_seconds": 6,
                    },
                    {
                        "name": "openrouter",
                        "base_url": "https://openrouter.ai/api/v1",
                        "model": "openrouter/free",
                        "api_key_env": "OPENROUTER_API_KEY",
                        "min_gap_seconds": 4,
                    },
                    {
                        "name": "groq",
                        "base_url": "https://api.groq.com/openai/v1",
                        "model": "CHECK_DOCS",
                        "api_key_env": "GROQ_API_KEY",
                        "min_gap_seconds": 3,
                    },
                ]
            }
        ),
        encoding="utf-8",
    )

    with pytest.warns(UserWarning, match="openrouter"):
        specs = load_providers(cfg, {"GEMINI_API_KEY": "g-key", "OPENROUTER_API_KEY": ""})
    assert len(specs) == 1
    assert specs[0] == ProviderSpec(
        name="gemini",
        base_url="https://generativelanguage.googleapis.com/v1beta/openai",
        model="gemini-3.8-flash",
        api_key_env="GEMINI_API_KEY",
        min_gap_seconds=6.0,
    )
    with pytest.raises(FrozenInstanceError):
        specs[0].model = "other"  # type: ignore[misc]

    with pytest.raises(ConfigError, match="CHECK_DOCS"):
        load_providers(cfg, {"GROQ_API_KEY": "groq-key"})

    with pytest.raises(ConfigError):
        load_providers(cfg, {})


def test_classify_http_error_table():
    assert isinstance(classify_http_error(429, {}, "Quota exceeded per day"), QuotaExhausted)
    assert isinstance(classify_http_error(429, {}, "Exceeded PerDay quota"), QuotaExhausted)
    assert isinstance(classify_http_error(429, {}, "Daily request limit"), QuotaExhausted)
    assert isinstance(classify_http_error(429, {}, "Reached day limit"), QuotaExhausted)

    limited = classify_http_error(429, {"retry-after": "12.5"}, "Too many requests")
    assert isinstance(limited, RateLimited)
    assert limited.retry_after == 12.5

    limited_bad_header = classify_http_error(429, {"Retry-After": "soon"}, "slow down")
    assert isinstance(limited_bad_header, RateLimited)
    assert limited_bad_header.retry_after is None

    assert isinstance(classify_http_error(408, {}, "request timeout"), ServerError)
    assert isinstance(classify_http_error(500, {}, "internal error"), ServerError)
    assert isinstance(classify_http_error(503, {}, "unavailable"), ServerError)
    assert isinstance(classify_http_error(401, {}, "unauthorized"), AuthError)
    assert isinstance(classify_http_error(403, {}, "forbidden"), AuthError)
    assert isinstance(classify_http_error(400, {}, "bad payload"), BadRequest)


class _FakeResponse:
    def __init__(self, status_code: int, payload=None, headers=None, text: str = ""):
        self.status_code = status_code
        self._payload = payload
        self.headers = headers or {}
        self.text = text

    def json(self):
        return self._payload


def _spec() -> ProviderSpec:
    return ProviderSpec(
        name="gemini",
        base_url="https://generativelanguage.googleapis.com/v1beta/openai",
        model="gemini-3.8-flash",
        api_key_env="GEMINI_API_KEY",
        min_gap_seconds=6.0,
    )


def test_call_returns_message_content(monkeypatch):
    captured = {}

    def fake_post(url, headers=None, json=None, timeout=None):
        captured["url"] = url
        captured["headers"] = headers
        captured["json"] = json
        captured["timeout"] = timeout
        return _FakeResponse(
            200,
            payload={"choices": [{"message": {"content": '{"sections": []}'}}]},
        )

    monkeypatch.setattr(requests, "post", fake_post)
    reply = call_openai_compat(_spec(), "secret-key-123", "sys", "usr", timeout=30.0)

    assert reply == '{"sections": []}'
    assert captured["url"] == "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"
    assert captured["headers"]["Authorization"] == "Bearer secret-key-123"
    assert captured["json"] == {
        "model": "gemini-3.8-flash",
        "messages": [
            {"role": "system", "content": "sys"},
            {"role": "user", "content": "usr"},
        ],
        "temperature": 0.8,
        "max_tokens": 2000,
    }
    assert captured["timeout"] == 30.0


def test_empty_choices_is_bad_request(monkeypatch):
    monkeypatch.setattr(requests, "post", lambda *a, **kw: _FakeResponse(200, payload={"choices": []}))
    with pytest.raises(BadRequest):
        call_openai_compat(_spec(), "k", "sys", "usr")

    monkeypatch.setattr(
        requests,
        "post",
        lambda *a, **kw: _FakeResponse(200, payload={"choices": [{"message": {"content": "   "}}]}),
    )
    with pytest.raises(BadRequest):
        call_openai_compat(_spec(), "k", "sys", "usr")


def test_timeout_and_connection_errors_are_server_errors(monkeypatch):
    def raise_timeout(*args, **kwargs):
        raise requests.Timeout("timed out")

    monkeypatch.setattr(requests, "post", raise_timeout)
    with pytest.raises(ServerError):
        call_openai_compat(_spec(), "k", "sys", "usr")

    def raise_conn(*args, **kwargs):
        raise requests.ConnectionError("connection reset")

    monkeypatch.setattr(requests, "post", raise_conn)
    with pytest.raises(ServerError):
        call_openai_compat(_spec(), "k", "sys", "usr")


def test_key_never_appears_in_error_messages(monkeypatch):
    secret = "sk-super-secret-token-999"

    def raise_with_secret(*args, **kwargs):
        raise requests.ConnectionError(
            f"Connection failed for Authorization: Bearer {secret} ({secret})"
        )

    monkeypatch.setattr(requests, "post", raise_with_secret)
    with pytest.raises(ServerError) as exc:
        call_openai_compat(_spec(), secret, "sys", "usr")
    assert secret not in str(exc.value)
    assert "Authorization" not in str(exc.value)
    assert "Bearer " not in str(exc.value) or "Bearer [REDACTED]" in str(exc.value)

    monkeypatch.setattr(
        requests,
        "post",
        lambda *a, **kw: _FakeResponse(401, text=f"Invalid key {secret}"),
    )
    with pytest.raises(AuthError) as auth_exc:
        call_openai_compat(_spec(), secret, "sys", "usr")
    assert secret not in str(auth_exc.value)


def test_example_providers_file_matches_plan_shape():
    from pathlib import Path

    example_path = (
        Path(__file__).resolve().parents[2]
        / "training"
        / "synthetic"
        / "providers.example.json"
    )
    payload = json.loads(example_path.read_text(encoding="utf-8"))
    providers = payload["providers"]
    assert [p["name"] for p in providers] == ["gemini", "openrouter", "groq"]
    assert [p["api_key_env"] for p in providers] == [
        "GEMINI_API_KEY",
        "OPENROUTER_API_KEY",
        "GROQ_API_KEY",
    ]
    assert [p["min_gap_seconds"] for p in providers] == [6, 4, 3]
    assert all(p["model"] == "CHECK_DOCS" for p in providers)
    with pytest.raises(ConfigError, match="CHECK_DOCS"):
        load_providers(example_path, {"GEMINI_API_KEY": "dummy"})


def test_configured_providers_json_loads_in_order():
    from pathlib import Path

    cfg_path = (
        Path(__file__).resolve().parents[2]
        / "training"
        / "synthetic"
        / "providers.json"
    )
    specs = load_providers(
        cfg_path,
        {
            "GEMINI_API_KEY": "dummy-g",
            "OPENROUTER_API_KEY": "dummy-or",
            "GROQ_API_KEY": "dummy-groq",
        },
    )
    assert [(s.name, s.model) for s in specs] == [
        ("gemini", "gemini-3.8-flash"),
        ("openrouter", "google/gemma-4-31b-it:free"),
        ("groq", "openai/gpt-oss-120b"),
    ]
    assert specs[0].max_tokens == 8192
    assert specs[0].extra_body == {"reasoning_effort": "low"}
    assert specs[1].max_tokens is None and specs[1].extra_body is None
    assert specs[2].max_tokens is None and specs[2].extra_body is None


def test_call_sends_per_provider_max_tokens_and_extra_body(monkeypatch):
    captured = {}

    def fake_post(url, headers=None, json=None, timeout=None):
        captured["json"] = json
        return _FakeResponse(
            200, payload={"choices": [{"message": {"content": '{"sections": []}'}}]}
        )

    monkeypatch.setattr(requests, "post", fake_post)
    spec = ProviderSpec(
        name="gemini",
        base_url="https://g.example/v1",
        model="m",
        api_key_env="GEMINI_API_KEY",
        min_gap_seconds=6.0,
        max_tokens=8192,
        extra_body={"reasoning_effort": "low"},
    )
    call_openai_compat(spec, "k", "sys", "usr")
    assert captured["json"]["max_tokens"] == 8192
    assert captured["json"]["reasoning_effort"] == "low"


def test_load_providers_reads_optional_overrides(tmp_path):
    cfg = tmp_path / "providers.json"
    cfg.write_text(
        json.dumps(
            {
                "providers": [
                    {
                        "name": "p1",
                        "base_url": "https://p1.example/v1",
                        "model": "m1",
                        "api_key_env": "P1_KEY",
                        "min_gap_seconds": 1,
                        "max_tokens": 4096,
                        "extra_body": {"reasoning_effort": "low"},
                    }
                ]
            }
        ),
        encoding="utf-8",
    )
    specs = load_providers(cfg, {"P1_KEY": "k"})
    assert specs[0].max_tokens == 4096
    assert specs[0].extra_body == {"reasoning_effort": "low"}

    cfg.write_text(
        json.dumps(
            {
                "providers": [
                    {
                        "name": "p1",
                        "base_url": "https://p1.example/v1",
                        "model": "m1",
                        "api_key_env": "P1_KEY",
                        "min_gap_seconds": 1,
                        "extra_body": "not-an-object",
                    }
                ]
            }
        ),
        encoding="utf-8",
    )
    with pytest.raises(ConfigError, match="extra_body"):
        load_providers(cfg, {"P1_KEY": "k"})
