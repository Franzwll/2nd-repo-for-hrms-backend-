"""Tests for the DOCX floating text box layout."""
from __future__ import annotations

import random
import zipfile
from io import BytesIO

from docx import Document as WordDocument

from training.synthetic.render.blocks import choose_theme
from training.synthetic.render.docx_backend import extract_docx_text
from training.synthetic.render.docx_textbox import render_docx_textboxes
from training.synthetic.render.fonts import find_fonts
from training.synthetic.render.jobs import RenderJob, RenderPlan, Section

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
    )),
    Section("Education", ("BS in Hospitality Management", "Bayview Institute of Hospitality")),
    Section("Core Competencies", ("front desk operations", "guest engagement")),
    Section("Licenses & Certifications", ("TESDA Front Office NC II", "TESDA")),
    Section("Awards & Projects", ("Employee of the Month", "2023")),
)


def make_job(sections=SECTIONS) -> RenderJob:
    return RenderJob(
        id="app_0001",
        sections=sections,
        plan=RenderPlan("train", "docx_textboxes", "docx", "docx", "clean"),
        section_names=SECTION_NAMES,
        text="text",
    )


def norm(text: str) -> str:
    return " ".join(text.split())


def strings_of(job: RenderJob) -> list[str]:
    values: list[str] = []
    for section in job.sections:
        values.append(section.heading)
        values.extend(line for line in section.lines if line.strip())
    return values


def theme_for(job: RenderJob):
    sans, serif = find_fonts()
    return choose_theme(random.Random(3), "docx_textboxes", sans, serif, " ".join(strings_of(job)))


def test_every_heading_and_line_survives_extraction() -> None:
    job = make_job()

    data = render_docx_textboxes(job, theme_for(job))

    lines = [line for line in extract_docx_text(data).split("\n") if line.strip()]
    assert sorted(lines) == sorted(strings_of(job))


def test_document_xml_contains_two_anchored_text_boxes() -> None:
    job = make_job()

    data = render_docx_textboxes(job, theme_for(job))

    with zipfile.ZipFile(BytesIO(data)) as archive:
        xml = archive.read("word/document.xml").decode("utf-8")
    assert xml.count("<wp:anchor") == 2
    assert xml.count("<wps:txbx>") == 2


def test_file_reopens_with_python_docx() -> None:
    job = make_job()

    data = render_docx_textboxes(job, theme_for(job))

    reopened = WordDocument(BytesIO(data))
    assert reopened.paragraphs is not None


def test_markup_characters_and_unicode_render_literally() -> None:
    markup = 'R&D <Lead> & "QA"'
    unicode_line = "Muñoz Ñ é – ‑ ’"
    job = make_job(sections=(Section("Personal Information", (markup, unicode_line)),))

    extracted = norm(extract_docx_text(render_docx_textboxes(job, theme_for(job))))

    assert norm(markup) in extracted
    assert norm(unicode_line) in extracted


def test_sidebar_content_lands_in_the_left_box() -> None:
    job = make_job()

    data = render_docx_textboxes(job, theme_for(job))

    with zipfile.ZipFile(BytesIO(data)) as archive:
        xml = archive.read("word/document.xml").decode("utf-8")
    left_box = xml.split("<wp:anchor", 2)[1]
    assert "EEF1F5" in left_box.upper()
    assert "Personal Information" in left_box
    assert "Core Competencies" in left_box
    assert "Front Desk Associate" not in left_box


def test_core_properties_are_fixed() -> None:
    job = make_job()

    reopened = WordDocument(BytesIO(render_docx_textboxes(job, theme_for(job))))

    assert reopened.core_properties.created.isoformat().startswith("2026-12-01")
    assert reopened.core_properties.modified.isoformat().startswith("2026-12-01")
