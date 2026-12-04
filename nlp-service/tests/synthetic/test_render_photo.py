"""Tests for phone-photo effects and encoding."""
from __future__ import annotations

import io
import math
import random

import numpy as np
import pytest
from PIL import Image

from training.synthetic.render import degrade
from training.synthetic.render.degrade import (
    PHOTO_PRESETS,
    HeicUnavailable,
    PhotoPreset,
    apply_photo,
    encode_photo,
    rasterize_pdf,
)
from training.synthetic.render.jobs import rng_for
from training.synthetic.render.pdf_backend import render_pdf
from training.synthetic.render.blocks import Document, Heading, Para, choose_theme
from training.synthetic.render.fonts import find_fonts


def _page() -> Image.Image:
    sans, serif = find_fonts()
    theme = choose_theme(random.Random(5), "single_column", sans, serif, "Header Body text")
    document = Document(
        blocks=(Heading("Header"), Para("Body text here for the photo source.")),
        theme=theme,
    )
    return rasterize_pdf(render_pdf(document), dpi=150)[0]


def _psnr(first: Image.Image, second: Image.Image) -> float:
    a = np.asarray(first.convert("RGB"), dtype=np.float64)
    b = np.asarray(second.convert("RGB").resize(first.size), dtype=np.float64)
    mse = float(((a - b) ** 2).mean())
    return 100.0 if mse == 0 else 10 * math.log10((255.0**2) / mse)


@pytest.mark.parametrize("level", ["mild", "medium", "heavy"])
def test_output_long_edge_matches_preset(level: str) -> None:
    photo, _ = apply_photo(_page(), PHOTO_PRESETS[level], random.Random(4))

    assert max(photo.size) == PHOTO_PRESETS[level].long_edge_px


def test_same_seed_same_image() -> None:
    page = _page()
    preset = PHOTO_PRESETS["medium"]

    first, _ = apply_photo(page, preset, rng_for(20261201, "app_0001", "photo"))
    second, _ = apply_photo(page, preset, rng_for(20261201, "app_0001", "photo"))

    assert np.array_equal(np.asarray(first), np.asarray(second))


def test_severity_increases_with_level() -> None:
    page = _page()

    scores = []
    for level in ("mild", "medium", "heavy"):
        photo, _ = apply_photo(page, PHOTO_PRESETS[level], random.Random(9))
        scores.append(_psnr(photo, page))

    assert scores[0] > scores[1] > scores[2], scores


@pytest.mark.parametrize("level", ["mild", "medium", "heavy"])
def test_rotation_and_corner_jitter_within_limits(level: str) -> None:
    preset = PHOTO_PRESETS[level]

    _, effects = apply_photo(_page(), preset, random.Random(3))

    assert abs(effects["rotation_deg"]) <= preset.max_rotation_deg
    assert effects["perspective_jitter"] <= preset.perspective_jitter
    assert effects["level"] == level


def test_encode_jpg_and_png_produce_valid_images() -> None:
    photo, _ = apply_photo(_page(), PHOTO_PRESETS["medium"], random.Random(1))

    jpg = encode_photo(photo, "jpg", PHOTO_PRESETS["medium"].jpeg_quality)
    png = encode_photo(photo, "png", PHOTO_PRESETS["medium"].jpeg_quality)

    assert Image.open(io.BytesIO(jpg)).format == "JPEG"
    assert Image.open(io.BytesIO(png)).format == "PNG"


def test_encode_heic_when_available() -> None:
    pytest.importorskip("pillow_heif")
    photo, _ = apply_photo(_page(), PHOTO_PRESETS["mild"], random.Random(1))

    data = encode_photo(photo, "heic", PHOTO_PRESETS["mild"].jpeg_quality)

    assert data


def test_encode_heic_raises_heic_unavailable_when_missing(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    photo, _ = apply_photo(_page(), PHOTO_PRESETS["mild"], random.Random(1))

    def boom():
        raise ImportError("no pillow_heif")

    monkeypatch.setattr(degrade, "_pillow_heif", boom)

    with pytest.raises(HeicUnavailable):
        encode_photo(photo, "heic", PHOTO_PRESETS["mild"].jpeg_quality)


def test_heavy_photo_is_still_legible_to_ocr() -> None:
    pytesseract = pytest.importorskip("pytesseract")
    import shutil

    if not shutil.which("tesseract"):
        pytest.skip("tesseract binary is not installed")

    page = _page()
    photo, _ = apply_photo(page, PHOTO_PRESETS["heavy"], random.Random(7))

    text = pytesseract.image_to_string(photo).lower()
    tokens = [token for token in ("header", "body", "text") if token in text]
    assert len(tokens) >= 2, text


def test_presets_have_the_planned_values() -> None:
    assert list(PHOTO_PRESETS) == ["mild", "medium", "heavy"]
    assert PHOTO_PRESETS["mild"].long_edge_px == 2400
    assert PHOTO_PRESETS["heavy"].motion_blur_px == 7
    assert isinstance(PHOTO_PRESETS["medium"], PhotoPreset)
