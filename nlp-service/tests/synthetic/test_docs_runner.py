"""Tests for the supporting-document runner and manifest."""
from __future__ import annotations

import hashlib
import io
import json
import random
from pathlib import Path

import pytest
from PIL import Image

from training.synthetic.documents.doc_catalog import SIGNATORIES
from training.synthetic.documents.runner import render_one
from training.synthetic.documents.wording import SCRIPT_TEMPLATES, WordingTemplate, append_template, load_library
from training.synthetic import render_documents as cli
from training.synthetic.render.fonts import find_fonts


@pytest.fixture(autouse=True)
def _plenty_free_space(monkeypatch):
    class Usage:
        total = 10**12
        used = 0
        free = 10**12

    monkeypatch.setattr(
        "training.synthetic.documents.runner.shutil.disk_usage", lambda path: Usage()
    )


def _row(kind="coe", layout="coe_plain", fmt="native_pdf", quality="clean", ext="pdf", tag="matched", group="matched", fields=()):
    facts_by_kind = {
        "coe": {"NAME": "Maria Santos Dela Cruz", "EMPLOYER": "Azure Palm Suites", "TITLE": "Front Desk Receptionist", "START": "Mar 2022", "END": "May 2024"},
        "diploma": {"NAME": "Maria Santos Dela Cruz", "DEGREE": "BS in Hospitality Management", "SCHOOL": "Bayview Institute of Hospitality", "END_YEAR": "2022"},
        "tor": {"NAME": "Maria Santos Dela Cruz", "DEGREE": "BS in Hospitality Management", "SCHOOL": "Bayview Institute of Hospitality", "START_YEAR": "2018", "END_YEAR": "2022"},
        "credential": {"NAME": "Maria Santos Dela Cruz", "CERTIFICATION": "Housekeeping NC II", "ISSUER": "Laguna Facilities Skills Center", "YEAR": "2021"},
    }
    facts = dict(facts_by_kind[kind])
    return {
        "doc_id": f"app_0001-{kind}-1",
        "applicant_id": "app_0001",
        "kind": kind,
        "scorer_type": "COE" if kind == "coe" else "Certificate" if kind in ("diploma", "tor") else "Credential",
        "split": "train",
        "layout": layout,
        "file_format": fmt,
        "file_extension": ext,
        "quality_level": quality,
        "claim_ref": {"kind": "experience", "index": 0},
        "mutation": {"tag": tag, "group": group, "fields": list(fields)},
        "facts": facts,
        "facts_iso": {},
        "resume_facts": dict(facts),
        "expected_verdict": "VERIFIED" if group == "matched" else None,
        "expectation_strength": "firm",
        "scorer_checks_field": True,
        "effect_under_current_rule": "FULL_CREDIT",
        "style": {
            "tone": "formal",
            "language_mix": "english",
            "name_format": "first_middle_last",
            "date_style": "iso",
            "signatory": SIGNATORIES["train"][0].name,
            "reference_no": "COE-2024-1234",
            "issue_date": "2024-06-01",
        },
    }


def _train_template_id(prefix: str) -> str:
    for index in range(10000):
        candidate = f"{prefix}-{index}"
        bucket = int(hashlib.sha1(candidate.encode("utf-8")).hexdigest(), 16) % 10
        if bucket <= 6:
            return candidate
    raise AssertionError(prefix)


def _library(path: Path, templates=SCRIPT_TEMPLATES):
    for template in templates:
        append_template(path, template)
    return load_library(path)


@pytest.mark.parametrize(
    ("fmt", "quality", "ext"),
    [("native_pdf", "clean", "pdf"), ("scanned_pdf", "medium", "pdf"), ("phone_photo", "medium", "jpg"), ("phone_photo", "medium", "png")],
)
def test_each_format_writes_the_planned_extension(tmp_path, fmt, quality, ext):
    sans, serif = find_fonts()
    library = _library(tmp_path / "lib.jsonl")
    row = _row(fmt=fmt, quality=quality, ext=ext)
    record = render_one(row, library, None, 42, tmp_path / "out", sans, serif)
    assert record["status"] == "ok"
    path = tmp_path / "out" / record["path"]
    assert path.exists() and path.stat().st_size > 0
    assert path.suffix == f".{ext}"
    assert record["bytes"] == path.stat().st_size
    if fmt == "phone_photo":
        assert Image.open(io.BytesIO(path.read_bytes())).format == ("JPEG" if ext == "jpg" else "PNG")


def test_manifest_record_has_all_keys_and_relative_paths(tmp_path):
    sans, serif = find_fonts()
    library = _library(tmp_path / "lib.jsonl")
    record = render_one(_row(), library, None, 42, tmp_path / "out", sans, serif)
    pinned = {
        "doc_id", "applicant_id", "status", "path", "kind", "layout", "file_format",
        "file_extension", "quality_level", "pages", "bytes", "wording_id",
        "wording_source", "effects", "theme", "missing_facts", "violations", "error", "ts",
    }
    assert pinned <= set(record)
    assert {
        "wording_language_mix", "wording_tone", "wording_level",
        "planned_language_mix", "planned_tone", "quality_level_applied",
    } <= set(record)
    assert not Path(record["path"]).is_absolute()
    assert record["path"] == "app_0001/app_0001-coe-1.pdf"
    assert record["planned_language_mix"] == "english"
    assert record["planned_tone"] == "formal"
    assert record["wording_level"] in {"exact", "any_tone", "any_mix"}


def test_same_seed_same_wording_choice_and_theme(tmp_path):
    sans, serif = find_fonts()
    library = _library(tmp_path / "lib.jsonl")
    first = render_one(_row(), library, None, 42, tmp_path / "one", sans, serif)
    second = render_one(_row(), library, None, 42, tmp_path / "two", sans, serif)
    assert first["wording_id"] == second["wording_id"]
    assert first["theme"] == second["theme"]


def test_fact_check_failure_writes_no_file(tmp_path):
    sans, serif = find_fonts()
    bad = WordingTemplate(
        id=_train_template_id("bad-facts"), kind="coe", language_mix="english", tone="formal",
        paragraphs=("Record for {NAME}.",), closing="", source="script",
    )
    library = _library(tmp_path / "lib.jsonl", [bad])
    record = render_one(_row(), library, None, 42, tmp_path / "out", sans, serif)
    assert record["status"] == "fact_check_failed"
    assert record["missing_facts"]
    assert not (tmp_path / "out" / "app_0001" / "app_0001-coe-1.pdf").exists()


def test_mutation_check_failure_writes_no_file_and_lists_violations(tmp_path):
    sans, serif = find_fonts()
    template = next(t for t in SCRIPT_TEMPLATES if t.id == "script-coe-01")
    bad = WordingTemplate(
        id=_train_template_id("bad-mutation"), kind="coe", language_mix="english", tone="formal",
        paragraphs=template.paragraphs, closing="Previously at Azure Palm Suites.", source="script",
    )
    library = _library(tmp_path / "lib.jsonl", [bad])
    row = _row(group="discrepancy", tag="coe_employer_different", fields=("EMPLOYER",))
    row["facts"] = dict(row["facts"]) | {"EMPLOYER": "Solstice Urban Hotel"}
    record = render_one(row, library, None, 42, tmp_path / "out", sans, serif)
    assert record["status"] == "mutation_check_failed"
    assert "Azure Palm Suites" in record["violations"]
    assert not (tmp_path / "out" / "app_0001" / "app_0001-coe-1.pdf").exists()


def _setup_main(tmp_path, rows, verified=True, library_templates=SCRIPT_TEMPLATES):
    plan = tmp_path / "document_plan.jsonl"
    plan.write_text("".join(json.dumps(r) + "\n" for r in rows), encoding="utf-8")
    (tmp_path / "results.jsonl").write_text(
        json.dumps({"id": "app_0001", "status": "verified" if verified else "failed_final"}) + "\n",
        encoding="utf-8",
    )
    library = tmp_path / "doc_wording.jsonl"
    _library(library, library_templates)
    return plan, library


def test_unverified_resume_is_skipped_unless_include_unverified(tmp_path):
    plan, library = _setup_main(tmp_path, [_row()], verified=False)
    manifest = tmp_path / "doc_manifest.jsonl"
    out_dir = tmp_path / "doc_files"
    assert cli.main(["--plan", str(plan), "--library", str(library), "--manifest", str(manifest), "--out-dir", str(out_dir)]) == 0
    assert not manifest.exists()
    assert cli.main(["--plan", str(plan), "--library", str(library), "--manifest", str(manifest), "--out-dir", str(out_dir), "--include-unverified"]) == 0
    records = [json.loads(line) for line in manifest.read_text(encoding="utf-8").splitlines() if line.strip()]
    assert [r["status"] for r in records] == ["ok"]


def test_no_wording_status_when_the_library_has_no_eligible_template(tmp_path):
    sans, serif = find_fonts()
    record = render_one(_row(), [], None, 42, tmp_path / "out", sans, serif)
    assert record["status"] == "no_wording"
    assert record["wording_id"] is None


def test_heic_without_pillow_heif_is_skipped_not_crashed(tmp_path, monkeypatch):
    from training.synthetic.render import degrade

    def boom():
        raise ImportError("no pillow_heif")

    monkeypatch.setattr(degrade, "_pillow_heif", boom)
    sans, serif = find_fonts()
    library = _library(tmp_path / "lib.jsonl")
    row = _row(fmt="phone_photo", quality="mild", ext="heic")
    record = render_one(row, library, None, 42, tmp_path / "out", sans, serif)
    assert record["status"] == "skipped_heic_unavailable"


def test_phone_clean_quality_is_an_error(tmp_path):
    sans, serif = find_fonts()
    library = _library(tmp_path / "lib.jsonl")
    row = _row(fmt="phone_photo", quality="clean", ext="jpg")
    record = render_one(row, library, None, 42, tmp_path / "out", sans, serif)
    assert record["status"] == "error"
    assert record["quality_level"] == "clean"
    assert record["quality_level_applied"] == "clean"
    assert not (tmp_path / "out" / "app_0001" / "app_0001-coe-1.jpg").exists()


def test_rerun_skips_ok_and_retry_failed_retries(tmp_path):
    plan, library = _setup_main(tmp_path, [_row()])
    manifest = tmp_path / "doc_manifest.jsonl"
    args = ["--plan", str(plan), "--library", str(library), "--manifest", str(manifest), "--out-dir", str(tmp_path / "doc_files")]
    assert cli.main(args) == 0
    assert cli.main(args) == 0
    assert len(manifest.read_text(encoding="utf-8").splitlines()) == 1

    plan2, library2 = _setup_main(tmp_path / "second", [_row()], verified=True) if False else (plan, library)
    # Failed rows are skipped without --retry-failed, retried with it.
    bad = WordingTemplate(
        id=_train_template_id("bad-facts"), kind="coe", language_mix="english", tone="formal",
        paragraphs=("Record for {NAME}.",), closing="", source="script",
    )
    (tmp_path / "doc_wording.jsonl").write_text("", encoding="utf-8")
    append_template(tmp_path / "doc_wording.jsonl", bad)
    manifest2 = tmp_path / "second_manifest.jsonl"
    args2 = ["--plan", str(plan), "--library", str(tmp_path / "doc_wording.jsonl"), "--manifest", str(manifest2), "--out-dir", str(tmp_path / "doc_files2")]
    assert cli.main(args2) == 0
    assert cli.main(args2) == 0
    assert len(manifest2.read_text(encoding="utf-8").splitlines()) == 1
    assert cli.main(args2 + ["--retry-failed"]) == 0
    assert len(manifest2.read_text(encoding="utf-8").splitlines()) == 2


def test_limit_selects_before_skipping_ok(tmp_path):
    rows = [_row(), _row(kind="diploma", layout="diploma_classic")]
    plan, library = _setup_main(tmp_path, rows)
    manifest = tmp_path / "doc_manifest.jsonl"
    args = [
        "--plan", str(plan), "--library", str(library),
        "--manifest", str(manifest), "--out-dir", str(tmp_path / "doc_files"),
        "--limit", "1",
    ]
    assert cli.main(args) == 0
    assert cli.main(args) == 0
    assert len(manifest.read_text(encoding="utf-8").splitlines()) == 1


def test_half_written_last_manifest_line_is_ignored(tmp_path):
    plan, library = _setup_main(tmp_path, [_row()])
    manifest = tmp_path / "doc_manifest.jsonl"
    args = ["--plan", str(plan), "--library", str(library), "--manifest", str(manifest), "--out-dir", str(tmp_path / "doc_files")]
    assert cli.main(args) == 0
    with manifest.open("a", encoding="utf-8") as handle:
        handle.write("{half-written")
    assert cli.main(args) == 0
    assert len(manifest.read_text(encoding="utf-8").splitlines()) == 2


def test_out_of_space_stops_cleanly_with_no_partial_file_and_no_manifest_line(tmp_path, monkeypatch):
    import errno

    from training.synthetic.documents import runner

    def boom(path, data):
        raise OSError(errno.ENOSPC, "No space left on device")

    monkeypatch.setattr(runner, "_atomic_write", boom)
    plan, library = _setup_main(tmp_path, [_row()])
    manifest = tmp_path / "doc_manifest.jsonl"
    out_dir = tmp_path / "doc_files"
    rc = cli.main(["--plan", str(plan), "--library", str(library), "--manifest", str(manifest), "--out-dir", str(out_dir)])
    assert rc != 0
    assert not manifest.exists()
    assert not list(out_dir.rglob("*.pdf"))


def test_low_free_space_aborts_before_writing(tmp_path, monkeypatch):
    from training.synthetic.documents import runner

    class Usage:
        total = 10**12
        used = 10**12
        free = 0

    monkeypatch.setattr(runner.shutil, "disk_usage", lambda path: Usage())
    plan, library = _setup_main(tmp_path, [_row()])
    manifest = tmp_path / "doc_manifest.jsonl"
    rc = cli.main(["--plan", str(plan), "--library", str(library), "--manifest", str(manifest), "--out-dir", str(tmp_path / "doc_files")])
    assert rc != 0
    assert not manifest.exists()


def test_dry_run_writes_nothing_and_prints_estimate(tmp_path, capsys):
    plan, library = _setup_main(tmp_path, [_row()])
    manifest = tmp_path / "doc_manifest.jsonl"
    out_dir = tmp_path / "doc_files"
    assert cli.main(["--plan", str(plan), "--library", str(library), "--manifest", str(manifest), "--out-dir", str(out_dir), "--dry-run"]) == 0
    printed = capsys.readouterr().out
    assert "would render 1" in printed
    assert "GB" in printed
    assert "wording_level" in printed
    assert not manifest.exists()
    assert not list(out_dir.rglob("*.*"))


def test_does_not_modify_any_plan_1_2_3_file(tmp_path):
    plan, library = _setup_main(tmp_path, [_row()])
    extras = {}
    for name in ("profiles.jsonl", "ground_truth.jsonl"):
        path = tmp_path / name
        path.write_text("{}\n", encoding="utf-8")
        extras[name] = path
    paths = [plan, library, tmp_path / "results.jsonl", *extras.values()]
    before = {str(p): hashlib.sha256(p.read_bytes()).hexdigest() for p in paths}
    assert cli.main([
        "--plan", str(plan), "--library", str(library),
        "--manifest", str(tmp_path / "doc_manifest.jsonl"),
        "--out-dir", str(tmp_path / "doc_files"),
    ]) == 0
    after = {str(p): hashlib.sha256(p.read_bytes()).hexdigest() for p in paths}
    assert after == before
