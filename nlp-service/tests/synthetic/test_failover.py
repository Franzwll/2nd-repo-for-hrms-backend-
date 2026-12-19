"""Tests for the thread-safe provider failover pool."""
from __future__ import annotations

import json
import threading
from concurrent.futures import ThreadPoolExecutor
from dataclasses import FrozenInstanceError

import pytest

from training.synthetic.failover import AllProvidersExhausted, Completion, ProviderPool
from training.synthetic.providers import (
    AuthError,
    BadRequest,
    ProviderSpec,
    QuotaExhausted,
    RateLimited,
    ServerError,
)


class _FakeClock:
    def __init__(self, initial: float = 1_700_000_000.0) -> None:
        self.now = initial
        self.sleeps: list[float] = []
        self._lock = threading.Lock()

    def __call__(self) -> float:
        with self._lock:
            return self.now

    def sleep(self, seconds: float) -> None:
        with self._lock:
            self.sleeps.append(seconds)
            self.now += seconds

    def advance(self, seconds: float) -> None:
        with self._lock:
            self.now += seconds


def _specs(gaps: tuple[float, float, float] = (0.0, 0.0, 0.0)) -> list[ProviderSpec]:
    return [
        ProviderSpec("gemini", "https://g.example/v1", "g-model", "GEMINI_API_KEY", gaps[0]),
        ProviderSpec("openrouter", "https://or.example/v1", "or-model", "OPENROUTER_API_KEY", gaps[1]),
        ProviderSpec("groq", "https://gr.example/v1", "gr-model", "GROQ_API_KEY", gaps[2]),
    ]


def test_first_provider_used_when_healthy(tmp_path):
    calls: list[str] = []
    clock = _FakeClock()

    def caller(spec: ProviderSpec, system: str, user: str) -> str:
        calls.append(spec.name)
        return "ok"

    pool = ProviderPool(_specs(), caller, tmp_path / "state.json", clock=clock, sleep=clock.sleep)
    result = pool.complete("sys", "usr")

    assert result == Completion(provider="gemini", model="g-model", text="ok")
    assert calls == ["gemini"]
    with pytest.raises(FrozenInstanceError):
        result.text = "changed"  # type: ignore[misc]


def test_rate_limit_switches_and_cools_down(tmp_path):
    calls: list[str] = []
    clock = _FakeClock()
    fail_gemini = True

    def caller(spec: ProviderSpec, system: str, user: str) -> str:
        calls.append(spec.name)
        if spec.name == "gemini" and fail_gemini:
            raise RateLimited("slow down", retry_after=10)
        return f"from-{spec.name}"

    pool = ProviderPool(_specs(), caller, tmp_path / "state.json", clock=clock, sleep=clock.sleep)
    first = pool.complete("sys", "usr")
    assert first.provider == "openrouter"
    assert pool.status()["gemini"] == "cooling"

    fail_gemini = False
    second = pool.complete("sys", "usr")
    assert second.provider == "openrouter"

    clock.advance(11.0)
    assert pool.status()["gemini"] == "available"
    third = pool.complete("sys", "usr")
    assert third.provider == "gemini"
    assert calls == ["gemini", "openrouter", "openrouter", "gemini"]


def test_server_error_cools_down_for_30_seconds(tmp_path):
    clock = _FakeClock()
    fail_gemini = True

    def caller(spec: ProviderSpec, system: str, user: str) -> str:
        if spec.name == "gemini" and fail_gemini:
            raise ServerError("503")
        return "ok"

    pool = ProviderPool(
        _specs(),
        caller,
        tmp_path / "state.json",
        clock=clock,
        sleep=clock.sleep,
        cooldown_seconds=30.0,
    )
    assert pool.complete("sys", "usr").provider == "openrouter"
    assert pool.status()["gemini"] == "cooling"

    fail_gemini = False
    clock.advance(29.0)
    assert pool.status()["gemini"] == "cooling"
    assert pool.complete("sys", "usr").provider == "openrouter"

    clock.advance(1.0)
    assert pool.status()["gemini"] == "available"
    assert pool.complete("sys", "usr").provider == "gemini"


def test_quota_marks_out_until_next_utc_midnight_and_persists(tmp_path):
    # 2023-11-14 22:13:20 UTC -> next UTC midnight is 2023-11-15 00:00:00 UTC (+6400s)
    clock = _FakeClock(1_700_000_000.0)
    state_path = tmp_path / "state.json"

    def caller(spec: ProviderSpec, system: str, user: str) -> str:
        if spec.name == "gemini":
            raise QuotaExhausted("daily quota reached")
        return f"ok-{spec.name}"

    pool1 = ProviderPool(_specs(), caller, state_path, clock=clock, sleep=clock.sleep)
    assert pool1.complete("sys", "usr").provider == "openrouter"
    assert pool1.status()["gemini"] == "out_today"

    saved = json.loads(state_path.read_text(encoding="utf-8"))
    expected_midnight = 1_700_006_400.0
    assert saved["out_until"]["gemini"] == expected_midnight

    # A new pool on the same state file still treats gemini as out_today
    calls2: list[str] = []

    def caller2(spec: ProviderSpec, system: str, user: str) -> str:
        calls2.append(spec.name)
        return "ok"

    pool2 = ProviderPool(_specs(), caller2, state_path, clock=clock, sleep=clock.sleep)
    assert pool2.status()["gemini"] == "out_today"
    assert pool2.complete("sys", "usr").provider == "openrouter"
    assert calls2 == ["openrouter"]

    # After UTC midnight passes, gemini becomes available again
    clock.advance(6401.0)
    assert pool2.status()["gemini"] == "available"


def test_auth_error_disables_for_the_run_only(tmp_path, capsys):
    clock = _FakeClock()
    state_path = tmp_path / "state.json"

    def bad_auth(spec: ProviderSpec, system: str, user: str) -> str:
        if spec.name == "gemini":
            raise AuthError("401 unauthorized")
        return "ok"

    with pytest.warns(UserWarning, match="gemini"):
        pool1 = ProviderPool(_specs(), bad_auth, state_path, clock=clock, sleep=clock.sleep)
        assert pool1.complete("sys", "usr").provider == "openrouter"
    assert pool1.status()["gemini"] == "disabled"
    assert "gemini" in capsys.readouterr().err.lower()

    pool2 = ProviderPool(_specs(), lambda s, a, b: "ok", state_path, clock=clock, sleep=clock.sleep)
    assert pool2.status()["gemini"] == "available"
    assert pool2.complete("sys", "usr").provider == "gemini"


def test_bad_request_is_raised_without_switching(tmp_path):
    calls: list[str] = []
    clock = _FakeClock()

    def caller(spec: ProviderSpec, system: str, user: str) -> str:
        calls.append(spec.name)
        raise BadRequest("malformed prompt")

    pool = ProviderPool(_specs(), caller, tmp_path / "state.json", clock=clock, sleep=clock.sleep)
    with pytest.raises(BadRequest):
        pool.complete("sys", "usr")
    assert calls == ["gemini"]


def test_waits_when_earliest_recovery_is_soon(tmp_path):
    clock = _FakeClock(1000.0)
    calls: list[tuple[str, float]] = []

    def caller(spec: ProviderSpec, system: str, user: str) -> str:
        calls.append((spec.name, clock()))
        if clock() < 1015.0:
            if spec.name == "gemini":
                raise RateLimited("limit", retry_after=15.0)
            raise RateLimited("limit", retry_after=40.0)
        return "recovered"

    pool = ProviderPool(
        _specs()[:2],
        caller,
        tmp_path / "state.json",
        clock=clock,
        sleep=clock.sleep,
        max_wait_seconds=30.0,
    )
    res = pool.complete("sys", "usr")
    assert res.provider == "gemini"
    assert res.text == "recovered"
    assert clock.sleeps == [15.0]
    assert calls[-1] == ("gemini", 1015.0)


def test_raises_when_all_out_for_the_day(tmp_path):
    clock = _FakeClock(1_700_000_000.0)

    def caller(spec: ProviderSpec, system: str, user: str) -> str:
        raise QuotaExhausted("daily quota")

    pool = ProviderPool(_specs(), caller, tmp_path / "state.json", clock=clock, sleep=clock.sleep)
    with pytest.raises(AllProvidersExhausted):
        pool.complete("sys", "usr")
    assert all(status == "out_today" for status in pool.status().values())


def test_min_gap_is_enforced(tmp_path):
    clock = _FakeClock(1000.0)
    call_times: list[float] = []

    def caller(spec: ProviderSpec, system: str, user: str) -> str:
        call_times.append(clock())
        return "ok"

    pool = ProviderPool(
        _specs(gaps=(6.0, 4.0, 3.0)),
        caller,
        tmp_path / "state.json",
        clock=clock,
        sleep=clock.sleep,
    )
    pool.complete("sys", "usr")
    clock.advance(2.0)
    pool.complete("sys", "usr")

    assert clock.sleeps == [4.0]
    assert call_times == [1000.0, 1006.0]


def test_start_index_rotates_order(tmp_path):
    clock = _FakeClock()
    seen: list[str] = []

    def caller(spec: ProviderSpec, system: str, user: str) -> str:
        seen.append(spec.name)
        return "ok"

    pool = ProviderPool(_specs(), caller, tmp_path / "state.json", clock=clock, sleep=clock.sleep)
    for idx in range(3):
        pool.complete("sys", "usr", start_index=idx)
    assert seen == ["gemini", "openrouter", "groq"]


def test_prefer_goes_first(tmp_path):
    clock = _FakeClock()
    seen: list[str] = []

    def caller(spec: ProviderSpec, system: str, user: str) -> str:
        seen.append(spec.name)
        return "ok"

    pool = ProviderPool(_specs(), caller, tmp_path / "state.json", clock=clock, sleep=clock.sleep)
    res = pool.complete("sys", "usr", prefer="groq")
    assert res.provider == "groq"
    assert seen == ["groq"]


def test_exclude_is_only_a_preference(tmp_path):
    clock = _FakeClock()

    def caller(spec: ProviderSpec, system: str, user: str) -> str:
        if spec.name in ("openrouter", "groq"):
            raise ServerError("down")
        return "gemini-fallback"

    pool = ProviderPool(_specs(), caller, tmp_path / "state.json", clock=clock, sleep=clock.sleep)
    # gemini is excluded, so openrouter is tried first, then groq, and finally excluded gemini
    res1 = pool.complete("sys", "usr", exclude=frozenset({"gemini"}))
    assert res1.provider == "gemini"
    assert res1.text == "gemini-fallback"

    # When non-excluded providers are cooling, excluded gemini is used immediately without waiting
    sleeps_before = list(clock.sleeps)
    res2 = pool.complete("sys", "usr", exclude=frozenset({"gemini"}))
    assert res2.provider == "gemini"
    assert clock.sleeps == sleeps_before


def test_corrupt_state_file_is_ignored(tmp_path):
    clock = _FakeClock(1_700_000_000.0)
    state_path = tmp_path / "state.json"
    state_path.write_text("{corrupt json", encoding="utf-8")

    pool = ProviderPool(_specs(), lambda s, a, b: "ok", state_path, clock=clock, sleep=clock.sleep)
    assert all(status == "available" for status in pool.status().values())

    state_path.write_text(
        json.dumps({"out_until": {"gemini": "bad", "openrouter": 1_000.0, "groq": 1_700_005_000.0}}),
        encoding="utf-8",
    )
    pool2 = ProviderPool(_specs(), lambda s, a, b: "ok", state_path, clock=clock, sleep=clock.sleep)
    assert pool2.status() == {
        "gemini": "available",
        "openrouter": "available",
        "groq": "out_today",
    }


def test_prints_waiting_message_before_a_cooldown_sleep(tmp_path, capsys):
    clock = _FakeClock(1000.0)

    def caller(spec: ProviderSpec, system: str, user: str) -> str:
        if clock() < 1015.0:
            raise RateLimited("limit", retry_after=15.0)
        return "recovered"

    pool = ProviderPool(
        _specs()[:1],
        caller,
        tmp_path / "state.json",
        clock=clock,
        sleep=clock.sleep,
    )
    assert pool.complete("sys", "usr").provider == "gemini"
    assert "waiting 15 s for gemini" in capsys.readouterr().out


def test_no_wait_when_cooldown_exceeds_five_minutes(tmp_path):
    clock = _FakeClock(1000.0)

    def caller(spec: ProviderSpec, system: str, user: str) -> str:
        raise RateLimited("limit", retry_after=400.0)

    pool = ProviderPool(
        _specs()[:1],
        caller,
        tmp_path / "state.json",
        clock=clock,
        sleep=clock.sleep,
    )
    with pytest.raises(AllProvidersExhausted):
        pool.complete("sys", "usr")
    assert clock.sleeps == []


def test_long_min_gap_is_not_waited_out(tmp_path):
    clock = _FakeClock(1000.0)
    seen: list[str] = []

    def caller(spec: ProviderSpec, system: str, user: str) -> str:
        seen.append(spec.name)
        return "ok"

    pool = ProviderPool(
        _specs(gaps=(400.0, 0.0, 0.0)),
        caller,
        tmp_path / "state.json",
        clock=clock,
        sleep=clock.sleep,
    )
    assert pool.complete("sys", "usr").provider == "gemini"
    assert pool.complete("sys", "usr").provider == "openrouter"
    assert clock.sleeps == []
    assert seen == ["gemini", "openrouter"]


def test_slow_provider_is_skipped_for_the_rest_of_the_run(tmp_path, capsys):
    clock = _FakeClock(1000.0)
    seen: list[str] = []

    def caller(spec: ProviderSpec, system: str, user: str) -> str:
        seen.append(spec.name)
        if spec.name == "gemini":
            clock.advance(200.0)
        return f"from-{spec.name}"

    pool = ProviderPool(
        _specs(),
        caller,
        tmp_path / "state.json",
        clock=clock,
        sleep=clock.sleep,
    )
    assert pool.complete("sys", "usr").provider == "gemini"
    assert pool.status()["gemini"] == "slow"
    assert pool.complete("sys", "usr").provider == "openrouter"
    assert seen == ["gemini", "openrouter"]
    assert "gemini" in capsys.readouterr().err

    slow = [item for item in pool.state_report() if item.name == "gemini"][0]
    assert slow.state == "slow"
    assert slow.usable_at is None


def test_state_report_gives_the_time_each_provider_is_usable_again(tmp_path):
    clock = _FakeClock(1_700_000_000.0)

    def caller(spec: ProviderSpec, system: str, user: str) -> str:
        if spec.name == "gemini":
            raise QuotaExhausted("daily quota")
        raise RateLimited("limit", retry_after=400.0)

    pool = ProviderPool(
        _specs(),
        caller,
        tmp_path / "state.json",
        clock=clock,
        sleep=clock.sleep,
    )
    with pytest.raises(AllProvidersExhausted):
        pool.complete("sys", "usr")
    assert clock.sleeps == []

    report = {item.name: item for item in pool.state_report()}
    assert report["gemini"].state == "out_today"
    assert report["gemini"].usable_at == 1_700_006_400.0
    assert report["gemini"].seconds_left == 6400.0
    assert report["groq"].state == "cooling"
    assert report["groq"].usable_at == 1_700_000_400.0
    assert report["groq"].seconds_left == 400.0


def test_three_threads_ten_calls_each_all_succeed(tmp_path):
    clock = _FakeClock(1000.0)
    counter_lock = threading.Lock()
    call_count = 0

    def caller(spec: ProviderSpec, system: str, user: str) -> str:
        nonlocal call_count
        with counter_lock:
            call_count += 1
            n = call_count
        if n % 7 == 0:
            raise RateLimited("transient", retry_after=1.0)
        return f"reply-{n}"

    pool = ProviderPool(
        _specs(gaps=(0.05, 0.05, 0.05)),
        caller,
        tmp_path / "state.json",
        clock=clock,
        sleep=clock.sleep,
    )

    def worker() -> list[Completion]:
        return [pool.complete("sys", f"usr-{i}") for i in range(10)]

    with ThreadPoolExecutor(max_workers=3) as executor:
        futures = [executor.submit(worker) for _ in range(3)]
        results = [item for fut in futures for item in fut.result()]

    assert len(results) == 30
    assert all(item.text.startswith("reply-") for item in results)
