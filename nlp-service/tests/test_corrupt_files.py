"""Corrupt/unreadable uploads must fail typed (ExtractionError /
UNABLE_TO_VERIFY with a failed extract stage event), never bare 500s or
silent empty success. (Final-review finding.)"""
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import pipeline
from app.services.text_extraction import ExtractionError, extract_text

GARBAGE = b"this is not an image or document at all" * 8


def test_corrupt_png_raises_extraction_error(tmp_path):
    path = tmp_path / "resume.png"
    path.write_bytes(GARBAGE)
    with pytest.raises(ExtractionError):
        extract_text(path, path.name)


def test_corrupt_docx_raises_extraction_error(tmp_path):
    path = tmp_path / "resume.docx"
    path.write_bytes(GARBAGE)
    with pytest.raises(ExtractionError):
        extract_text(path, path.name)


def test_analyze_resume_file_corrupt_carries_failed_stage_event(tmp_path):
    path = tmp_path / "resume.png"
    path.write_bytes(GARBAGE)
    result = pipeline.analyze_resume_file(path, path.name, {}, [])
    assert result["success"] is False
    assert result["stage_events"][0]["stage"] == "extract"
    assert result["stage_events"][0]["status"] == "failed"


def test_rotated_180_image_still_extracts_email(tmp_path):
    from PIL import Image

    src = Path(__file__).resolve().parent.parent / "data" / "dataset_v2" / "resume_png_joy_bernardo_frontdesk.png"
    rotated = tmp_path / "resume_rotated.png"
    Image.open(src).rotate(180).save(rotated)
    text = extract_text(rotated, rotated.name)["text"]
    assert "joy.bernardo@example.com" in text.lower().replace(" ", "")


def test_contact_unanimous_skips_second_zoom_only_on_agreement():
    from app.services.text_extraction import _contact_unanimous

    agree = [
        "Email: ana.reyes@example.com | Phone: +63 917 555 0142",
        "ana.reyes@example.com +63 917 555 0142",
    ]
    assert _contact_unanimous(agree) is True
    disagree = agree + ["Email: ana.reyes@example.com | Phone: +63 917 595 0142"]
    assert _contact_unanimous(disagree) is False
    assert _contact_unanimous(["no contact info here"]) is False


def test_verification_endpoint_corrupt_doc_is_unable_not_500(tmp_path):
    path = tmp_path / "coe.png"
    path.write_bytes(GARBAGE)
    with TestClient(app) as client:
        with open(path, "rb") as fh:
            resp = client.post(
                "/verification/supporting-document",
                files={"file": ("coe.png", fh)},
                data={"doc_type": "COE", "resume_profile": "{}"},
            )
    assert resp.status_code == 200, resp.text[:300]
    body = resp.json()
    assert body["verification_status"] == "UNABLE_TO_VERIFY"
    assert body["stage_events"][0]["stage"] == "extract"
    assert body["stage_events"][0]["status"] == "failed"
