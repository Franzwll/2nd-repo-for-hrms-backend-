"""Tests for the evaluation report generator."""
from __future__ import annotations

import csv
import json
from pathlib import Path

import pytest

from training.synthetic.catalog import JOBS
from training.synthetic.evaluation.cases import load_eval_cases
from training.synthetic.evaluation.report import build_report
from training.synthetic.evaluation.sop12 import evaluate_sop1


def _write(path: Path, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("".join(json.dumps(r) + "\n" for r in rows), encoding="utf-8")


def _fixture(tmp_path: Path) -> tuple[Path, Path]:
    data_dir = tmp_path / "data"
    splits = ["train", "train", "dev", "dev", "test", "test"]
    profiles, ground, results, renders = [], [], [], []
    plan_rows, coverage_rows, doc_manifest = [], [], []
    score_rows = []
    for index, split in enumerate(splits, start=1):
        applicant_id = f"app_{index:04d}"
        fmt = ["native_pdf", "scanned_pdf", "phone_photo"][index % 3]
        quality = ["clean", "mild", "medium"][index % 3]
        ext = "pdf" if fmt != "phone_photo" else "jpg"
        profiles.append(
            {
                "id": applicant_id,
                "person": {
                    "full_name": "Maria Dela Cruz",
                    "email": "maria@example.com",
                    "phone": "0917-555-1234",
                },
                "education": [{"degree": "BSHM", "school": "Bayview"}],
                "experience": [{"title": "Front Desk Receptionist"}],
                "skills": [{"name": "Front Office Operations", "written_as": "front desk operations"}],
                "certifications": [{"name": "Housekeeping NC II", "issuer": "Laguna", "year": 2021}],
                "style": {"include_personal_details": True, "section_names": {}},
            }
        )
        ground.append(
            {
                "id": applicant_id,
                "applied_job_id": JOBS[0].job_id,
                "computed_outcome": "PERFECT_FOR_THE_JOB",
                "qualification_level": 3 if index % 2 else 1,
                "gaps": {},
                "defects": ["malformed_email"] if index == 6 else [],
                "trap_tags": ["missing_required_cert"] if index == 5 else [],
                "skills": [
                    {
                        "canonical": "Front Office Operations",
                        "written_as": "front desk operations",
                        "in_dictionary": True,
                    }
                ],
                "rendering": {
                    "split": split,
                    "layout": "single_column",
                    "file_format": fmt,
                    "file_extension": ext,
                    "quality_level": quality,
                },
            }
        )
        text = "Maria Dela Cruz maria@example.com 0917-555-1234 Front Desk Receptionist"
        results.append({"id": applicant_id, "status": "verified", "text": text, "raw": "{}", "spans": []})
        renders.append(
            {
                "id": applicant_id,
                "status": "ok",
                "path": f"{applicant_id}.{ext}",
                "layout": "single_column",
                "file_format": fmt,
                "file_extension": ext,
                "quality_level": quality,
            }
        )
        (data_dir / "files").mkdir(parents=True, exist_ok=True)
        (data_dir / "files" / f"{applicant_id}.{ext}").write_bytes(b"%PDF-fake")

        doc_id = f"{applicant_id}-coe-1"
        plan_rows.append(
            {
                "doc_id": doc_id,
                "applicant_id": applicant_id,
                "kind": "coe",
                "scorer_type": "COE",
                "split": split,
                "layout": "coe_plain",
                "file_format": "native_pdf",
                "file_extension": "pdf",
                "quality_level": "clean",
                "claim_ref": {"kind": "experience", "index": 0},
                "mutation": {"tag": "coe_employer_different", "group": "discrepancy", "fields": ["EMPLOYER"]},
                "expected_verdict": "DISCREPANCY_FOUND",
                "expectation_strength": "firm",
                "facts": {
                    "NAME": "Maria Dela Cruz",
                    "EMPLOYER": "Other Hotel",
                    "TITLE": "Front Desk Receptionist",
                    "START": "Mar 2022",
                    "END": "May 2024",
                },
                "resume_facts": {
                    "NAME": "Maria Dela Cruz",
                    "EMPLOYER": "Azure Palm Suites",
                    "TITLE": "Front Desk Receptionist",
                    "START": "Mar 2022",
                    "END": "May 2024",
                },
            }
        )
        coverage_rows.append(
            {
                "applicant_id": applicant_id,
                "split": split,
                "coverage": "full",
                "missing_claims": [],
                "with_documents_outcome": "INVALID_CREDENTIAL",
            }
        )
        doc_manifest.append(
            {
                "doc_id": doc_id,
                "applicant_id": applicant_id,
                "status": "ok",
                "path": f"{applicant_id}/{doc_id}.pdf",
                "kind": "coe",
                "layout": "coe_plain",
                "file_format": "native_pdf",
                "file_extension": "pdf",
                "quality_level": "clean",
                "quality_level_applied": "clean",
            }
        )
        (data_dir / "doc_files" / applicant_id).mkdir(parents=True, exist_ok=True)
        (data_dir / "doc_files" / applicant_id / f"{doc_id}.pdf").write_bytes(b"%PDF-doc")

        processing = "PARTIALLY_PROCESSED" if index in (3, 6) else "PROCESSED"
        validation = {"invalid_format": ["email"]} if index == 6 else {}
        if index == 4:
            validation = {"missing_information": ["phone"]}
        score_rows.append(
            {
                "applicant_id": applicant_id,
                "split": split,
                "score": {
                    "call": "score",
                    "status_code": 200,
                    "ok": True,
                    "error_kind": None,
                    "latency_s": 0.1,
                    "body": {
                        "success": True,
                        "processing_status": processing,
                        "screening_status": "PERFECT_FOR_THE_JOB",
                        "match_score": 90.0,
                        "resume_match_score": 90.0,
                        "profile": {
                            "personal_information": {"name": "Maria Dela Cruz"},
                            "education": [{"degree": "BSHM"}],
                        },
                        "validation": validation,
                        "entities": [
                            {"label": "PERSON", "value": "Maria Dela Cruz"},
                            {"label": "JOB_TITLE", "value": "Front Desk Receptionist"},
                        ],
                    },
                    "raw_text": None,
                },
                "verifications": [
                    {
                        "doc_id": doc_id,
                        "call": "verify",
                        "status_code": 200,
                        "ok": True,
                        "error_kind": None,
                        "latency_s": 0.1,
                        "body": {
                            "verification_status": "VERIFIED" if index == 2 else "DISCREPANCY_FOUND",
                            "summary": "employer differs",
                            "checks": {},
                            "extracted_document_profile": {},
                        },
                        "raw_text": None,
                    }
                ],
                "reclassify": {
                    "call": "reclassify",
                    "status_code": 200,
                    "ok": True,
                    "error_kind": None,
                    "latency_s": 0.1,
                    "body": {
                        "screening_status": (
                            "PERFECT_FOR_THE_JOB" if index == 2 else "INVALID_CREDENTIAL"
                        ),
                        "match_score": 10.0,
                    },
                    "raw_text": None,
                },
                "ts": "2026-12-16T00:00:00+00:00",
            }
        )

    _write(data_dir / "profiles.jsonl", profiles)
    _write(data_dir / "ground_truth.jsonl", ground)
    _write(data_dir / "results.jsonl", results)
    _write(data_dir / "render_manifest.jsonl", renders)
    _write(data_dir / "document_plan.jsonl", plan_rows)
    _write(data_dir / "document_coverage.jsonl", coverage_rows)
    _write(data_dir / "doc_manifest.jsonl", doc_manifest)
    _write(
        data_dir / "skill_labels.jsonl",
        [
            {"record": "header", "dictionary_fingerprint": "fp-test"},
            {
                "id": "app_0001",
                "canonical": "Front Office Operations",
                "written_as": "front desk operations",
                "in_dictionary_at_generation": True,
                "in_dictionary_now": True,
                "flipped": False,
                "dictionary_fingerprint": "fp-test",
            },
        ],
    )

    variants_dir = data_dir / "missing_variants"
    variant_rows = []
    variant_responses = []
    for index, kind in enumerate(
        ("missing_email", "missing_phone", "missing_email_phone", "missing_name"), start=1
    ):
        variant_id = f"app_000{index}-m{index}"
        fields = {
            "missing_email": ["email"],
            "missing_phone": ["phone"],
            "missing_email_phone": ["email", "phone"],
            "missing_name": ["name"],
        }[kind]
        variant_rows.append(
            {
                "variant_id": variant_id,
                "source_applicant_id": f"app_000{index}",
                "split": "train",
                "kind": kind,
                "expected_label": "MISSING",
                "expected_missing": fields,
                "layout": "single_column",
                "file_format": "native_pdf",
                "file_extension": "pdf",
                "quality_level": "clean",
            }
        )
        (variants_dir / "files").mkdir(parents=True, exist_ok=True)
        (variants_dir / "files" / f"{variant_id}.pdf").write_bytes(b"%PDF-variant")
        variant_responses.append(
            {
                "variant_id": variant_id,
                "score": {
                    "call": "score",
                    "status_code": 200,
                    "ok": True,
                    "error_kind": None,
                    "latency_s": 0.1,
                    "body": {
                        "success": True,
                        "validation": {"missing_information": list(fields)},
                    },
                    "raw_text": None,
                },
            }
        )
    _write(variants_dir / "missing_variants.jsonl", variant_rows)

    run_dir = tmp_path / "run1"
    run_dir.mkdir()
    header = {
        "record": "header",
        "run_id": "testrun",
        "service_url": "http://testserver",
        "service_commit": "abc123",
        "service_fingerprint": "svc123",
        "service_file_count": 20,
        "service_dirty": False,
        "dictionary_fingerprint": "fp-test",
        "splits": ["train", "dev", "test"],
        "started_at": "2026-12-16T00:00:00+00:00",
        "library_versions": {"python": "3.13.0"},
        "health": {"status": "ok"},
        "tesseract_found": True,
        "profile_source": "service",
    }
    _write(run_dir / "responses.jsonl", [header, *score_rows, *variant_responses])
    return data_dir, run_dir


def test_report_has_all_sections_in_order_and_every_table_shows_intervals(tmp_path):
    data_dir, run_dir = _fixture(tmp_path)
    report_path = build_report(run_dir, data_dir)
    text = report_path.read_text(encoding="utf-8")
    headings = [
        "## Run information",
        "## SOP 1",
        "## SOP 2",
        "## SOP 3",
        "## SOP 4",
        "## SOP 5",
        "## Documents",
        "## What this does not prove",
    ]
    positions = [text.index(heading) for heading in headings]
    assert positions == sorted(positions)
    for heading, next_heading in zip(headings, headings[1:]):
        section = text[positions[headings.index(heading)] : positions[headings.index(next_heading)]]
        if heading.startswith("## SOP"):
            assert "95% CI" in section, heading
    assert "low support: interpret with caution" in text
    assert "always_most_common" in text or "always the most common" in text.casefold()
    assert "Base resumes only (false alarms for MISSING)" in text
    assert "MISSING variants only" in text
    assert "can only show false alarms" in text
    assert "classes with support=" in text
    assert "| Predicted" in text or "Predicted" in text
    assert "always the most common class (PERFECT)" in text
    assert "always INVALID_CREDENTIAL" in text
    assert "two baselines coincide; one row shown" in text
    assert "Scores are shown for levels 0, 1 and 3 in the real data" in text


def test_errors_csv_lists_every_wrong_case(tmp_path):
    data_dir, run_dir = _fixture(tmp_path)
    build_report(run_dir, data_dir)
    errors_dir = run_dir / "errors"
    csv_files = sorted(errors_dir.glob("*.csv"))
    assert csv_files
    for path in csv_files:
        with path.open(newline="", encoding="utf-8") as handle:
            rows = list(csv.DictReader(handle))
        assert rows, path
        assert set(rows[0]) == {"id", "expected", "got", "file_format", "quality", "layout", "reason"}


def test_not_prove_section_is_always_present(tmp_path):
    data_dir, run_dir = _fixture(tmp_path)
    text = build_report(run_dir, data_dir).read_text(encoding="utf-8")
    section = text[text.index("## What this does not prove") :]
    assert "synthetic" in section.casefold()
    assert "test split" in section.casefold()
    assert "one writer" in section.casefold()
    assert "answer key is built by rule" in section.casefold()


def test_refuses_a_run_without_a_header(tmp_path):
    run_dir = tmp_path / "run"
    run_dir.mkdir()
    (run_dir / "responses.jsonl").write_text(
        json.dumps({"applicant_id": "app_0001"}) + "\n", encoding="utf-8"
    )
    with pytest.raises(ValueError, match="header"):
        build_report(run_dir, tmp_path)


def test_metrics_json_matches_the_report_numbers(tmp_path):
    data_dir, run_dir = _fixture(tmp_path)
    build_report(run_dir, data_dir)
    metrics = json.loads((run_dir / "metrics.json").read_text(encoding="utf-8"))
    cases, _problems = load_eval_cases(data_dir)
    rows = [
        json.loads(line)
        for line in (run_dir / "responses.jsonl").read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]
    expected = evaluate_sop1(cases, rows)
    assert metrics["sop1"]["overall"] == expected["overall"]


def test_latency_stats_and_single_layout_line(tmp_path):
    data_dir, run_dir = _fixture(tmp_path)
    from training.synthetic.evaluation.report import _latency_stats

    report_path = build_report(run_dir, data_dir)
    text = report_path.read_text(encoding="utf-8")
    assert "This run contains only the layout single_column; findings cannot be generalized to other layouts." in text
    assert "| Call | Format | Count | Mean (s) | Median (s) | p90 (s) | Max (s) | >120s | Share >120s |" in text
    assert "in-process transport has no timeout" in text
    metrics = json.loads((run_dir / "metrics.json").read_text(encoding="utf-8"))
    assert "latency" in metrics
    assert "slowest" in metrics["latency"]
    cases, _problems = load_eval_cases(data_dir)
    rows = [json.loads(l) for l in (run_dir / "responses.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]
    stats = _latency_stats(cases, rows)
    assert stats["by_call_format"]["score"]["native_pdf"]["count"] >= 1
    assert stats["by_call_format"]["score"]["native_pdf"]["over_120"] == 0


def test_report_runs_on_a_small_synthetic_run_directory(tmp_path):
    data_dir, run_dir = _fixture(tmp_path)
    report_path = build_report(run_dir, data_dir)
    text = report_path.read_text(encoding="utf-8")
    assert report_path.name == "report.md"
    assert (run_dir / "metrics.json").is_file()
    assert "MISSING" in text
    assert "level 2 has no applicants" in text.casefold()
    assert "PERSON" in text
