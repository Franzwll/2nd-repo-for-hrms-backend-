"""Tests for the synthetic resume writer runner and CLI."""
from __future__ import annotations

import json
import threading
from dataclasses import FrozenInstanceError

import pytest
from conftest import clean_sections, make_profile

from training.synthetic.failover import ProviderPool
from training.synthetic.generate_resumes import (
    RunSummary,
    generate_resumes,
    main,
    summarize,
)
from training.synthetic.jsonl import read_jsonl, write_jsonl
from training.synthetic.providers import BadRequest, ProviderSpec, QuotaExhausted


class _FakeClock:
    def __init__(self, initial: float = 1_700_000_000.0) -> None:
        self.now = initial
        self._lock = threading.Lock()

    def __call__(self) -> float:
        with self._lock:
            return self.now

    def sleep(self, seconds: float) -> None:
        with self._lock:
            self.now += seconds


def _specs() -> list[ProviderSpec]:
    return [
        ProviderSpec("p1", "https://p1.example/v1", "m1", "P1_KEY", 0.0),
        ProviderSpec("p2", "https://p2.example/v1", "m2", "P2_KEY", 0.0),
        ProviderSpec("p3", "https://p3.example/v1", "m3", "P3_KEY", 0.0),
    ]


def _profiles(count: int) -> list[dict]:
    items = []
    for idx in range(count):
        profile = make_profile(id=f"app_{idx + 1:04d}")
        profile["person"] = {
            **profile["person"],
            "full_name": f"Applicant {idx + 1} Santos",
            "email": f"applicant{idx + 1}@example.com",
        }
        profile["experience"] = [
            {
                **profile["experience"][0],
                "employer": f"Hotel {idx + 1} Suites",
            }
        ]
        items.append(profile)
    return items


def _valid_reply(profile: dict) -> str:
    return json.dumps({"sections": clean_sections(profile)}, ensure_ascii=False)


def _pool(tmp_path, caller, specs=None) -> ProviderPool:
    clock = _FakeClock()
    return ProviderPool(
        specs or _specs(),
        caller,
        tmp_path / "provider_state.json",
        clock=clock,
        sleep=clock.sleep,
    )


def test_verified_resume_is_saved_with_spans(tmp_path):
    profiles = _profiles(1)
    profiles_path = tmp_path / "profiles.jsonl"
    results_path = tmp_path / "results.jsonl"
    write_jsonl(profiles_path, profiles)

    pool = _pool(tmp_path, lambda spec, sys, usr: _valid_reply(profiles[0]))
    summary = generate_resumes(profiles_path, results_path, pool)

    assert isinstance(summary, RunSummary)
    with pytest.raises(FrozenInstanceError):
        summary.verified = 99  # type: ignore[misc]
    assert summary.attempted == 1
    assert summary.verified == 1
    assert summary.failed_final == 0
    assert summary.skipped == 0
    assert summary.stopped_early is False

    rows = read_jsonl(results_path)
    assert len(rows) == 1
    row = rows[0]
    assert set(row.keys()) == {
        "id",
        "attempt",
        "provider",
        "model",
        "status",
        "reasons",
        "raw",
        "text",
        "spans",
        "ts",
    }
    assert row["id"] == "app_0001"
    assert row["attempt"] == 1
    assert row["provider"] == "p1"
    assert row["model"] == "m1"
    assert row["status"] == "verified"
    assert row["reasons"] == []
    assert row["spans"]
    assert "Applicant 1 Santos" in row["text"]


def test_rejected_reply_retries_same_provider_then_next(tmp_path):
    profiles = _profiles(1)
    profiles_path = tmp_path / "profiles.jsonl"
    results_path = tmp_path / "results.jsonl"
    write_jsonl(profiles_path, profiles)

    seen_providers: list[str] = []

    def caller(spec: ProviderSpec, sys: str, usr: str) -> str:
        seen_providers.append(spec.name)
        if len(seen_providers) < 3:
            return "not json at all"
        return _valid_reply(profiles[0])

    pool = _pool(tmp_path, caller)
    summary = generate_resumes(profiles_path, results_path, pool)

    assert seen_providers == ["p1", "p1", "p2"]
    assert summary.verified == 1
    rows = read_jsonl(results_path)
    assert [(r["provider"], r["status"], r["attempt"]) for r in rows] == [
        ("p1", "rejected", 1),
        ("p1", "rejected", 2),
        ("p2", "verified", 3),
    ]
    assert rows[0]["reasons"] == ["reply_format:not_json"]


def test_failed_final_after_four_attempts_and_run_continues_to_the_next_id(tmp_path):
    profiles = _profiles(2)
    profiles_path = tmp_path / "profiles.jsonl"
    results_path = tmp_path / "results.jsonl"
    write_jsonl(profiles_path, profiles)

    def caller(spec: ProviderSpec, sys: str, usr: str) -> str:
        if "Hotel 1 Suites" in usr:
            return '{"sections": [{"heading": "Summary", "lines": ["missing everything"]}]}'
        return _valid_reply(profiles[1])

    pool = _pool(tmp_path, caller)
    summary = generate_resumes(profiles_path, results_path, pool)

    assert summary.attempted == 2
    assert summary.verified == 1
    assert summary.failed_final == 1

    rows = read_jsonl(results_path)
    p1_rows = [r for r in rows if r["id"] == "app_0001"]
    p2_rows = [r for r in rows if r["id"] == "app_0002"]
    assert [r["status"] for r in p1_rows] == [
        "rejected",
        "rejected",
        "rejected",
        "rejected",
        "failed_final",
    ]
    assert p1_rows[-1]["provider"] is None
    assert p1_rows[-1]["model"] is None
    assert [r["status"] for r in p2_rows] == ["verified"]


def test_rerun_skips_verified_and_failed_ids(tmp_path):
    profiles = _profiles(3)
    profiles_path = tmp_path / "profiles.jsonl"
    results_path = tmp_path / "results.jsonl"
    write_jsonl(profiles_path, profiles)

    write_jsonl(
        results_path,
        [
            {"id": "app_0001", "attempt": 1, "provider": "p1", "model": "m1", "status": "verified", "reasons": [], "raw": "", "text": "", "spans": [], "ts": "t"},
            {"id": "app_0002", "attempt": 4, "provider": None, "model": None, "status": "failed_final", "reasons": ["x"], "raw": "", "text": "", "spans": [], "ts": "t"},
        ],
    )

    called_for: list[str] = []

    def caller(spec: ProviderSpec, sys: str, usr: str) -> str:
        for p in profiles:
            if p["experience"][0]["employer"] in usr:
                called_for.append(p["id"])
                return _valid_reply(p)
        raise AssertionError("unknown profile")

    summary = generate_resumes(profiles_path, results_path, _pool(tmp_path, caller))
    assert called_for == ["app_0003"]
    assert summary.skipped == 2
    assert summary.attempted == 1
    assert summary.verified == 1


def test_retry_failed_reprocesses_only_failed_final(tmp_path):
    profiles = _profiles(2)
    profiles_path = tmp_path / "profiles.jsonl"
    results_path = tmp_path / "results.jsonl"
    write_jsonl(profiles_path, profiles)

    write_jsonl(
        results_path,
        [
            {"id": "app_0001", "attempt": 1, "provider": "p1", "model": "m1", "status": "verified", "reasons": [], "raw": "", "text": "", "spans": [], "ts": "t"},
            {"id": "app_0002", "attempt": 4, "provider": None, "model": None, "status": "failed_final", "reasons": ["x"], "raw": "", "text": "", "spans": [], "ts": "t"},
        ],
    )

    called_for: list[str] = []

    def caller(spec: ProviderSpec, sys: str, usr: str) -> str:
        for p in profiles:
            if p["experience"][0]["employer"] in usr:
                called_for.append(p["id"])
                return _valid_reply(p)
        raise AssertionError("unknown profile")

    summary = generate_resumes(
        profiles_path, results_path, _pool(tmp_path, caller), retry_failed=True
    )
    assert called_for == ["app_0002"]
    assert summary.skipped == 1
    assert summary.attempted == 1
    assert summary.verified == 1


def test_stops_cleanly_when_all_providers_exhausted(tmp_path):
    profiles = _profiles(3)
    profiles_path = tmp_path / "profiles.jsonl"
    results_path = tmp_path / "results.jsonl"
    write_jsonl(profiles_path, profiles)

    def caller(spec: ProviderSpec, sys: str, usr: str) -> str:
        if "Hotel 1 Suites" in usr:
            return _valid_reply(profiles[0])
        raise QuotaExhausted("daily quota used")

    summary = generate_resumes(profiles_path, results_path, _pool(tmp_path, caller))
    assert summary.stopped_early is True
    assert summary.verified == 1
    assert summary.failed_final == 0
    rows = read_jsonl(results_path)
    assert rows[0]["id"] == "app_0001"
    assert rows[0]["status"] == "verified"
    assert [r["id"] for r in rows[1:]] == ["app_0002", "app_0002", "app_0002"]
    assert {r["status"] for r in rows[1:]} == {"error"}


def test_truncated_last_line_in_results_is_ignored(tmp_path):
    profiles = _profiles(3)
    profiles_path = tmp_path / "profiles.jsonl"
    results_path = tmp_path / "results.jsonl"
    write_jsonl(profiles_path, profiles)

    write_jsonl(
        results_path,
        [
            {"id": "app_0001", "attempt": 1, "provider": "p1", "model": "m1", "status": "verified", "reasons": [], "raw": "", "text": "", "spans": [], "ts": "t"}
        ],
    )
    with results_path.open("a", encoding="utf-8", newline="\n") as fh:
        fh.write('{"id": "app_0002", "attempt": 1, "br')

    by_employer = {p["experience"][0]["employer"]: p for p in profiles}

    def caller(s, sy, u):
        for employer, profile in by_employer.items():
            if employer in u:
                return _valid_reply(profile)
        raise AssertionError("unknown profile")

    summary = generate_resumes(
        profiles_path,
        results_path,
        _pool(tmp_path, caller),
    )
    assert summary.skipped == 1
    assert summary.verified == 2
    rows = read_jsonl(results_path)
    assert [r["id"] for r in rows] == ["app_0001", "app_0002", "app_0003"]
    table = summarize(results_path)
    assert table["p1/m1"]["verified"] == 3


def test_three_workers_process_each_id_once(tmp_path):
    profiles = _profiles(9)
    profiles_path = tmp_path / "profiles.jsonl"
    results_path = tmp_path / "results.jsonl"
    write_jsonl(profiles_path, profiles)

    by_employer = {p["experience"][0]["employer"]: p for p in profiles}
    lock = threading.Lock()
    seen: list[str] = []

    def caller(spec: ProviderSpec, sys: str, usr: str) -> str:
        for employer, profile in by_employer.items():
            if employer in usr:
                with lock:
                    seen.append(profile["id"])
                return _valid_reply(profile)
        raise AssertionError("unknown profile")

    summary = generate_resumes(
        profiles_path, results_path, _pool(tmp_path, caller), workers=3
    )
    assert summary.attempted == 9
    assert summary.verified == 9
    assert sorted(seen) == [p["id"] for p in profiles]
    assert len(read_jsonl(results_path)) == 9


def test_rotate_start_uses_every_provider_first_at_least_once(tmp_path):
    profiles = _profiles(6)
    profiles_path = tmp_path / "profiles.jsonl"
    results_path = tmp_path / "results.jsonl"
    write_jsonl(profiles_path, profiles)

    by_employer = {p["experience"][0]["employer"]: p for p in profiles}

    def caller(spec: ProviderSpec, sys: str, usr: str) -> str:
        for employer, profile in by_employer.items():
            if employer in usr:
                return _valid_reply(profile)
        raise AssertionError("unknown profile")

    summary = generate_resumes(
        profiles_path, results_path, _pool(tmp_path, caller), rotate_start=True
    )
    assert summary.verified == 6
    providers_used = {r["provider"] for r in read_jsonl(results_path)}
    assert providers_used == {"p1", "p2", "p3"}


def test_summary_reports_rejection_rate_per_model(tmp_path):
    results_path = tmp_path / "results.jsonl"
    write_jsonl(
        results_path,
        [
            {"id": "1", "attempt": 1, "provider": "p1", "model": "m1", "status": "verified"},
            {"id": "2", "attempt": 1, "provider": "p1", "model": "m1", "status": "rejected"},
            {"id": "3", "attempt": 1, "provider": "p1", "model": "m1", "status": "rejected"},
            {"id": "4", "attempt": 1, "provider": "p2", "model": "m2", "status": "verified"},
            {"id": "5", "attempt": 1, "provider": "p2", "model": "m2", "status": "error"},
            {"id": "5", "attempt": 4, "provider": None, "model": None, "status": "failed_final"},
        ],
    )

    table = summarize(results_path)
    assert table["p1/m1"]["attempts"] == 3
    assert table["p1/m1"]["verified"] == 1
    assert table["p1/m1"]["rejected"] == 2
    assert table["p1/m1"]["errors"] == 0
    assert table["p1/m1"]["rejection_rate"] == pytest.approx(2 / 3)

    assert table["p2/m2"]["attempts"] == 2
    assert table["p2/m2"]["verified"] == 1
    assert table["p2/m2"]["rejected"] == 0
    assert table["p2/m2"]["errors"] == 1
    assert table["p2/m2"]["rejection_rate"] == pytest.approx(0.0)


def test_bad_request_records_error_attributed_to_provider_and_recovers(tmp_path):
    profiles = _profiles(1)
    profiles_path = tmp_path / "profiles.jsonl"
    results_path = tmp_path / "results.jsonl"
    write_jsonl(profiles_path, profiles)

    calls = 0

    def caller(spec: ProviderSpec, sys: str, usr: str) -> str:
        nonlocal calls
        calls += 1
        if calls == 1:
            raise BadRequest("safety refusal")
        return _valid_reply(profiles[0])

    summary = generate_resumes(profiles_path, results_path, _pool(tmp_path, caller))
    assert summary.verified == 1
    rows = read_jsonl(results_path)
    assert [(r["provider"], r["model"], r["status"]) for r in rows] == [
        ("p1", "m1", "error"),
        ("p1", "m1", "verified"),
    ]


def test_main_cli_runs_with_limit_and_prints_summary(tmp_path, monkeypatch, capsys):
    profiles = _profiles(2)
    profiles_path = tmp_path / "profiles.jsonl"
    results_path = tmp_path / "results.jsonl"
    providers_path = tmp_path / "providers.json"
    write_jsonl(profiles_path, profiles)
    providers_path.write_text(
        json.dumps(
            {
                "providers": [
                    {
                        "name": "p1",
                        "base_url": "https://p1.example/v1",
                        "model": "m1",
                        "api_key_env": "TEST_P1_KEY",
                        "min_gap_seconds": 0,
                    }
                ]
            }
        ),
        encoding="utf-8",
    )

    monkeypatch.setenv("TEST_P1_KEY", "dummy-key-never-printed")
    monkeypatch.setattr(
        "training.synthetic.generate_resumes.call_openai_compat",
        lambda spec, api_key, sys, usr: _valid_reply(profiles[0]),
    )

    exit_code = main(
        [
            "--profiles",
            str(profiles_path),
            "--results",
            str(results_path),
            "--providers",
            str(providers_path),
            "--limit",
            "1",
        ]
    )
    assert exit_code == 0
    out = capsys.readouterr().out
    assert "p1/m1" in out
    assert "dummy-key-never-printed" not in out
    assert len(read_jsonl(results_path)) == 1


def test_main_prints_summary_then_provider_states_when_it_stops_early(
    tmp_path, monkeypatch, capsys
):
    monkeypatch.chdir(tmp_path)
    profiles = _profiles(2)
    profiles_path = tmp_path / "profiles.jsonl"
    results_path = tmp_path / "results.jsonl"
    providers_path = tmp_path / "providers.json"
    write_jsonl(profiles_path, profiles)
    providers_path.write_text(
        json.dumps(
            {
                "providers": [
                    {
                        "name": "p1",
                        "base_url": "https://p1.example/v1",
                        "model": "m1",
                        "api_key_env": "TEST_P1_KEY",
                        "min_gap_seconds": 0,
                    }
                ]
            }
        ),
        encoding="utf-8",
    )
    monkeypatch.setenv("TEST_P1_KEY", "dummy-key")

    def caller(spec, api_key, sys, usr):
        raise QuotaExhausted("daily quota used")

    monkeypatch.setattr(
        "training.synthetic.generate_resumes.call_openai_compat", caller
    )

    exit_code = main(
        [
            "--profiles",
            str(profiles_path),
            "--results",
            str(results_path),
            "--providers",
            str(providers_path),
        ]
    )
    assert exit_code == 0
    out = capsys.readouterr().out
    assert "Run complete:" in out
    assert "Provider state:" in out
    assert out.index("Run complete:") < out.index("Provider state:")
    assert "p1" in out.split("Provider state:")[1]
    assert "out_today" in out


def _model_sections_without_contact(profile: dict) -> list[dict]:
    return [
        section
        for section in clean_sections(profile)
        if section["heading"] != "Contact"
    ]


def test_script_inserts_unusual_personal_details_when_model_omits_contact(tmp_path):
    profile = make_profile(id="app_0099")
    profile["person"] = {
        **profile["person"],
        "full_name": "Osorio, Patricia O.",
        "email": "patriciaosorio345@@example.com",
        "phone": "0982-555-13769",
    }
    profile["experience"][0]["start"] = "04/2025"
    profile["experience"][0]["end"] = "10/2026"
    profile["style"]["section_names"]["personal_details"] = "Personal Details"

    profiles_path = tmp_path / "profiles.jsonl"
    results_path = tmp_path / "results.jsonl"
    write_jsonl(profiles_path, [profile])

    reply = json.dumps(
        {"sections": _model_sections_without_contact(profile)},
        ensure_ascii=False,
    )
    summary = generate_resumes(
        profiles_path,
        results_path,
        _pool(tmp_path, lambda spec, sys, usr: reply),
    )

    assert summary.verified == 1
    rows = read_jsonl(results_path)
    assert len(rows) == 1
    row = rows[0]
    assert row["status"] == "verified"
    assert "Full Name: Osorio, Patricia O." in row["text"]
    assert "Email: patriciaosorio345@@example.com" in row["text"]
    assert "Phone: 0982-555-13769" in row["text"]
    person_spans = [s for s in row["spans"] if s["label"] == "PERSON"]
    assert [s["text"] for s in person_spans] == ["Osorio, Patricia O."]


def test_script_inserts_contact_section_when_personal_details_disabled(tmp_path):
    profile = make_profile(id="app_0100")
    profile["person"] = {
        **profile["person"],
        "full_name": "Galang, Rafael D.",
        "email": "rafaelgalang279@example.com",
        "phone": "0936-555-9909",
    }
    profile["style"]["include_personal_details"] = False

    profiles_path = tmp_path / "profiles.jsonl"
    results_path = tmp_path / "results.jsonl"
    write_jsonl(profiles_path, [profile])

    reply = json.dumps(
        {"sections": _model_sections_without_contact(profile)},
        ensure_ascii=False,
    )
    summary = generate_resumes(
        profiles_path,
        results_path,
        _pool(tmp_path, lambda spec, sys, usr: reply),
    )

    assert summary.verified == 1
    row = read_jsonl(results_path)[0]
    assert row["status"] == "verified"
    assert row["text"].startswith(
        "Contact\nFull Name: Galang, Rafael D.\nEmail: rafaelgalang279@example.com\nPhone: 0936-555-9909"
    )
    assert [s["text"] for s in row["spans"] if s["label"] == "PERSON"] == ["Galang, Rafael D."]


def test_verifier_stays_strict_on_reformatted_dates_skill_descriptions_and_fixed_emails(
    tmp_path,
):
    profile = make_profile(id="app_0101")
    profile["person"]["email"] = "patriciaosorio345@@example.com"
    profile["experience"][0]["start"] = "04/2025"

    bad_sections = _model_sections_without_contact(profile)
    for section in bad_sections:
        if section["heading"] == "Work Experience":
            section["lines"] = [
                "April 2025" if line == "04/2025" else line
                for line in section["lines"]
            ]
        elif section["heading"] == "Skills":
            section["lines"].append("Front Office Operations (front desk operations)")
        elif section["heading"] == "Personal Information":
            section["lines"].append("Email: patriciaosorio345@example.com")

    profiles_path = tmp_path / "profiles.jsonl"
    results_path = tmp_path / "results.jsonl"
    write_jsonl(profiles_path, [profile])

    reply = json.dumps({"sections": bad_sections}, ensure_ascii=False)
    summary = generate_resumes(
        profiles_path,
        results_path,
        _pool(tmp_path, lambda spec, sys, usr: reply),
        max_attempts=1,
    )

    assert summary.failed_final == 1
    rejected = read_jsonl(results_path)[0]
    assert rejected["status"] == "rejected"
    assert "missing_fact:04/2025" in rejected["reasons"]
    assert "invented_email:patriciaosorio345@example.com" in rejected["reasons"]
    assert "invented_skill:Front Office Operations (front desk operations)" in rejected["reasons"]


def test_regenerate_ids_reprocesses_verified_ids_and_keeps_old_rows(tmp_path):
    profiles = _profiles(2)
    profiles_path = tmp_path / "profiles.jsonl"
    results_path = tmp_path / "results.jsonl"
    write_jsonl(profiles_path, profiles)

    old_row = {
        "id": "app_0001",
        "attempt": 1,
        "provider": "p1",
        "model": "m1",
        "status": "verified",
        "reasons": [],
        "raw": "",
        "text": "old text",
        "spans": [],
        "ts": "t",
    }
    other_row = {**old_row, "id": "app_0002", "text": "other text"}
    write_jsonl(results_path, [old_row, other_row])

    pool = _pool(tmp_path, lambda spec, sys, usr: _valid_reply(profiles[0]))
    summary = generate_resumes(
        profiles_path, results_path, pool, regenerate_ids={"app_0001"}
    )

    assert summary.verified == 1
    assert summary.skipped == 1
    rows = read_jsonl(results_path)
    assert [row["id"] for row in rows] == ["app_0001", "app_0002", "app_0001"]
    assert rows[0]["text"] == "old text"
    assert rows[2]["status"] == "verified"
    assert "Applicant 1 Santos" in rows[2]["text"]


def test_regenerate_ids_rejects_unknown_ids(tmp_path):
    profiles = _profiles(1)
    profiles_path = tmp_path / "profiles.jsonl"
    results_path = tmp_path / "results.jsonl"
    write_jsonl(profiles_path, profiles)

    pool = _pool(tmp_path, lambda spec, sys, usr: _valid_reply(profiles[0]))
    with pytest.raises(ValueError, match="unknown ids"):
        generate_resumes(
            profiles_path, results_path, pool, regenerate_ids={"app_9999"}
        )


def test_provider_errors_do_not_consume_attempts(tmp_path, capsys):
    profiles = _profiles(1)
    profiles_path = tmp_path / "profiles.jsonl"
    results_path = tmp_path / "results.jsonl"
    write_jsonl(profiles_path, profiles)

    calls = 0

    def caller(spec: ProviderSpec, sys: str, usr: str) -> str:
        nonlocal calls
        calls += 1
        if calls <= 2:
            raise BadRequest("HTTP 400 bad request: malformed prompt")
        return _valid_reply(profiles[0])

    summary = generate_resumes(profiles_path, results_path, _pool(tmp_path, caller))

    assert summary.verified == 1
    assert summary.failed_final == 0
    rows = read_jsonl(results_path)
    assert [row["status"] for row in rows] == ["error", "error", "verified"]
    assert rows[-1]["attempt"] == 1
    out = capsys.readouterr().out
    assert "error: http 400 bad request" in out


def test_five_consecutive_provider_errors_stop_the_run(tmp_path, capsys):
    profiles = _profiles(1)
    profiles_path = tmp_path / "profiles.jsonl"
    results_path = tmp_path / "results.jsonl"
    write_jsonl(profiles_path, profiles)

    def caller(spec: ProviderSpec, sys: str, usr: str) -> str:
        raise BadRequest("HTTP 400 bad request: nope")

    summary = generate_resumes(profiles_path, results_path, _pool(tmp_path, caller))

    assert summary.stopped_early is True
    assert summary.failed_final == 0
    assert summary.verified == 0
    rows = read_jsonl(results_path)
    assert len(rows) == 5
    assert all(row["status"] == "error" for row in rows)
    assert "Stopping: 5 provider errors" in capsys.readouterr().out


def test_rejection_resets_the_error_streak(tmp_path):
    profiles = _profiles(1)
    profiles_path = tmp_path / "profiles.jsonl"
    results_path = tmp_path / "results.jsonl"
    write_jsonl(profiles_path, profiles)

    calls = 0

    def caller(spec: ProviderSpec, sys: str, usr: str) -> str:
        nonlocal calls
        calls += 1
        if calls <= 4:
            raise BadRequest("HTTP 400 bad request: nope")
        if calls == 5:
            return "not json at all"
        if calls <= 9:
            raise BadRequest("HTTP 400 bad request: nope")
        return _valid_reply(profiles[0])

    summary = generate_resumes(profiles_path, results_path, _pool(tmp_path, caller))

    assert summary.verified == 1
    assert summary.stopped_early is False
    statuses = [row["status"] for row in read_jsonl(results_path)]
    assert statuses.count("error") == 8
    assert statuses.count("rejected") == 1


def test_restricted_message_disables_provider_and_records_state(tmp_path, capsys):
    profiles = _profiles(1)
    profiles_path = tmp_path / "profiles.jsonl"
    results_path = tmp_path / "results.jsonl"
    write_jsonl(profiles_path, profiles)

    def caller(spec: ProviderSpec, sys: str, usr: str) -> str:
        if spec.name == "p1":
            raise BadRequest("HTTP 403 bad request: account suspended")
        return _valid_reply(profiles[0])

    pool = _pool(tmp_path, caller)
    summary = generate_resumes(profiles_path, results_path, pool)

    assert summary.verified == 1
    assert pool.status()["p1"] == "disabled"
    rows = read_jsonl(results_path)
    assert [(row["provider"], row["status"]) for row in rows] == [
        ("p1", "error"),
        ("p2", "verified"),
    ]
    state = json.loads((tmp_path / "provider_state.json").read_text(encoding="utf-8"))
    assert state["disabled"]["p1"].startswith("disabled:")
    assert "suspended" in state["disabled"]["p1"]
    assert "Disabled provider 'p1'" in capsys.readouterr().out


def test_retry_prompt_lists_missing_facts_and_forbidden_words(tmp_path):
    profiles = _profiles(1)
    profiles_path = tmp_path / "profiles.jsonl"
    results_path = tmp_path / "results.jsonl"
    write_jsonl(profiles_path, profiles)

    seen: list[str] = []

    def caller(spec: ProviderSpec, sys: str, usr: str) -> str:
        seen.append(usr)
        if len(seen) == 1:
            return json.dumps(
                {"sections": [{"heading": "Summary", "lines": ["Level bachelors"]}]}
            )
        return _valid_reply(profiles[0])

    summary = generate_resumes(profiles_path, results_path, _pool(tmp_path, caller))

    assert summary.verified == 1
    assert "Your previous reply was rejected." not in seen[0]
    assert "Your previous reply was rejected." in seen[1]
    assert profiles[0]["education"][0]["degree"] in seen[1]
    assert "bachelors" in seen[1]
    assert "Do not use the forbidden words." in seen[1]

    rows = read_jsonl(results_path)
    assert [(row["status"], row["attempt"]) for row in rows] == [
        ("rejected", 1),
        ("verified", 2),
    ]
