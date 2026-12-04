"""Tests for fonts, the block model, themes, and the photo silhouette."""
from __future__ import annotations

import io
import random
from dataclasses import fields
from pathlib import Path

import pytest
from PIL import Image

from training.synthetic.render import fonts as fonts_module
from training.synthetic.render.blocks import (
    Banner,
    Bullet,
    Columns,
    Document,
    Heading,
    Para,
    PhotoPlaceholder,
    Spacer,
    Table,
    Theme,
    choose_theme,
    classify_section,
)
from training.synthetic.render.fonts import (
    FontFamily,
    FontsNotFound,
    NoCoveringFont,
    family_covers,
    find_fonts,
    register_pdf_fonts,
)
from training.synthetic.render.silhouette import silhouette_png

FILIPINO = "Muñoz Ñ é – ‑ ’"
CJK = "漢字"


def _fonts_or_skip() -> tuple[tuple[FontFamily, ...], tuple[FontFamily, ...]]:
    try:
        sans, serif = find_fonts()
    except FontsNotFound as exc:
        pytest.skip(f"no usable fonts on this machine: {exc}")
    return sans, serif


def test_find_fonts_returns_sans_and_serif() -> None:
    sans, serif = _fonts_or_skip()

    assert sans and serif
    for family in (*sans, *serif):
        assert family.regular.is_file()
        assert family.bold.is_file()


def test_find_fonts_raises_when_empty(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(fonts_module, "SYSTEM_FONT_DIRS", ())

    with pytest.raises(FontsNotFound):
        find_fonts(extra_dirs=(tmp_path,))


def test_family_covers_filipino_and_typographic_chars() -> None:
    sans, serif = _fonts_or_skip()

    assert any(family_covers(family, FILIPINO) for family in sans)
    assert not any(family_covers(family, CJK) for family in (*sans, *serif))


def test_family_covers_ignores_line_breaks() -> None:
    sans, _ = _fonts_or_skip()

    assert any(family_covers(family, "Maria Villanueva\nMakati\tSingle") for family in sans)


def test_choose_theme_is_deterministic_and_respects_layout_ranges() -> None:
    sans, serif = _fonts_or_skip()
    theme = choose_theme(random.Random(7), "single_column", sans, serif, FILIPINO)
    again = choose_theme(random.Random(7), "single_column", sans, serif, FILIPINO)

    assert theme == again
    assert isinstance(theme, Theme)
    assert theme.body_font in ("sans", "serif")
    assert 10.0 <= theme.base_pt <= 11.5
    assert 16.0 <= theme.margin_mm <= 22.0
    assert 1.1 <= theme.line_spacing <= 1.35
    assert theme.accent_hex.startswith("#") and len(theme.accent_hex) == 7

    dense = choose_theme(random.Random(7), "dense_compact", sans, serif, FILIPINO)
    assert 8.5 <= dense.base_pt <= 9.5
    assert 10.0 <= dense.margin_mm <= 14.0


def test_choose_theme_raises_when_no_font_covers() -> None:
    sans, serif = _fonts_or_skip()

    with pytest.raises(NoCoveringFont):
        choose_theme(random.Random(7), "single_column", sans, serif, CJK)


def test_classify_section_by_names_then_keywords() -> None:
    names = {
        "experience": "Employment History",
        "education": "Education",
        "skills": "Core Competencies",
        "certifications": "Certifications",
        "personal_details": "Personal Information",
    }

    assert classify_section("Employment History", names) == "experience"
    assert classify_section("EMPLOYMENT HISTORY", names) == "experience"
    assert classify_section("Licenses & Certifications", names) == "certifications"
    assert classify_section("Trainings & Certificates", names) == "certifications"
    assert classify_section("Awards", names) == "other"
    assert classify_section("Personal Information", names) == "personal_details"
    assert classify_section("Contact", names) == "personal_details"
    assert classify_section("Education", None) == "education"  # type: ignore[arg-type]
    assert classify_section("Skills", {}) == "skills"
    assert classify_section("Work Experience", {}) == "experience"


def test_classify_section_handles_missing_names() -> None:
    assert classify_section("Whatever", {"experience": None}) == "other"


def test_silhouette_png_is_valid_png_with_requested_size_and_no_exif() -> None:
    data = silhouette_png(120, 160)

    with Image.open(io.BytesIO(data)) as image:
        assert image.format == "PNG"
        assert image.size == (120, 160)
        assert not image.getexif()


def test_block_model_is_frozen() -> None:
    for cls in (Heading, Para, Bullet, Banner, Spacer, PhotoPlaceholder, Table, Columns):
        assert cls.__dataclass_params__.frozen  # type: ignore[attr-defined]

    document_fields = {item.name for item in fields(Document)}
    assert document_fields == {"blocks", "theme"}


def test_register_pdf_fonts_registers_name_and_bold() -> None:
    from reportlab.pdfbase import pdfmetrics

    sans, _ = _fonts_or_skip()
    register_pdf_fonts(sans[:1])

    family = sans[0]
    assert family.name in pdfmetrics.getRegisteredFontNames()
    assert f"{family.name}-Bold" in pdfmetrics.getRegisteredFontNames()
