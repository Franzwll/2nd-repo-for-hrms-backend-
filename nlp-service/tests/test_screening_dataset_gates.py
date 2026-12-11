"""Dataset_v2 scoring/verification gates discovered by evaluate_screening_v2
(plan Task 4). Each test pins one baseline failure:

- Mark (blurred JPG): EDUCATION section line "BS Hotel and Restaurant
  Management, Lyceum Philippines, 2018" extracts no education entity, so a
  Bachelor's requirement fails and a strong resume scores NOT_FITTED.
- Jason (Certificate docx): verification compares resume certs against the
  boilerplate phrase "This Certificate" instead of the course line
  "Course: Cookery NC II", yielding a false DISCREPANCY_FOUND.
- Ricardo manifest expectation: Mar 2023-present is ~3 years by 2026, so he
  fully meets the Bellman requirements; expected_match corrected to strong.
"""
import json
import shutil
from pathlib import Path

import pytest

from app.services import entity_extraction, preprocessing, reference_data
from app.services.document_verification import verify_supporting_document
from app.services.text_extraction import extract_text

DATA = Path(__file__).resolve().parent.parent / "data" / "dataset_v2"
TESSERACT = shutil.which("tesseract") or r"C:\Program Files\Tesseract-OCR\tesseract.exe"


def _extract_profile_fragments(path):
    meta = extract_text(path, path.name)
    cleaned = preprocessing.preprocess(meta["text"])["cleaned_text"]
    extraction = entity_extraction.get_extractor().extract(cleaned, None)
    return meta["text"], cleaned, extraction


@pytest.mark.skipif(not Path(TESSERACT).exists(), reason="Tesseract unavailable")
def test_mark_education_extracted_from_blurred_jpg():
    _, _, extraction = _extract_profile_fragments(DATA / "resume_jpg_blurred_mark_cruz_fnb_supervisor.jpg")
    education = extraction.get("education") or []
    assert education, "education entities empty for Mark Cruz blurred JPG"
    ranks = [reference_data.education_rank(e) for e in education]
    assert max(ranks) >= reference_data.education_rank("Bachelor's Degree")


def test_jason_certificate_verifies_against_resume_certs():
    cert_path = DATA / "supporting_certificate_docx_jason_torres.docx"
    meta = extract_text(cert_path, cert_path.name)
    cleaned = preprocessing.preprocess(meta["text"])["cleaned_text"]
    profile = {
        "name": "Jason Miguel Torres",
        "certifications": ["Food Handler Certificate", "TESDA Cookery NC II"],
        "education": ["Vocational Certificate in Cookery"],
    }
    result = verify_supporting_document(cleaned, "Certificate", profile, None)
    assert result["verification_status"] == "VERIFIED", result.get("checks")


def test_ricardo_manifest_expectation_is_strong():
    rows = [json.loads(l) for l in (DATA / "manifest.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]
    ricardo = next(r for r in rows if r["file"].startswith("resume_docx_two_column_ricardo"))
    assert ricardo["expected_match"] == "strong"
