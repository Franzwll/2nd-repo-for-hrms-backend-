"""Stage-event contract (plan Task 6): every screening response carries
ordered stage_events [{stage, status, duration_ms, detail}] with real
timings from the computation that produced the result."""
import json
from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app
from app.services import pipeline

DATA = Path(__file__).resolve().parent.parent / "data" / "dataset_v2"

REQUIREMENTS = {
    "job_post_id": 1,
    "title": "Front Desk Receptionist",
    "required_skills": ["Opera PMS", "Guest Billing", "Reservations", "Concierge Service", "Cash Handling"],
    "preferred_skills": [],
    "education_level": "Bachelor's Degree",
    "experience_level": "1-3 Years",
    "required_certifications": ["TESDA Front Office Services NC II"],
    "required_information": ["name", "email", "phone"],
}


def _ana_text():
    return (DATA / "resume_pdf_digital_ana_reyes_frontdesk.gt.txt").read_text(encoding="utf-8")


def test_analyze_resume_text_emits_ordered_stage_events():
    result = pipeline.analyze_resume_text(_ana_text(), REQUIREMENTS, [])
    events = result["stage_events"]
    assert [e["stage"] for e in events] == ["extract", "preprocess", "entities", "match", "score"]
    assert all(e["status"] == "ok" for e in events)
    assert all(isinstance(e["duration_ms"], int) and e["duration_ms"] >= 0 for e in events)
    score_event = next(e for e in events if e["stage"] == "score")
    assert score_event["detail"]["score"] == result["match_score"]
    assert score_event["detail"]["screening_status"] == result["screening_status"]


def test_reclassify_emits_match_and_score_events_only():
    analyzed = pipeline.analyze_resume_text(_ana_text(), REQUIREMENTS, [])
    with TestClient(app) as client:
        resp = client.post("/screening/reclassify", json={
            "profile": analyzed["profile"],
            "validation": analyzed["validation"],
            "requirements": REQUIREMENTS,
            "open_jobs": [],
        })
    assert resp.status_code == 200, resp.text[:500]
    body = resp.json()
    assert [e["stage"] for e in body["stage_events"]] == ["match", "score"]
    score_event = body["stage_events"][1]
    assert score_event["detail"]["score"] == body["match_score"]


def test_verification_endpoint_emits_extract_and_verify_events():
    profile = {
        "name": "Jason Miguel Torres",
        "certifications": ["TESDA Cookery NC II", "Food Handler Certificate"],
        "education": ["Vocational Certificate in Cookery"],
    }
    cert = DATA / "supporting_certificate_docx_jason_torres.docx"
    with TestClient(app) as client:
        with open(cert, "rb") as fh:
            resp = client.post(
                "/verification/supporting-document",
                files={"file": (cert.name, fh)},
                data={"doc_type": "Certificate", "resume_profile": json.dumps(profile)},
            )
    assert resp.status_code == 200, resp.text[:500]
    body = resp.json()
    assert [e["stage"] for e in body["stage_events"]] == ["extract", "verify"]
    assert body["stage_events"][1]["detail"]["verification_status"] == "VERIFIED"
