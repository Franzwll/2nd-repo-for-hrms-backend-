"""Tests for missing-information resume variants."""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

from training.synthetic import missing_variants
from training.synthetic.render.jobs import RenderJob, RenderPlan, Section


def _job(applicant_id="app_0001", split="train", extra_line=None):
    work_lines = ["Front Desk Receptionist"]
    if extra_line:
        work_lines.append(extra_line)
    sections = (
        Section(
            "Contact",
            (
                "Full Name: Maria Dela Cruz",
                "Email: maria@example.com",
                "Phone: 0917-555-1234",
                "City: Makati",
            ),
        ),
        Section("Work Experience", tuple(work_lines)),
    )
    return RenderJob(
        id=applicant_id,
        sections=sections,
        plan=RenderPlan(split, "single_column", "native_pdf", "pdf", "clean"),
        section_names={},
        text="\n".join(line for section in sections for line in (section.heading, *section.lines)),
    )


def _profile():
    return {
        "person": {
            "full_name": "Maria Dela Cruz",
            "email": "maria@example.com",
            "phone": "0917-555-1234",
        }
    }


def _all_lines(job):
    return [line for section in job.sections for line in section.lines]


def test_each_kind_removes_exactly_the_intended_lines():
    job = _job()
    cases = {
        "missing_email": (["Email: maria@example.com"], ["Full Name: Maria Dela Cruz", "Phone: 0917-555-1234"]),
        "missing_phone": (["Phone: 0917-555-1234"], ["Full Name: Maria Dela Cruz", "Email: maria@example.com"]),
        "missing_email_phone": (
            ["Email: maria@example.com", "Phone: 0917-555-1234"],
            ["Full Name: Maria Dela Cruz"],
        ),
        "missing_name": (["Full Name: Maria Dela Cruz"], ["Email: maria@example.com", "Phone: 0917-555-1234"]),
    }
    for kind, (removed, kept) in cases.items():
        variant = missing_variants.build_variant_job(job, _profile(), kind, f"app_0001-m-{kind}")
        assert variant is not None, kind
        lines = _all_lines(variant)
        for line in removed:
            assert line not in lines
        for line in kept:
            assert line in lines
        assert "City: Makati" in lines


def test_value_appearing_elsewhere_skips_applicant():
    job = _job(extra_line="Reference contact: maria@example.com")
    assert missing_variants.build_variant_job(job, _profile(), "missing_email", "x-m1") is None
    # A different kind whose value appears nowhere else still builds.
    assert missing_variants.build_variant_job(job, _profile(), "missing_phone", "x-m2") is not None


def test_split_and_rendering_plan_are_inherited():
    job = _job(split="test")
    variant = missing_variants.build_variant_job(job, _profile(), "missing_name", "app_0001-m4")
    assert variant is not None
    assert variant.plan == job.plan
    assert variant.id == "app_0001-m4"


def _main_fixture(tmp_path: Path) -> Path:
    profile = {
        "id": "app_0001",
        "person": {
            "full_name": "Maria Dela Cruz",
            "email": "maria@example.com",
            "phone": "0917-555-1234",
            "city": "Makati",
            "birthdate": "January 1, 2000",
            "civil_status": "Single",
        },
        "education": [],
        "experience": [],
        "skills": [],
        "certifications": [],
        "style": {
            "section_names": {"personal_details": "Personal Information"},
            "include_personal_details": True,
        },
    }
    (tmp_path / "profiles.jsonl").write_text(json.dumps(profile) + "\n", encoding="utf-8")
    (tmp_path / "ground_truth.jsonl").write_text(
        json.dumps(
            {
                "id": "app_0001",
                "rendering": {
                    "split": "train",
                    "layout": "single_column",
                    "file_format": "native_pdf",
                    "file_extension": "pdf",
                    "quality_level": "clean",
                },
            }
        )
        + "\n",
        encoding="utf-8",
    )
    raw = json.dumps(
        {
            "sections": [
                {
                    "heading": "Work Experience",
                    "lines": ["Front Desk Receptionist at Azure Palm Suites"],
                }
            ]
        }
    )
    (tmp_path / "results.jsonl").write_text(
        json.dumps({"id": "app_0001", "status": "verified", "raw": raw, "text": raw}) + "\n",
        encoding="utf-8",
    )
    (tmp_path / "render_manifest.jsonl").write_text(
        json.dumps(
            {
                "id": "app_0001",
                "status": "ok",
                "path": "app_0001.pdf",
                "layout": "single_column",
                "file_format": "native_pdf",
                "file_extension": "pdf",
                "quality_level": "clean",
            }
        )
        + "\n",
        encoding="utf-8",
    )
    (tmp_path / "files").mkdir()
    (tmp_path / "files" / "app_0001.pdf").write_bytes(b"%PDF-source")
    return tmp_path


def _checksums(root: Path) -> dict[str, str]:
    return {
        str(path.relative_to(root)): hashlib.sha256(path.read_bytes()).hexdigest()
        for path in sorted(root.rglob("*"))
        if path.is_file()
    }


def test_main_is_deterministic_and_touches_no_existing_files(tmp_path):
    data_dir = _main_fixture(tmp_path)
    before = _checksums(data_dir)
    out_one = tmp_path / "out1"
    out_two = tmp_path / "out2"
    args = ["--data-dir", str(data_dir), "--per-kind", "1", "--seed", "7"]
    assert missing_variants.main(args + ["--out-dir", str(out_one)]) == 0
    assert missing_variants.main(args + ["--out-dir", str(out_two)]) == 0

    rows_one = (out_one / "missing_variants.jsonl").read_text(encoding="utf-8")
    rows_two = (out_two / "missing_variants.jsonl").read_text(encoding="utf-8")
    assert rows_one == rows_two
    rows = [json.loads(line) for line in rows_one.splitlines() if line.strip()]
    assert len(rows) == 1
    assert rows[0]["kind"] == "missing_email"
    assert rows[0]["split"] == "train"
    assert rows[0]["expected_missing"] == ["email"]
    assert (out_one / "files" / f"{rows[0]['variant_id']}.pdf").is_file()
    # Resumable: a second run into the same out-dir adds nothing.
    assert missing_variants.main(args + ["--out-dir", str(out_one)]) == 0
    assert (out_one / "missing_variants.jsonl").read_text(encoding="utf-8") == rows_one
    # Existing files untouched (only the new out dirs were added under tmp_path;
    # check the data-dir fixture files themselves).
    after = {k: v for k, v in _checksums(data_dir).items() if k in before}
    assert after == before
