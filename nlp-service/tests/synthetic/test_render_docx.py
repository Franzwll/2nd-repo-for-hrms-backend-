"""Tests for the python-docx backend."""
from __future__ import annotations

import random
import zipfile
from io import BytesIO

import pytest

from training.synthetic.render.blocks import Theme, choose_theme
from training.synthetic.render.docx_backend import (
    extract_docx_text,
    render_docx,
)
from training.synthetic.render.fonts import find_fonts
from training.synthetic.render.jobs import RenderJob, RenderPlan, Section
from training.synthetic.render.layouts import BLOCK_LAYOUTS, build_document

SECTION_NAMES = {
    "experience": "Work Experience",
    "education": "Education",
    "skills": "Core Competencies",
    "certifications": "Licenses & Certifications",
    "personal_details": "Personal Information",
}


def make_job(sections=None, **overrides) -> RenderJob:
    defaults = {
        "id": "app_0001",
        "sections": sections
        if sections is not None
        else (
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
        ),
        "plan": RenderPlan("train", "single_column", "docx", "docx", "clean"),
        "section_names": SECTION_NAMES,
        "text": "text",
    }
    defaults.update(overrides)
    return RenderJob(**defaults)


def norm(text: str) -> str:
    return " ".join(text.split())


def strings_of(job: RenderJob) -> list[str]:
    values: list[str] = []
    for section in job.sections:
        values.append(section.heading)
        values.extend(line for line in section.lines if line.strip())
    return values


def theme_for(job: RenderJob, layout: str = "single_column") -> Theme:
    sans, serif = find_fonts()
    return choose_theme(random.Random(11), layout, sans, serif, " ".join(strings_of(job)))


@pytest.mark.parametrize("layout", BLOCK_LAYOUTS)
def test_every_string_survives_extraction(layout: str) -> None:
    job = make_job()

    docx = render_docx(build_document(job, layout, theme_for(job, layout)))

    extracted = norm(extract_docx_text(docx))
    for value in strings_of(job):
        assert norm(value) in extracted, value


def test_markup_characters_and_unicode_render_literally() -> None:
    markup = 'R&D <Lead> & "QA"'
    unicode_line = "Muñoz Ñ é – ‑ ’"
    job = make_job(sections=(Section("Personal Information", (markup, unicode_line)),))

    extracted = norm(extract_docx_text(render_docx(build_document(job, "single_column", theme_for(job)))))

    assert norm(markup) in extracted
    assert norm(unicode_line) in extracted


def test_long_resume_keeps_all_lines() -> None:
    lines: list[str] = []
    for index in range(14):
        lines.extend(
            (
                f"Front Desk Associate {index}",
                f"Azure Palm Suites {index}",
                "Handled guest check-in and check-out",
                "Balanced the cashier till at shift end",
                "Logged guest requests in the property system",
                "Escalated maintenance faults to engineering",
                "",
            )
        )
    job = make_job(sections=(Section("Work Experience", tuple(lines)),))

    extracted = norm(extract_docx_text(render_docx(build_document(job, "table_experience", theme_for(job)))))

    for value in strings_of(job):
        assert norm(value) in extracted, value


@pytest.mark.parametrize("layout", ("two_column_sidebar", "table_experience", "timeline"))
def test_table_layouts_use_word_tables(layout: str) -> None:
    job = make_job()

    docx = render_docx(build_document(job, layout, theme_for(job, layout)))

    with zipfile.ZipFile(BytesIO(docx)) as archive:
        xml = archive.read("word/document.xml").decode("utf-8")
    assert "<w:tbl>" in xml


def test_same_document_gives_identical_document_xml() -> None:
    job = make_job()
    theme = theme_for(job)

    def document_xml(data: bytes) -> bytes:
        with zipfile.ZipFile(BytesIO(data)) as archive:
            return archive.read("word/document.xml")

    first = render_docx(build_document(job, "single_column", theme))
    second = render_docx(build_document(job, "single_column", theme))

    assert document_xml(first) == document_xml(second)


def test_core_properties_are_fixed() -> None:
    from docx import Document

    job = make_job()

    docx = render_docx(build_document(job, "single_column", theme_for(job)))

    reopen = Document(BytesIO(docx))
    assert reopen.core_properties.created.isoformat().startswith("2026-12-01")
    assert reopen.core_properties.modified.isoformat().startswith("2026-12-01")


def test_photo_placeholder_is_embedded_image() -> None:
    job = make_job()

    docx = render_docx(build_document(job, "photo_placeholder", theme_for(job)))

    with zipfile.ZipFile(BytesIO(docx)) as archive:
        media = [name for name in archive.namelist() if name.startswith("word/media/")]
    assert media
