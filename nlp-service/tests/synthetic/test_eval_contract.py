"""Tests for the evaluation service contract wrappers."""
from __future__ import annotations

import json
from pathlib import Path

from app import config
from training.synthetic.evaluation.contract import (
    DECISION_TO_GT,
    build_reclassify_request,
    build_score_request,
    build_verify_request,
    parse_score_response,
    parse_verify_response,
)

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures" / "eval"
FORBIDDEN_KEYS = {
    "expected_verdict",
    "mutation",
    "intended_outcome",
    "computed_outcome",
    "trap_tags",
    "qualification_level",
    "defects",
}


def _load(name: str):
    return json.loads((FIXTURES / name).read_text(encoding="utf-8"))


def _all_keys(obj):
    if isinstance(obj, dict):
        for key, value in obj.items():
            yield key
            yield from _all_keys(value)
    elif isinstance(obj, (list, tuple)):
        for value in obj:
            yield from _all_keys(value)


def test_build_score_request_has_the_exact_field_names_from_the_contract(tmp_path):
    resume = tmp_path / "resume.pdf"
    resume.write_bytes(b"%PDF-fake")
    settings = {"weights": {"skills": 40}, "passing_score": 75}
    data, files = build_score_request(
        resume,
        {"title": "Front Desk Receptionist", "required_skills": ["Front Office Operations"]},
        [],
        reference_data={"skills": {"Cooking": ["cooking"]}},
        screening_settings=settings,
        document_verifications=[{"doc_type": "COE", "verification_status": "VERIFIED"}],
    )
    assert set(data) == {
        "requirements",
        "open_jobs",
        "reference_data",
        "screening_settings",
        "document_verifications",
    }
    assert json.loads(data["requirements"])["title"] == "Front Desk Receptionist"
    assert json.loads(data["open_jobs"]) == []
    assert json.loads(data["screening_settings"]) == settings
    assert set(files) == {"file"}
    assert files["file"][0] == "resume.pdf"

    minimal_data, _ = build_score_request(resume, {"title": "X"}, [])
    assert set(minimal_data) == {"requirements", "open_jobs"}


def test_parse_score_response_reads_the_golden_fixture():
    body = _load("score_response.json")
    result = parse_score_response(200, body)
    assert result.success is True
    assert result.processing_status == body["processing_status"]
    assert result.decision == body["screening_status"] == "NOT_FITTED_TO_JOB"
    assert result.match_score == body["match_score"]
    assert result.resume_match_score == body["resume_match_score"]
    assert result.entities
    assert all(isinstance(item, tuple) and len(item) == 2 for item in result.entities)
    assert result.profile
    assert result.validation
    assert isinstance(result.warnings, tuple)
    assert result.stage_events
    assert result.error is None


def test_parse_handles_failed_and_422_shapes():
    failed = {
        "detail": {
            "success": False,
            "processing_status": "FAILED",
            "error": "boom",
            "file": {},
            "stage_events": [{"stage": "extract", "status": "failed"}],
        }
    }
    result = parse_score_response(422, failed)
    assert result.success is False
    assert result.processing_status == "FAILED"
    assert result.decision is None
    assert result.error == "boom"
    assert result.stage_events == ({"stage": "extract", "status": "failed"},)

    string_detail = parse_score_response(
        422, {"detail": "requirements/open_jobs/reference_data must be valid JSON strings."}
    )
    assert string_detail.success is False
    assert "valid JSON" in string_detail.error

    server_error = parse_score_response(500, None)
    assert server_error.success is False
    assert "500" in server_error.error


def test_parse_verify_response_reads_the_golden_fixture():
    body = _load("verify_response.json")
    result = parse_verify_response(200, body)
    assert result.verdict == "VERIFIED"
    assert result.details["verification_status"] == "VERIFIED"
    assert result.details["extracted_document_profile"]
    assert result.error is None

    failed = parse_verify_response(500, None)
    assert failed.verdict is None
    assert "500" in failed.error


def test_decision_mapping_covers_all_four_statuses_and_every_ground_truth_outcome():
    service_statuses = {
        config.CLASS_PERFECT,
        config.CLASS_FIT_OTHER,
        config.CLASS_NOT_FITTED,
        config.CLASS_INVALID_CREDENTIAL,
    }
    assert set(DECISION_TO_GT) == service_statuses
    assert set(DECISION_TO_GT.values()) == {
        "PERFECT",
        "FIT_FOR_OTHER_JOB",
        "NOT_FITTED",
        "INVALID_CREDENTIAL",
    }


def test_requests_never_contain_answer_key_fields(tmp_path):
    resume = tmp_path / "resume.pdf"
    resume.write_bytes(b"%PDF-fake")
    score_data, score_files = build_score_request(
        resume,
        {"title": "Front Desk Receptionist"},
        [],
        screening_settings={"passing_score": 75},
    )
    verify_data, verify_files = build_verify_request(
        resume, "Certificate", {"personal_information": {"name": "Maria Cruz"}}
    )
    reclassify = build_reclassify_request(
        {"profile": {}},
        {"validation": {}},
        {"title": "Front Desk Receptionist"},
        [],
        [],
    )

    def _parsed(form: dict) -> dict:
        parsed = {}
        for key, value in form.items():
            if key in {
                "requirements",
                "open_jobs",
                "reference_data",
                "screening_settings",
                "document_verifications",
                "resume_profile",
            }:
                parsed[key] = json.loads(value)
            else:
                parsed[key] = value
        return parsed

    payloads = [_parsed(score_data), _parsed(verify_data), reclassify]
    for payload in payloads:
        assert FORBIDDEN_KEYS.isdisjoint(set(_all_keys(payload)))
    assert set(score_files) == {"file"}
    assert set(verify_files) == {"file"}
    assert set(verify_data) == {"doc_type", "resume_profile"}
    assert set(reclassify) == {
        "profile",
        "validation",
        "requirements",
        "open_jobs",
        "document_verifications",
    }
