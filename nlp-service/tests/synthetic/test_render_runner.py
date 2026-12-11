"""Tests for the output writer, manifest, and runner CLI."""
from __future__ import annotations

import json
from pathlib import Path

import pytest

from training.synthetic.render import output
from training.synthetic.render.fonts import find_fonts
from training.synthetic.render_resumes import format_summary, main, summary_counts

SECTION_NAMES = {
    "experience": "Work Experience",
    "education": "Education",
    "skills": "Skills",
    "certifications": "Certifications",
    "personal_details": "Personal Information",
}

SECTIONS = [
    {"heading": "Personal Information", "lines": ["Makati", "Single"]},
    {"heading": "Work Experience", "lines": ["Front Desk Associate", "Azure Palm Suites"]},
    {"heading": "Skills", "lines": ["front desk operations"]},
]

PROFILE = {
    "id": "app_0001",
    "person": {
        "full_name": "Maria Cristina D. Villanueva",
        "email": "maria.villanueva@example.com",
        "phone": "0917-555-1234",
    },
    "style": {
        "include_personal_details": True,
        "section_names": SECTION_NAMES,
    },
}


def _rendering(layout: str, file_format: str, extension: str, quality: str = "mild") -> dict:
    return {
        "split": "train",
        "layout": layout,
        "file_format": file_format,
        "file_extension": extension,
        "quality_level": quality,
    }


def _write_jsonl(path: Path, rows: list[dict]) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="\n") as fh:
        for row in rows:
            fh.write(json.dumps(row, ensure_ascii=False))
            fh.write("\n")
    return path


def _fixtures(tmp_path: Path, plans: dict[str, dict]) -> dict[str, Path]:
    from training.synthetic.generate_resumes import insert_personal_details
    from training.synthetic.reply import flatten

    results: list[dict] = []
    ground_truth: list[dict] = []
    profiles: list[dict] = []
    for pid, rendering in plans.items():
        profile = {**PROFILE, "id": pid}
        text = flatten(insert_personal_details(profile, SECTIONS))
        results.append(
            {
                "id": pid,
                "attempt": 1,
                "status": "verified",
                "raw": json.dumps({"sections": SECTIONS}),
                "text": text,
            }
        )
        ground_truth.append({"id": pid, "rendering": rendering})
        profiles.append(profile)

    data = tmp_path / "data"
    return {
        "results": _write_jsonl(data / "results.jsonl", results),
        "ground_truth": _write_jsonl(data / "ground_truth.jsonl", ground_truth),
        "profiles": _write_jsonl(data / "profiles.jsonl", profiles),
        "out_dir": tmp_path / "files",
        "manifest": tmp_path / "render_manifest.jsonl",
    }


def _argv(paths: dict[str, Path], *extra: str) -> list[str]:
    return [
        "--results", str(paths["results"]),
        "--ground-truth", str(paths["ground_truth"]),
        "--profiles", str(paths["profiles"]),
        "--out-dir", str(paths["out_dir"]),
        "--manifest", str(paths["manifest"]),
        *extra,
    ]


def _records(paths: dict[str, Path]) -> list[dict]:
    if not paths["manifest"].exists():
        return []
    rows: list[dict] = []
    for line in paths["manifest"].read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        try:
            rows.append(json.loads(line))
        except ValueError:
            continue
    return rows


def _jobs(paths: dict[str, Path], ids=None):
    from training.synthetic.render.jobs import load_render_jobs

    return load_render_jobs(paths["results"], paths["ground_truth"], paths["profiles"], ids=ids)


@pytest.mark.parametrize(
    "layout,file_format,extension",
    [
        ("single_column", "native_pdf", "pdf"),
        ("single_column", "docx", "docx"),
        ("docx_textboxes", "docx", "docx"),
        ("single_column", "scanned_pdf", "pdf"),
        ("single_column", "phone_photo", "jpg"),
        ("single_column", "phone_photo", "png"),
    ],
)
def test_each_format_writes_a_file_with_the_planned_extension(
    tmp_path: Path, layout: str, file_format: str, extension: str
) -> None:
    paths = _fixtures(tmp_path, {"app_0001": _rendering(layout, file_format, extension)})
    job = _jobs(paths)[0]
    sans, serif = find_fonts()

    record = output.render_one(job, 20261201, paths["out_dir"], sans, serif)

    assert record["status"] == "ok", record
    target = paths["out_dir"] / f"app_0001.{extension}"
    assert target.is_file() and target.stat().st_size > 0
    assert record["path"] == f"app_0001.{extension}"
    assert record["file_extension"] == extension


def test_manifest_record_has_all_keys_and_relative_path(tmp_path: Path) -> None:
    paths = _fixtures(tmp_path, {"app_0001": _rendering("single_column", "native_pdf", "pdf")})
    job = _jobs(paths)[0]
    sans, serif = find_fonts()

    record = output.render_one(job, 20261201, paths["out_dir"], sans, serif)

    expected = {
        "id", "status", "path", "split", "layout", "file_format", "file_extension",
        "quality_level", "pages", "bytes", "effects", "theme", "fact_check",
        "missing_strings", "error", "ts",
    }
    assert set(record) == expected
    assert Path(record["path"]).is_absolute() is False
    assert set(record["theme"]) == {"sans", "serif", "body_font", "base_pt", "accent_hex"}
    assert record["fact_check"] == "ok"


def test_same_seed_gives_same_manifest_effects_and_theme(tmp_path: Path) -> None:
    paths = _fixtures(tmp_path, {"app_0001": _rendering("single_column", "scanned_pdf", "pdf")})
    job = _jobs(paths)[0]
    sans, serif = find_fonts()

    first = output.render_one(job, 20261201, paths["out_dir"], sans, serif)
    second = output.render_one(job, 20261201, tmp_path / "other", sans, serif)

    assert first["effects"] == second["effects"]
    assert first["theme"] == second["theme"]
    assert first["bytes"] == second["bytes"]


def test_fact_check_failure_writes_no_file_and_records_missing_strings(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    paths = _fixtures(tmp_path, {"app_0001": _rendering("single_column", "native_pdf", "pdf")})
    job = _jobs(paths)[0]
    sans, serif = find_fonts()
    monkeypatch.setattr(output, "check_clean_render", lambda data, ext, job: ["Lost line"])

    record = output.render_one(job, 20261201, paths["out_dir"], sans, serif)

    assert record["status"] == "fact_check_failed"
    assert record["missing_strings"] == ["Lost line"]
    assert record["fact_check"] == "failed"
    assert record["path"] is None
    assert not any(paths["out_dir"].glob("app_0001*"))


def test_heic_without_pillow_heif_is_skipped_not_crashed(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    paths = _fixtures(tmp_path, {"app_0001": _rendering("single_column", "phone_photo", "heic")})
    job = _jobs(paths)[0]
    sans, serif = find_fonts()

    def boom():
        raise ImportError("no pillow_heif")

    monkeypatch.setattr("training.synthetic.render.degrade._pillow_heif", boom)

    record = output.render_one(job, 20261201, paths["out_dir"], sans, serif)

    assert record["status"] == "skipped_heic_unavailable"
    assert record["path"] is None


def test_docx_textboxes_with_non_docx_format_is_an_error(tmp_path: Path) -> None:
    paths = _fixtures(tmp_path, {"app_0001": _rendering("docx_textboxes", "native_pdf", "pdf")})
    job = _jobs(paths)[0]
    sans, serif = find_fonts()

    record = output.render_one(job, 20261201, paths["out_dir"], sans, serif)

    assert record["status"] == "error"
    assert record["error"]


def test_killed_run_leaves_no_final_named_partial_file(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    paths = _fixtures(tmp_path, {"app_0001": _rendering("single_column", "native_pdf", "pdf")})
    job = _jobs(paths)[0]
    sans, serif = find_fonts()

    def boom(src, dst):
        raise OSError("disk full")

    monkeypatch.setattr(output.os, "replace", boom)

    record = output.render_one(job, 20261201, paths["out_dir"], sans, serif)

    assert record["status"] == "error"
    assert not any(paths["out_dir"].glob("app_0001*"))


def test_rerun_skips_ok_ids_and_retry_failed_retries_failed_ones(tmp_path: Path) -> None:
    paths = _fixtures(
        tmp_path,
        {
            "app_0001": _rendering("single_column", "native_pdf", "pdf"),
            "app_0002": _rendering("nope", "native_pdf", "pdf"),
        },
    )

    assert main(_argv(paths, "--limit", "5")) == 0
    first = {record["id"]: record for record in _records(paths)}
    assert first["app_0001"]["status"] == "ok"
    assert first["app_0002"]["status"] == "error"

    assert main(_argv(paths)) == 0
    after_skip = _records(paths)
    assert len(after_skip) == 2

    assert main(_argv(paths, "--retry-failed")) == 0
    after_retry = _records(paths)
    assert len(after_retry) == 3
    assert [record["id"] for record in after_retry[2:]] == ["app_0002"]


def test_half_written_last_manifest_line_is_ignored(tmp_path: Path) -> None:
    paths = _fixtures(
        tmp_path,
        {
            "app_0001": _rendering("single_column", "native_pdf", "pdf"),
            "app_0002": _rendering("single_column", "native_pdf", "pdf"),
        },
    )
    paths["out_dir"].mkdir(parents=True, exist_ok=True)
    target = paths["out_dir"] / "app_0001.pdf"
    target.write_bytes(b"%PDF-1.4 done")
    paths["manifest"].write_text(
        json.dumps({"id": "app_0001", "status": "ok", "path": "app_0001.pdf"}) + "\n"
        + '{"id": "app_0002", "status": "o',
        encoding="utf-8",
    )

    assert main(_argv(paths)) == 0

    assert target.read_bytes() == b"%PDF-1.4 done"
    records = _records(paths)
    assert [record["id"] for record in records] == ["app_0001", "app_0002"]
    assert records[1]["status"] == "ok"


def test_one_error_does_not_stop_the_run(tmp_path: Path) -> None:
    paths = _fixtures(
        tmp_path,
        {
            "app_0001": _rendering("nope", "native_pdf", "pdf"),
            "app_0002": _rendering("single_column", "native_pdf", "pdf"),
        },
    )

    assert main(_argv(paths)) == 0

    statuses = {record["id"]: record["status"] for record in _records(paths)}
    assert statuses["app_0001"] == "error"
    assert statuses["app_0002"] == "ok"


def test_summary_table_counts_match_manifest(tmp_path: Path) -> None:
    paths = _fixtures(
        tmp_path,
        {
            "app_0001": _rendering("single_column", "native_pdf", "pdf"),
            "app_0002": _rendering("nope", "native_pdf", "pdf"),
        },
    )
    assert main(_argv(paths)) == 0
    records = _records(paths)

    counts = summary_counts(records)

    assert counts["file_format"]["native_pdf"]["ok"] == 1
    assert counts["file_format"]["native_pdf"]["error"] == 1
    assert counts["layout"]["single_column"]["ok"] == 1
    assert counts["quality_level"]["mild"]["ok"] == 1
    assert "file_format" in format_summary(counts)


def test_ids_option_limits_the_run(tmp_path: Path) -> None:
    paths = _fixtures(
        tmp_path,
        {
            "app_0001": _rendering("single_column", "native_pdf", "pdf"),
            "app_0002": _rendering("single_column", "native_pdf", "pdf"),
        },
    )

    assert main(_argv(paths, "--ids", "app_0002")) == 0

    assert [record["id"] for record in _records(paths)] == ["app_0002"]


def test_overwrite_rerenders_an_ok_id(tmp_path: Path) -> None:
    paths = _fixtures(tmp_path, {"app_0001": _rendering("single_column", "native_pdf", "pdf")})

    assert main(_argv(paths)) == 0
    assert len(_records(paths)) == 1
    assert main(_argv(paths)) == 0
    assert len(_records(paths)) == 1

    assert main(_argv(paths, "--ids", "app_0001", "--overwrite")) == 0

    records = _records(paths)
    assert len(records) == 2
    assert records[-1]["id"] == "app_0001"
    assert records[-1]["status"] == "ok"
