"""Tests for evaluation case loading from the rendered synthetic data."""
from __future__ import annotations

import json
from pathlib import Path

from training.synthetic.catalog import JOBS
from training.synthetic.evaluation.cases import load_eval_cases


def _write_jsonl(path: Path, rows: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("".join(json.dumps(row) + "\n" for row in rows), encoding="utf-8")


def _fixture(tmp_path: Path) -> Path:
    profile_skills = [
        {"name": "Front Office Operations", "written_as": "front desk operations"}
    ]
    profiles = [
        {
            "id": "app_0001",
            "person": {"full_name": "Maria Dela Cruz"},
            "education": [{"degree": "BS in Hospitality Management", "school": "Bayview"}],
            "experience": [{"title": "Front Desk Receptionist"}],
            "skills": profile_skills,
            "certifications": [{"name": "Housekeeping NC II"}],
        },
        {
            "id": "app_0002",
            "person": {"full_name": "Jose Rizal Reyes"},
            "education": [],
            "experience": [{"title": "Server"}],
            "skills": profile_skills,
            "certifications": [],
        },
    ]
    _write_jsonl(tmp_path / "profiles.jsonl", profiles)
    _write_jsonl(
        tmp_path / "ground_truth.jsonl",
        [
            {
                "id": "app_0001",
                "applied_job_id": JOBS[0].job_id,
                "computed_outcome": "PERFECT_FOR_THE_JOB",
                "qualification_level": "qualified",
                "gaps": {"skill_gap": 0},
                "defects": [],
                "trap_tags": ["award_with_date"],
                "skills": [
                    {
                        "canonical": "Front Office Operations",
                        "written_as": "front desk operations",
                        "in_dictionary": False,
                    }
                ],
                "rendering": {"split": "train"},
            },
            {
                "id": "app_0002",
                "applied_job_id": JOBS[0].job_id,
                "computed_outcome": "NOT_FITTED_TO_JOB",
                "qualification_level": "underqualified",
                "gaps": {},
                "defects": [],
                "trap_tags": [],
                "skills": [],
                "rendering": {"split": "dev"},
            },
        ],
    )
    _write_jsonl(
        tmp_path / "results.jsonl",
        [
            {"id": "app_0001", "status": "failed_final", "text": "", "spans": []},
            {"id": "app_0001", "status": "verified", "text": "latest resume text", "spans": [{"label": "PERSON"}]},
            {"id": "app_0002", "status": "verified", "text": "second resume", "spans": []},
        ],
    )
    _write_jsonl(
        tmp_path / "render_manifest.jsonl",
        [
            {"id": "app_0001", "status": "error", "path": "app_0001.pdf"},
            {
                "id": "app_0001",
                "status": "ok",
                "path": "app_0001.pdf",
                "layout": "single_column",
                "file_format": "native_pdf",
                "file_extension": "pdf",
                "quality_level": "clean",
            },
            {
                "id": "app_0002",
                "status": "ok",
                "path": "app_0002.pdf",
                "layout": "single_column",
                "file_format": "native_pdf",
                "file_extension": "pdf",
                "quality_level": "clean",
            },
        ],
    )
    (tmp_path / "files").mkdir(exist_ok=True)
    (tmp_path / "files" / "app_0001.pdf").write_bytes(b"%PDF-fake")
    # app_0002.pdf intentionally missing.

    _write_jsonl(
        tmp_path / "document_plan.jsonl",
        [
            {
                "doc_id": "app_0001-coe-1",
                "applicant_id": "app_0001",
                "kind": "coe",
                "scorer_type": "COE",
                "layout": "coe_plain",
                "file_format": "native_pdf",
                "quality_level": "clean",
                "claim_ref": {"kind": "experience", "index": 0},
                "mutation": {"tag": "matched", "group": "matched", "fields": []},
                "expected_verdict": "VERIFIED",
                "expectation_strength": "firm",
            },
            {
                "doc_id": "app_0001-credential-2",
                "applicant_id": "app_0001",
                "kind": "credential",
                "scorer_type": "Credential",
                "layout": "cred_plain",
                "file_format": "scanned_pdf",
                "quality_level": "medium",
                "claim_ref": {"kind": "certification", "index": 0},
                "mutation": {"tag": "matched", "group": "matched", "fields": []},
                "expected_verdict": "VERIFIED",
                "expectation_strength": "firm",
            },
        ],
    )
    _write_jsonl(
        tmp_path / "document_coverage.jsonl",
        [
            {
                "applicant_id": "app_0001",
                "split": "train",
                "coverage": "partial",
                "missing_claims": [{"kind": "education", "index": 0}],
                "with_documents_outcome": "PERFECT_FOR_THE_JOB",
            },
            {
                "applicant_id": "app_0002",
                "split": "dev",
                "coverage": "none",
                "missing_claims": [],
                "with_documents_outcome": "NOT_FITTED_TO_JOB",
            },
        ],
    )
    _write_jsonl(
        tmp_path / "doc_manifest.jsonl",
        [
            {
                "doc_id": "app_0001-coe-1",
                "applicant_id": "app_0001",
                "status": "ok",
                "path": "app_0001/app_0001-coe-1.pdf",
                "quality_level_applied": "clean",
            },
            {
                "doc_id": "app_0001-credential-2",
                "applicant_id": "app_0001",
                "status": "mutation_check_failed",
                "path": None,
                "quality_level_applied": "medium",
            },
        ],
    )
    (tmp_path / "doc_files" / "app_0001").mkdir(parents=True, exist_ok=True)
    (tmp_path / "doc_files" / "app_0001" / "app_0001-coe-1.pdf").write_bytes(b"%PDF-doc")
    _write_jsonl(
        tmp_path / "skill_labels.jsonl",
        [
            {"record": "header", "dictionary_fingerprint": "abc"},
            {
                "id": "app_0001",
                "canonical": "Front Office Operations",
                "written_as": "front desk operations",
                "in_dictionary_at_generation": False,
                "in_dictionary_now": True,
                "flipped": True,
                "dictionary_fingerprint": "abc",
            },
        ],
    )
    return tmp_path


def test_loads_a_case_with_resume_documents_and_answer_key(tmp_path):
    cases, problems = load_eval_cases(_fixture(tmp_path))
    assert [case.applicant_id for case in cases] == ["app_0001"]
    case = cases[0]
    assert case.split == "train"
    assert case.resume_path.name == "app_0001.pdf"
    assert case.text == "latest resume text"
    assert case.spans == ({"label": "PERSON"},)
    assert case.gt_outcome_resume_only == "PERFECT_FOR_THE_JOB"
    assert case.gt_outcome_with_documents == "PERFECT_FOR_THE_JOB"
    assert case.gt_trap_tags == ("award_with_date",)
    assert case.applicant_name == "Maria Dela Cruz"
    assert [doc.doc_id for doc in case.documents] == ["app_0001-coe-1"]
    assert case.documents[0].quality_applied == "clean"
    assert case.missing_claims == ({"kind": "education", "index": 0},)
    assert any("app_0001-credential-2" in problem for problem in problems)


def test_latest_line_wins_for_resume_and_documents(tmp_path):
    cases, _ = load_eval_cases(_fixture(tmp_path))
    assert cases[0].text == "latest resume text"
    assert cases[0].documents[0].path.name == "app_0001-coe-1.pdf"


def test_unverified_resume_or_missing_file_is_not_a_case_and_is_reported(tmp_path):
    cases, problems = load_eval_cases(_fixture(tmp_path))
    assert "app_0002" not in {case.applicant_id for case in cases}
    assert any("app_0002" in problem for problem in problems)


def test_planned_document_without_file_goes_to_problems(tmp_path):
    _cases, problems = load_eval_cases(_fixture(tmp_path))
    assert any("app_0001-credential-2" in problem for problem in problems)


def test_skills_use_skill_labels_not_ground_truth_flags(tmp_path):
    cases, _ = load_eval_cases(_fixture(tmp_path))
    assert cases[0].skills == (
        {
            "canonical": "Front Office Operations",
            "written_as": "front desk operations",
            "in_dictionary_now": True,
        },
    )


def test_split_and_ids_filter(tmp_path):
    data_dir = _fixture(tmp_path)
    cases, _ = load_eval_cases(data_dir, split="dev")
    assert cases == []
    cases, _ = load_eval_cases(data_dir, ids={"app_0002"})
    assert cases == []
    cases, _ = load_eval_cases(data_dir, split="train", ids={"app_0001"})
    assert [case.applicant_id for case in cases] == ["app_0001"]


def test_requirements_match_the_contract_shape(tmp_path):
    cases, _ = load_eval_cases(_fixture(tmp_path))
    requirements = cases[0].requirements
    assert set(requirements) == {
        "job_post_id",
        "title",
        "required_skills",
        "preferred_skills",
        "education_level",
        "experience_level",
        "required_certifications",
        "required_information",
    }
    assert requirements["title"] == JOBS[0].title
    assert requirements["required_skills"] == list(JOBS[0].required_skills)
    assert requirements["required_information"] == ["name", "email", "phone"]
    assert all(job["title"] != requirements["title"] or job is not requirements for job in cases[0].open_jobs)
    assert len(cases[0].open_jobs) == len(JOBS) - 1


def test_cases_do_not_expose_paths_outside_the_data_dir(tmp_path):
    data_dir = _fixture(tmp_path)
    cases, _ = load_eval_cases(data_dir)
    resolved_root = data_dir.resolve()
    for case in cases:
        assert case.resume_path.resolve().is_relative_to(resolved_root)
        for document in case.documents:
            assert document.path.resolve().is_relative_to(resolved_root)
