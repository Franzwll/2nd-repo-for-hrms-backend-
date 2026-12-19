"""Tests for the evaluation service client."""
from __future__ import annotations

from pathlib import Path

import httpx
import pytest

from training.synthetic.evaluation.cases import EvalCase, EvalDocument, load_eval_cases
from training.synthetic.evaluation.client import CallRecord, ServiceClient, ServiceDown

DATA_DIR = Path(__file__).resolve().parents[2] / "data" / "synthetic"


class FakeTransport(httpx.BaseTransport):
    def __init__(self, responses):
        self.responses = list(responses)
        self.requests: list[httpx.Request] = []

    def handle_request(self, request: httpx.Request) -> httpx.Response:
        request.read()
        self.requests.append(request)
        item = self.responses.pop(0)
        if isinstance(item, Exception):
            raise item
        status, body = item
        if isinstance(body, dict):
            return httpx.Response(status, json=body)
        return httpx.Response(status, content=body, headers={"content-type": "text/plain"})


def _case(tmp_path: Path) -> EvalCase:
    resume = tmp_path / "resume.pdf"
    resume.write_bytes(b"%PDF-real-bytes")
    doc_path = tmp_path / "doc.pdf"
    doc_path.write_bytes(b"%PDF-doc-bytes")
    return EvalCase(
        applicant_id="app_0001",
        split="train",
        resume_path=resume,
        resume_format="native_pdf",
        resume_layout="single_column",
        resume_quality="clean",
        job_id="front_desk",
        requirements={"title": "Front Desk Receptionist", "required_skills": ["Front Office Operations"]},
        open_jobs=[],
        gt_outcome_resume_only="PERFECT_FOR_THE_JOB",
        gt_outcome_with_documents="PERFECT_FOR_THE_JOB",
        gt_qualification_level="qualified",
        gt_defects=(),
        gt_trap_tags=(),
        gt_gaps={},
        text="",
        spans=(),
        skills=(),
        facts={"name": "Maria Dela Cruz"},
        documents=(
            EvalDocument(
                doc_id="app_0001-coe-1",
                kind="coe",
                scorer_type="COE",
                path=doc_path,
                expected_verdict="VERIFIED",
                strength="firm",
                mutation_tag="matched",
                group="matched",
                claim_ref={"kind": "experience", "index": 0},
                file_format="native_pdf",
                quality_applied="clean",
            ),
        ),
        missing_claims=(),
        applicant_name="Maria Dela Cruz",
    )


SCORE_BODY = {
    "success": True,
    "processing_status": "PROCESSED",
    "screening_status": "PERFECT_FOR_THE_JOB",
    "match_score": 90.0,
    "resume_match_score": 90.0,
    "profile": {"name": "Maria Dela Cruz"},
    "validation": {},
    "entities": [],
    "stage_events": [],
}


def test_score_uploads_the_real_file_bytes(tmp_path):
    transport = FakeTransport([(200, SCORE_BODY)])
    client = ServiceClient("http://test", transport=transport)
    record = client.score(_case(tmp_path))
    assert record.ok is True
    assert record.body["screening_status"] == "PERFECT_FOR_THE_JOB"
    request = transport.requests[0]
    assert b"%PDF-real-bytes" in request.content
    assert b"resume.pdf" in request.content
    assert b"screening_settings" in request.content


def test_timeout_and_connection_errors_become_failed_records(tmp_path):
    def raising(exc):
        transport = FakeTransport([exc])

        def handle(request):
            transport.requests.append(request)
            raise exc

        transport.handle_request = handle  # type: ignore[method-assign]
        return transport

    # Connection: one retry, so two attempts are consumed.
    transport = FakeTransport([])
    calls = {"count": 0}

    def connect_fail(request):
        calls["count"] += 1
        transport.requests.append(request)
        raise httpx.ConnectError("refused", request=request)

    transport.handle_request = connect_fail  # type: ignore[method-assign]
    record = ServiceClient("http://test", transport=transport).score(_case(tmp_path))
    assert record.ok is False
    assert record.error_kind == "connection"
    assert record.status_code is None
    assert calls["count"] == 2

    timeout_transport = FakeTransport([])

    def timeout_fail(request):
        timeout_transport.requests.append(request)
        raise httpx.ReadTimeout("slow", request=request)

    timeout_transport.handle_request = timeout_fail  # type: ignore[method-assign]
    record = ServiceClient("http://test", transport=timeout_transport).score(_case(tmp_path))
    assert record.ok is False
    assert record.error_kind == "timeout"
    assert len(timeout_transport.requests) == 1


def test_4xx_is_not_retried_and_5xx_is_recorded(tmp_path):
    detail = {"detail": {"success": False, "processing_status": "FAILED", "error": "boom"}}
    transport = FakeTransport([(422, detail)])
    record = ServiceClient("http://test", transport=transport).score(_case(tmp_path))
    assert record.ok is False
    assert record.error_kind == "http_error"
    assert record.status_code == 422
    assert record.body == detail
    assert record.reason == "boom"
    assert len(transport.requests) == 1

    transport500 = FakeTransport([(500, {"detail": "server boom"})])
    record500 = ServiceClient("http://test", transport=transport500).score(_case(tmp_path))
    assert record500.ok is False
    assert record500.error_kind == "http_error"
    assert len(transport500.requests) == 1


def test_bad_json_is_recorded_with_raw_text(tmp_path):
    transport = FakeTransport([(200, b"not json at all")])
    record = ServiceClient("http://test", transport=transport).score(_case(tmp_path))
    assert record.ok is False
    assert record.error_kind == "bad_json"
    assert record.body is None
    assert record.raw_text == "not json at all"


def test_client_never_sends_answer_key_fields(tmp_path):
    transport = FakeTransport([(200, SCORE_BODY), (200, {"verification_status": "VERIFIED"}), (200, {"success": True})])
    client = ServiceClient("http://test", transport=transport)
    case = _case(tmp_path)
    client.score(case)
    client.verify(case, case.documents[0], {"name": "Maria Dela Cruz"})
    client.reclassify(case, {"name": "Maria"}, {}, [])
    sent = b"\n".join(request.content for request in transport.requests)
    for forbidden in (
        b"expected_verdict",
        b"mutation",
        b"intended_outcome",
        b"computed_outcome",
        b"trap_tags",
        b"qualification_level",
        b"defects",
    ):
        assert forbidden not in sent


def test_health_failure_raises_service_down_with_the_url(tmp_path):
    transport = FakeTransport([])

    def connect_fail(request):
        raise httpx.ConnectError("refused", request=request)

    transport.handle_request = connect_fail  # type: ignore[method-assign]
    client = ServiceClient("http://nlp-unused:9999", transport=transport)
    with pytest.raises(ServiceDown) as excinfo:
        client.health()
    assert "http://nlp-unused:9999" in str(excinfo.value)


def test_real_service_roundtrip_on_a_native_pdf_resume():
    from fastapi.testclient import TestClient

    from app.main import app

    cases, problems = load_eval_cases(DATA_DIR, ids={"app_0006"})
    assert not problems
    case = cases[0]
    if case.resume_format != "native_pdf":
        pytest.skip("app_0006 resume is not native_pdf")
    with TestClient(app) as test_client:
        client = ServiceClient("http://testserver", transport=test_client)
        health = client.health()
        assert health["status"] == "ok"
        score_record = client.score(case)
        assert score_record.ok is True
        assert score_record.body["screening_status"] in {
            "PERFECT_FOR_THE_JOB",
            "FIT_FOR_OTHER_JOB",
            "NOT_FITTED_TO_JOB",
            "INVALID_CREDENTIAL",
        }
        document = next(doc for doc in case.documents if doc.path.suffix == ".pdf")
        verify_record = client.verify(case, document, score_record.body["profile"])
        assert verify_record.ok is True
        assert verify_record.body["verification_status"] in {
            "VERIFIED",
            "DISCREPANCY_FOUND",
            "UNABLE_TO_VERIFY",
        }
        assert isinstance(verify_record, CallRecord)
