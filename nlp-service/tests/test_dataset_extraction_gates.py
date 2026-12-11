"""Dataset_v2 extraction gates (plan Task 1).

Baseline failures these pin:
- scanned-PDF (image-only) phone digits fail on all 6 scanned variants
- scanned-PDF Joy Bernardo email misread
- blurred-JPG Joy Bernardo email misread
Blank images must fail loudly (typed ExtractionError), never return empty success.
"""
import re
import shutil
from pathlib import Path

import pytest

from app.services.text_extraction import ExtractionError, extract_text

DATA = Path(__file__).resolve().parent.parent / "data" / "dataset_v2"
VARIANTS = DATA / "variants"

pytestmark = pytest.mark.skipif(
    not DATA.exists() or shutil.which("tesseract") is None and not Path(r"C:\Program Files\Tesseract-OCR\tesseract.exe").exists(),
    reason="dataset_v2 missing or Tesseract unavailable",
)


def _digits(text):
    return re.sub(r"\D", "", text)


def _extract(path):
    return extract_text(path, path.name)["text"]


def test_scanned_pdf_phone_survives():
    text = _extract(VARIANTS / "resume_pdf_digital_ana_reyes_frontdesk__pdf_scanned.pdf")
    assert "639175550142" in _digits(text) or "9175550142" in _digits(text)


def test_scanned_pdf_all_dataset_phones_survive():
    cases = [
        ("resume_pdf_digital_ana_reyes_frontdesk__pdf_scanned.pdf", "9175550142"),
        ("resume_pdf_scanned_jason_torres_cook__pdf_scanned.pdf", "9285550198"),
        ("resume_docx_maria_clara_housekeeping__pdf_scanned.pdf", "9455550117"),
        ("resume_docx_two_column_ricardo_santos_bellman__pdf_scanned.pdf", "9065550163"),
        ("resume_png_joy_bernardo_frontdesk__pdf_scanned.pdf", "9555550129"),
        ("resume_jpg_blurred_mark_cruz_fnb_supervisor__pdf_scanned.pdf", "9775550184"),
    ]
    for fname, phone10 in cases:
        text = _extract(VARIANTS / fname)
        assert phone10 in _digits(text), f"{fname}: phone {phone10} not in OCR digits"


def test_scanned_pdf_joy_email_survives():
    text = _extract(VARIANTS / "resume_png_joy_bernardo_frontdesk__pdf_scanned.pdf")
    assert "joy.bernardo@example.com" in text.lower().replace(" ", "")


def test_blurred_jpg_joy_email_survives():
    text = _extract(VARIANTS / "resume_png_joy_bernardo_frontdesk__jpg_blurred.jpg")
    assert "joy.bernardo@example.com" in text.lower().replace(" ", "")


def test_blank_image_fails_loudly(tmp_path):
    from PIL import Image

    blank = tmp_path / "blank.png"
    Image.new("RGB", (400, 400), "white").save(blank)
    with pytest.raises(ExtractionError):
        extract_text(blank, blank.name)
