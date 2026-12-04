"""Tests for scan degradation effects."""
from __future__ import annotations

import math
import random

import numpy as np
import pytest
from PIL import Image

from training.synthetic.render import degrade
from training.synthetic.render.degrade import (
    SCAN_PRESETS,
    ScanPreset,
    apply_scan,
    rasterize_pdf,
    to_scanned_pdf,
)
from training.synthetic.render.jobs import rng_for
from training.synthetic.render.pdf_backend import extract_pdf_text, pdf_page_count, render_pdf
from training.synthetic.render.blocks import Document, Para, Heading, Theme
from training.synthetic.render.fonts import find_fonts
from training.synthetic.render.blocks import choose_theme


def _document() -> Document:
    sans, serif = find_fonts()
    theme = choose_theme(random.Random(5), "single_column", sans, serif, "Header Body text here")
    return Document(
        blocks=(
            Heading("Header"),
            Para("Body text here for the scan source."),
            Para("Second line of body text."),
        ),
        theme=theme,
    )


def _clean_pdf(dpi: int = 200) -> bytes:
    return render_pdf(_document())


def _psnr(first: Image.Image, second: Image.Image) -> float:
    a = np.asarray(first.convert("RGB"), dtype=np.float64)
    b = np.asarray(second.convert("RGB"), dtype=np.float64)
    if a.shape != b.shape:
        b = np.asarray(second.convert("RGB").resize(first.size), dtype=np.float64)
    mse = float(((a - b) ** 2).mean())
    return 100.0 if mse == 0 else 10 * math.log10((255.0**2) / mse)


def test_rasterize_returns_one_image_per_page_at_requested_dpi() -> None:
    pages = rasterize_pdf(_clean_pdf(), dpi=200)

    assert len(pages) == 1
    assert pages[0].mode == "RGB"
    width, height = pages[0].size
    assert abs(width - 1654) <= 3
    assert abs(height - 2339) <= 3


def test_clean_preset_leaves_pixels_unchanged() -> None:
    page = rasterize_pdf(_clean_pdf(), dpi=200)[0]

    scanned, effects = apply_scan(page, SCAN_PRESETS["clean"], random.Random(1))

    assert np.array_equal(np.asarray(scanned), np.asarray(page))
    assert effects["rotation_deg"] == 0


def test_severity_increases_with_level() -> None:
    page = rasterize_pdf(_clean_pdf(), dpi=200)[0]

    scores = []
    for level in ("mild", "medium", "heavy"):
        scanned, _ = apply_scan(page, SCAN_PRESETS[level], random.Random(9))
        scores.append(_psnr(page, scanned))

    assert scores[0] > scores[1] > scores[2], scores


def test_same_seed_same_pixels() -> None:
    page = rasterize_pdf(_clean_pdf(), dpi=200)[0]

    first, _ = apply_scan(page, SCAN_PRESETS["medium"], rng_for(20261201, "app_0001", "scan"))
    second, _ = apply_scan(page, SCAN_PRESETS["medium"], rng_for(20261201, "app_0001", "scan"))

    assert np.array_equal(np.asarray(first), np.asarray(second))


def test_different_seed_different_pixels() -> None:
    page = rasterize_pdf(_clean_pdf(), dpi=200)[0]

    first, _ = apply_scan(page, SCAN_PRESETS["medium"], rng_for(20261201, "app_0001", "scan"))
    second, _ = apply_scan(page, SCAN_PRESETS["medium"], rng_for(20261202, "app_0001", "scan"))

    assert not np.array_equal(np.asarray(first), np.asarray(second))


@pytest.mark.parametrize("level", ["clean", "mild", "medium", "heavy"])
def test_sampled_rotation_within_preset_limit(level: str) -> None:
    preset = SCAN_PRESETS[level]
    page = rasterize_pdf(_clean_pdf(), dpi=100)[0]

    _, effects = apply_scan(page, preset, random.Random(3))

    assert -preset.max_rotation_deg <= effects["rotation_deg"] <= preset.max_rotation_deg
    assert effects["level"] == level


def test_scanned_pdf_has_page_count_of_source_and_no_text_layer() -> None:
    source = _clean_pdf()
    pages = rasterize_pdf(source, dpi=SCAN_PRESETS["medium"].dpi)
    scanned, _ = apply_scan(pages[0], SCAN_PRESETS["medium"], random.Random(2))

    data = to_scanned_pdf([scanned], SCAN_PRESETS["medium"].jpeg_quality)

    assert pdf_page_count(data) == pdf_page_count(source)
    assert len(extract_pdf_text(data).strip()) < 20


def test_presets_have_the_planned_values() -> None:
    assert list(SCAN_PRESETS) == ["clean", "mild", "medium", "heavy"]
    assert SCAN_PRESETS["clean"].dpi == 200
    assert SCAN_PRESETS["mild"].max_rotation_deg == 0.5
    assert SCAN_PRESETS["heavy"].dpi == 100
    assert isinstance(SCAN_PRESETS["medium"], ScanPreset)
