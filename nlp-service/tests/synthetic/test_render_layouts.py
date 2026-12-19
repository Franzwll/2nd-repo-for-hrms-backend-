"""Tests for the seven block layouts."""
from __future__ import annotations

import random
from dataclasses import dataclass
from pathlib import Path

import pytest

from training.synthetic.catalog import DEV_LAYOUTS, TEST_LAYOUTS, TRAIN_LAYOUTS
from training.synthetic.render.blocks import (
    Banner,
    Bullet,
    Columns,
    Document,
    Heading,
    Para,
    PhotoPlaceholder,
    Table,
    Theme,
)
from training.synthetic.render.fonts import FontFamily
from training.synthetic.render.jobs import RenderJob, RenderPlan, Section
from training.synthetic.render.layouts import BLOCK_LAYOUTS, build_document, document_strings

THEME = Theme(
    sans=FontFamily("Stub Sans", Path("sans.ttf"), Path("sans-bold.ttf")),
    serif=FontFamily("Stub Serif", Path("serif.ttf"), Path("serif-bold.ttf")),
    body_font="sans",
    base_pt=10.5,
    accent_hex="#1F2A37",
    margin_mm=18.0,
    line_spacing=1.2,
)

SECTION_NAMES = {
    "experience": "Work Experience",
    "education": "Education",
    "skills": "Core Competencies",
    "certifications": "Licenses & Certifications",
    "personal_details": "Personal Information",
}

SECTIONS = (
    Section("Personal Information", ("Maria Cristina D. Villanueva", "Makati", "Single")),
    Section("Work Experience", (
        "Front Desk Associate",
        "Azure Palm Suites",
        "Handled guest check-in and check-out",
        "",
        "Night Auditor",
        "Solstice Urban Hotel",
        "Closed the overnight ledger",
    )),
    Section("Education", ("BS in Hospitality Management", "Bayview Institute of Hospitality")),
    Section("Core Competencies", ("front desk operations", "guest engagement")),
    Section("Licenses & Certifications", ("TESDA Front Office NC II", "TESDA")),
    Section("Awards & Projects", ("Employee of the Month", "2023")),
)


def _plan() -> RenderPlan:
    return RenderPlan("train", "single_column", "native_pdf", "pdf", "clean")


def make_job(**overrides) -> RenderJob:
    defaults = {
        "id": "app_0001",
        "sections": SECTIONS,
        "plan": _plan(),
        "section_names": SECTION_NAMES,
        "text": "text",
    }
    defaults.update(overrides)
    return RenderJob(**defaults)


def all_strings(job: RenderJob) -> list[str]:
    values: list[str] = []
    for section in job.sections:
        values.append(section.heading)
        values.extend(line for line in section.lines if line.strip())
    return values


def _nested_strings(blocks) -> list[str]:
    values: list[str] = []
    for block in blocks:
        if isinstance(block, (Heading, Para, Bullet)):
            values.append(block.text)
        elif isinstance(block, Banner):
            values.extend(block.lines)
        elif isinstance(block, Table):
            for row in block.rows:
                for cell in row:
                    values.extend(_nested_strings(cell))
        elif isinstance(block, Columns):
            values.extend(_nested_strings(block.left))
            values.extend(_nested_strings(block.right))
    return values


def find_columns(doc: Document) -> list[Columns]:
    return [block for block in doc.blocks if isinstance(block, Columns)]


def find_banners(doc: Document) -> list[Banner]:
    return [block for block in doc.blocks if isinstance(block, Banner)]


def find_placeholders(doc: Document) -> list[PhotoPlaceholder]:
    found: list[PhotoPlaceholder] = []

    def walk(blocks) -> None:
        for block in blocks:
            if isinstance(block, PhotoPlaceholder):
                found.append(block)
            elif isinstance(block, Table):
                for row in block.rows:
                    for cell in row:
                        walk(cell)
            elif isinstance(block, Columns):
                walk(block.left)
                walk(block.right)

    walk(doc.blocks)
    return found


@pytest.mark.parametrize("layout", BLOCK_LAYOUTS)
def test_every_line_and_heading_appears_exactly_once(layout: str) -> None:
    job = make_job()

    doc = build_document(job, layout, THEME)

    assert isinstance(doc, Document)
    assert sorted(document_strings(doc)) == sorted(all_strings(job))


@pytest.mark.parametrize("layout", BLOCK_LAYOUTS)
def test_strings_are_unmodified(layout: str) -> None:
    job = make_job()

    doc = build_document(job, layout, THEME)

    allowed = set(all_strings(job))
    assert all(value in allowed for value in document_strings(doc))


def test_layout_names_match_catalog_pools() -> None:
    assert set(BLOCK_LAYOUTS) | {"docx_textboxes"} == (
        set(TRAIN_LAYOUTS) | set(DEV_LAYOUTS) | set(TEST_LAYOUTS)
    )
    assert len(BLOCK_LAYOUTS) == 7


def test_sidebar_holds_contact_skills_certifications() -> None:
    doc = build_document(make_job(), "two_column_sidebar", THEME)

    columns = find_columns(doc)
    assert len(columns) == 1
    left = _nested_strings(columns[0].left)
    assert columns[0].left_fraction == pytest.approx(0.34)
    assert columns[0].left_shade_hex
    for value in ("Personal Information", "Makati", "Core Competencies", "front desk operations",
                  "Licenses & Certifications", "TESDA Front Office NC II"):
        assert value in left
    assert "Work Experience" not in left
    assert "Front Desk Associate" not in left


def test_banner_contains_contact_lines_verbatim() -> None:
    doc = build_document(make_job(), "header_banner", THEME)

    banners = find_banners(doc)
    assert len(banners) == 1
    lines = banners[0].lines
    for value in ("Maria Cristina D. Villanueva", "Makati", "Single"):
        assert value in lines


def test_photo_layout_has_one_placeholder() -> None:
    doc = build_document(make_job(), "photo_placeholder", THEME)

    placeholders = find_placeholders(doc)
    assert len(placeholders) == 1
    assert placeholders[0].width_mm == pytest.approx(32.0)
    assert placeholders[0].png


def test_table_layouts_use_tables() -> None:
    for layout in ("table_experience", "timeline"):
        doc = build_document(make_job(), layout, THEME)
        assert any(isinstance(block, Table) for block in doc.blocks)


def test_timeline_first_column_is_narrow() -> None:
    doc = build_document(make_job(), "timeline", THEME)

    tables = [block for block in doc.blocks if isinstance(block, Table)]
    assert tables
    assert tables[0].col_fractions[0] == pytest.approx(0.18)


def test_unknown_layout_and_docx_textboxes_raise_value_error() -> None:
    with pytest.raises(ValueError):
        build_document(make_job(), "nope", THEME)
    with pytest.raises(ValueError):
        build_document(make_job(), "docx_textboxes", THEME)


def test_resume_without_experience_section_still_builds() -> None:
    names = {**SECTION_NAMES, "experience": None}
    job = make_job(
        sections=tuple(section for section in SECTIONS if section.heading != "Work Experience"),
        section_names=names,
    )

    for layout in BLOCK_LAYOUTS:
        doc = build_document(job, layout, THEME)
        assert sorted(document_strings(doc)) == sorted(all_strings(job))


def test_empty_section_lines_are_dropped_without_dropping_the_heading() -> None:
    job = make_job(
        sections=(
            Section("Personal Information", ("Maria",)),
            Section("Skills", ("", "   ", "front desk operations")),
        )
    )

    for layout in BLOCK_LAYOUTS:
        doc = build_document(job, layout, THEME)
        strings = document_strings(doc)
        assert "Skills" in strings
        assert "front desk operations" in strings
        assert "" not in strings


def test_same_job_and_theme_give_same_document() -> None:
    job = make_job()

    assert build_document(job, "table_experience", THEME) == build_document(
        job, "table_experience", THEME
    )


def test_document_strings_are_ordered_by_block() -> None:
    doc = build_document(make_job(), "single_column", THEME)

    assert document_strings(doc)[0] == "Personal Information"
