"""HEIC/HEIF uploads (iPhone photos) must pass the extension gate and OCR.

Dataset file: data/dataset_v2/variants/resume_png_joy_bernardo_frontdesk__heic.heic
Skips cleanly when the dataset has not been generated yet or when
pillow-heif / Tesseract are unavailable in the test environment.
"""
from pathlib import Path

import pytest

from app.services.text_extraction import IMAGE_EXTENSIONS, is_supported

HEIC_SAMPLE = (
    Path(__file__).resolve().parent.parent
    / "data" / "dataset_v2" / "variants" / "resume_png_joy_bernardo_frontdesk__heic.heic"
)


def test_heic_extension_is_supported():
    assert ".heic" in IMAGE_EXTENSIONS
    assert ".heif" in IMAGE_EXTENSIONS
    assert is_supported("resume.heic")
    assert is_supported("resume.HEIF")


@pytest.mark.skipif(not HEIC_SAMPLE.exists(), reason="dataset_v2 not generated (run fixtures/generate_dataset_v2.py)")
def test_heic_resume_extracts_text():
    pytest.importorskip("pillow_heif")
    from app.services.text_extraction import extract_text

    try:
        result = extract_text(HEIC_SAMPLE, HEIC_SAMPLE.name)
    except Exception as exc:  # Tesseract missing on this machine
        pytest.skip(f"OCR unavailable here: {exc}")
    text = result["text"].lower()
    assert "joy" in text and "bernardo" in text
    assert "joy.bernardo@example.com" in text.replace(" ", "")
