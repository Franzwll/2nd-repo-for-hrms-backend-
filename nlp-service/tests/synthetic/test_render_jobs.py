"""Tests for the render job loader."""
from __future__ import annotations

import json
import random
from pathlib import Path

import pytest

from training.synthetic.render.jobs import (
    RenderJob,
    RenderPlan,
    Section,
    load_render_jobs,
    rng_for,
)

PROFILE = {
    "id": "app_0001",
    "person": {
        "full_name": "Maria Cristina D. Villanueva",
        "email": "maria.villanueva@example.com",
        "phone": "0917-555-1234",
    },
    "style": {
        "include_personal_details": True,
        "section_names": {
            "experience": "Work Experience",
            "education": "Education",
            "skills": "Skills",
            "certifications": "Licenses & Certifications",
            "personal_details": "Personal Information",
        },
    },
}

SECTIONS = [
    {"heading": "Personal Information", "lines": ["Makati", "Single"]},
    {"heading": "Work Experience", "lines": ["Front Desk Associate", "Azure Palm Suites"]},
    {"heading": "Skills", "lines": ["front desk operations", "guest engagement"]},
]

RENDERING = {
    "split": "train",
    "layout": "two_column_sidebar",
    "file_format": "scanned_pdf",
    "file_extension": "pdf",
    "quality_level": "medium",
}


def _norm(text: str) -> str:
    return " ".join(text.split())


def _sections_text(sections) -> str:
    parts: list[str] = []
    for section in sections:
        parts.append(section.heading)
        parts.extend(section.lines)
    return " ".join(parts)


def _raw(sections: list[dict] | None = None) -> str:
    return json.dumps({"sections": sections if sections is not None else SECTIONS})


def _verified_row(pid: str, text: str, sections: list[dict] | None = None) -> dict:
    return {
        "id": pid,
        "attempt": 1,
        "status": "verified",
        "raw": _raw(sections),
        "text": text,
        "reasons": [],
        "spans": [],
    }


def _write_jsonl(path: Path, rows: list[dict]) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="\n") as fh:
        for row in rows:
            fh.write(json.dumps(row, ensure_ascii=False))
            fh.write("\n")
    return path


def _fixtures(
    tmp_path: Path,
    *,
    results: list[dict],
    profiles: list[dict] | None = None,
    ground_truth: list[dict] | None = None,
) -> tuple[Path, Path, Path]:
    gt = ground_truth
    if gt is None:
        gt = [{"id": "app_0001", "rendering": dict(RENDERING)}]
    pr = profiles
    if pr is None:
        pr = [PROFILE]
    return (
        _write_jsonl(tmp_path / "results.jsonl", results),
        _write_jsonl(tmp_path / "ground_truth.jsonl", gt),
        _write_jsonl(tmp_path / "profiles.jsonl", pr),
    )


def _expected_text() -> str:
    from training.synthetic.generate_resumes import insert_personal_details
    from training.synthetic.reply import flatten

    return flatten(insert_personal_details(PROFILE, SECTIONS))


def test_sections_flatten_to_recorded_text(tmp_path: Path) -> None:
    results, gt, profiles = _fixtures(
        tmp_path, results=[_verified_row("app_0001", _expected_text())]
    )

    jobs = load_render_jobs(results, gt, profiles)

    assert len(jobs) == 1
    job = jobs[0]
    assert isinstance(job, RenderJob)
    assert all(isinstance(section, Section) for section in job.sections)
    assert _norm(_sections_text(job.sections)) == _norm(job.text)


def test_only_verified_ids_are_loaded(tmp_path: Path) -> None:
    rows = [
        _verified_row("app_0001", _expected_text()),
        {**_verified_row("app_0002", "x"), "status": "rejected"},
        {**_verified_row("app_0003", "y"), "status": "failed_final"},
    ]
    gt = [
        {"id": pid, "rendering": dict(RENDERING)}
        for pid in ("app_0001", "app_0002", "app_0003")
    ]
    profiles = [{**PROFILE, "id": pid} for pid in ("app_0001", "app_0002", "app_0003")]
    results, gt_path, profiles_path = _fixtures(
        tmp_path, results=rows, ground_truth=gt, profiles=profiles
    )

    jobs = load_render_jobs(results, gt_path, profiles_path)

    assert [job.id for job in jobs] == ["app_0001"]


def test_last_verified_record_wins(tmp_path: Path) -> None:
    first = _verified_row("app_0001", "first text")
    second = _verified_row(
        "app_0001",
        "second text",
        [
            {"heading": "Personal Information", "lines": ["Makati"]},
            {"heading": "Skills", "lines": ["second text"]},
        ],
    )
    results, gt, profiles = _fixtures(tmp_path, results=[first, second])

    jobs = load_render_jobs(results, gt, profiles)

    assert len(jobs) == 1
    assert jobs[0].text == "second text"
    assert "second text" in _sections_text(jobs[0].sections)


def test_ids_filter(tmp_path: Path) -> None:
    rows = [_verified_row("app_0001", "a"), _verified_row("app_0002", "b")]
    gt = [{"id": pid, "rendering": dict(RENDERING)} for pid in ("app_0001", "app_0002")]
    profiles = [{**PROFILE, "id": pid} for pid in ("app_0001", "app_0002")]
    results, gt_path, profiles_path = _fixtures(
        tmp_path, results=rows, ground_truth=gt, profiles=profiles
    )

    jobs = load_render_jobs(results, gt_path, profiles_path, ids=["app_0002"])

    assert [job.id for job in jobs] == ["app_0002"]


def test_missing_ground_truth_or_profile_is_skipped(tmp_path: Path) -> None:
    rows = [_verified_row(pid, "text") for pid in ("app_0001", "app_0002", "app_0003")]
    # app_0002 has no ground truth, app_0003 has no profile.
    gt = [{"id": "app_0001", "rendering": dict(RENDERING)}]
    profiles = [{**PROFILE, "id": "app_0001"}]
    results, gt_path, profiles_path = _fixtures(
        tmp_path, results=rows, ground_truth=gt, profiles=profiles
    )

    jobs = load_render_jobs(results, gt_path, profiles_path)

    assert [job.id for job in jobs] == ["app_0001"]


def test_corrupt_last_line_is_skipped(tmp_path: Path) -> None:
    results, gt, profiles = _fixtures(
        tmp_path, results=[_verified_row("app_0001", _expected_text())]
    )
    with results.open("a", encoding="utf-8", newline="\n") as fh:
        fh.write('{"id": "app_0001", "status": "veri')

    jobs = load_render_jobs(results, gt, profiles)

    assert [job.id for job in jobs] == ["app_0001"]


def test_plan_fields_come_from_ground_truth_rendering(tmp_path: Path) -> None:
    results, gt, profiles = _fixtures(
        tmp_path, results=[_verified_row("app_0001", _expected_text())]
    )

    job = load_render_jobs(results, gt, profiles)[0]

    assert job.plan == RenderPlan(
        split="train",
        layout="two_column_sidebar",
        file_format="scanned_pdf",
        file_extension="pdf",
        quality_level="medium",
    )


def test_rng_for_is_stable_and_purpose_specific() -> None:
    first = rng_for(20261201, "app_0001", "theme")
    again = rng_for(20261201, "app_0001", "theme")
    other_purpose = rng_for(20261201, "app_0001", "scan")

    assert isinstance(first, random.Random)
    assert first.random() == again.random()
    assert rng_for(20261201, "app_0001", "theme").random() != other_purpose.random()
