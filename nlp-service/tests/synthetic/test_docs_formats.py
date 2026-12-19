"""Tests for supporting-document formats and degradation."""
from __future__ import annotations

import io
import random

import cv2
import numpy as np
import pytest
from PIL import Image

from training.synthetic.documents.formats import HeicUnavailable, render_file
from training.synthetic.render import degrade
from training.synthetic.render.degrade import (
    PHOTO_PRESETS,
    SCAN_PRESETS,
    apply_photo,
    apply_scan,
    rasterize_pdf,
)
from training.synthetic.render.pdf_backend import extract_pdf_text, pdf_page_count


def _clean_pdf(pages: int = 2) -> bytes:
    from reportlab.lib.pagesizes import A4
    from reportlab.platypus import PageBreak, Paragraph, SimpleDocTemplate
    from reportlab.lib.styles import ParagraphStyle

    buffer = io.BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=A4)
    style = ParagraphStyle("body", fontName="Helvetica", fontSize=12, leading=16)
    story = []
    for index in range(pages):
        story.append(Paragraph(f"Sample document page {index + 1} with body text.", style))
        if index + 1 < pages:
            story.append(PageBreak())
    doc.build(story)
    return buffer.getvalue()


def _row(fmt="native_pdf", quality="clean", ext="pdf", tag="matched"):
    return {
        "doc_id": "app_0001-coe-1",
        "applicant_id": "app_0001",
        "kind": "coe",
        "file_format": fmt,
        "quality_level": quality,
        "file_extension": ext,
        "mutation": {"tag": tag, "group": "unable" if tag == "heavy_blur" else "matched", "fields": []},
    }


def test_native_pdf_is_returned_unchanged():
    clean = _clean_pdf()
    data, effects = render_file(_row(), clean, seed=42)
    assert data == clean
    assert effects["format"] == "native_pdf"


def test_native_pdf_requires_clean_quality():
    with pytest.raises(ValueError):
        render_file(_row(quality="mild"), _clean_pdf(), seed=42)


def test_phone_photo_clean_quality_raises():
    with pytest.raises(ValueError):
        render_file(_row("phone_photo", "clean", "jpg"), _clean_pdf(pages=1), seed=42)


def test_scanned_pdf_keeps_page_count_and_has_no_text_layer():
    clean = _clean_pdf(pages=2)
    data, effects = render_file(_row("scanned_pdf", "medium"), clean, seed=42)
    assert pdf_page_count(data) == 2
    assert len(extract_pdf_text(data).strip()) < 20
    assert effects["format"] == "scanned_pdf"
    assert len(effects["pages"]) == 2


@pytest.mark.parametrize("ext", ["jpg", "png"])
def test_photo_is_first_page_only_and_matches_the_extension(ext):
    clean = _clean_pdf(pages=2)
    data, effects = render_file(_row("phone_photo", "medium", ext), clean, seed=42)
    image = Image.open(io.BytesIO(data))
    image.load()
    assert image.format == ("JPEG" if ext == "jpg" else "PNG")
    assert effects["format"] == "phone_photo"


def test_heic_unavailable_raises(monkeypatch):
    def boom():
        raise ImportError("no pillow_heif")

    monkeypatch.setattr(degrade, "_pillow_heif", boom)
    with pytest.raises(HeicUnavailable):
        render_file(_row("phone_photo", "mild", "heic"), _clean_pdf(pages=1), seed=42)


def test_heic_roundtrip_when_available():
    pytest.importorskip("pillow_heif")
    data, _ = render_file(_row("phone_photo", "mild", "heic"), _clean_pdf(pages=1), seed=42)
    assert data
    assert Image.open(io.BytesIO(data)).format == "HEIF"


def _sharpness(image: Image.Image) -> float:
    gray = cv2.cvtColor(np.asarray(image.convert("RGB")), cv2.COLOR_RGB2GRAY)
    return float(cv2.Laplacian(gray, cv2.CV_64F).var())


def test_extra_blur_lowers_sharpness_but_default_is_identical_to_before():
    page = rasterize_pdf(_clean_pdf(pages=1), dpi=150)[0]
    preset = SCAN_PRESETS["medium"]

    default_first, _ = apply_scan(page, preset, random.Random(5))
    default_second, _ = apply_scan(page, preset, random.Random(5), extra_blur_sigma=0.0)
    assert np.array_equal(np.asarray(default_first), np.asarray(default_second))

    blurred, effects = apply_scan(page, preset, random.Random(5), extra_blur_sigma=1.0)
    assert _sharpness(blurred) < _sharpness(default_first)
    assert effects["extra_blur_sigma"] == 1.0

    photo_default, _ = apply_photo(page, PHOTO_PRESETS["medium"], random.Random(5))
    photo_same, _ = apply_photo(page, PHOTO_PRESETS["medium"], random.Random(5), extra_blur_sigma=0.0)
    assert np.array_equal(np.asarray(photo_default), np.asarray(photo_same))


def test_heavy_blur_mutation_passes_extra_blur_sigma():
    data, effects = render_file(
        _row("scanned_pdf", "heavy", tag="heavy_blur"), _clean_pdf(pages=1), seed=42
    )
    assert data
    assert effects["extra_blur_sigma"] == 1.0
    assert effects["pages"][0]["blur_sigma"] == SCAN_PRESETS["heavy"].blur_sigma + 1.0


def test_same_seed_same_bytes():
    clean = _clean_pdf(pages=1)
    row = _row("scanned_pdf", "mild")
    first, _ = render_file(row, clean, seed=42)
    second, _ = render_file(row, clean, seed=42)
    assert first == second
