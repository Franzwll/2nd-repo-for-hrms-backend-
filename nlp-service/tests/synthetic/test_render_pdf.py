"""Tests for the ReportLab PDF backend."""
from __future__ import annotations

import io
import random

import pytest

from training.synthetic.render.blocks import Document, Para, Theme, choose_theme
from training.synthetic.render.fonts import FontsNotFound, family_covers, find_fonts
from training.synthetic.render.jobs import RenderJob, RenderPlan, Section
from training.synthetic.render.layouts import BLOCK_LAYOUTS, build_document
from training.synthetic.render.pdf_backend import (
    extract_pdf_text,
    pdf_page_count,
    render_pdf,
)

SECTION_NAMES = {
    "experience": "Work Experience",
    "education": "Education",
    "skills": "Core Competencies",
    "certifications": "Licenses & Certifications",
    "personal_details": "Personal Information",
}


def _plan(layout: str = "single_column", quality: str = "clean") -> RenderPlan:
    return RenderPlan("train", layout, "native_pdf", "pdf", quality)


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
        "plan": _plan(),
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
    try:
        sans, serif = find_fonts()
    except FontsNotFound as exc:
        pytest.skip(f"no usable fonts: {exc}")
    return choose_theme(random.Random(11), layout, sans, serif, " ".join(strings_of(job)))


@pytest.mark.parametrize("layout", BLOCK_LAYOUTS)
def test_every_string_survives_text_extraction(layout: str) -> None:
    job = make_job()

    pdf = render_pdf(build_document(job, layout, theme_for(job, layout)))

    extracted = norm(extract_pdf_text(pdf))
    for value in strings_of(job):
        assert norm(value) in extracted, value


def test_markup_characters_render_literally() -> None:
    line = 'R&D <Lead> & "QA"'
    job = make_job(sections=(Section("Work Experience", (line,)),))

    pdf = render_pdf(build_document(job, "single_column", theme_for(job)))

    assert norm(line) in norm(extract_pdf_text(pdf))


def test_unicode_survives() -> None:
    line = "Muñoz Ñ – ‑ ’ é"
    job = make_job(sections=(Section("Personal Information", (line,)),))
    theme = theme_for(job)
    if not family_covers(theme.sans, line) and not family_covers(theme.serif, line):
        pytest.skip("no font on this machine covers the typographic sample")

    pdf = render_pdf(build_document(job, "single_column", theme))

    assert norm(line) in norm(extract_pdf_text(pdf))


def test_long_email_in_sidebar_is_not_split() -> None:
    email = "patriciaosorio345@example.com"
    token = "abcdefghijklmnopqrstuvwxyz0123456789abcd"
    job = make_job(
        sections=(Section("Personal Information", (email, token, "Makati")),),
        plan=_plan("two_column_sidebar"),
    )

    pdf = render_pdf(build_document(job, "two_column_sidebar", theme_for(job, "two_column_sidebar")))

    extracted = norm(extract_pdf_text(pdf))
    assert email in extracted
    assert token in extracted


def test_long_resume_flows_to_more_pages_without_losing_lines() -> None:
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
                "Briefed the incoming shift on open items",
                "",
            )
        )
    job = make_job(sections=(Section("Work Experience", tuple(lines)),))

    pdf = render_pdf(build_document(job, "single_column", theme_for(job)))

    assert pdf_page_count(pdf) >= 2
    extracted = norm(extract_pdf_text(pdf))
    for value in strings_of(job):
        assert norm(value) in extracted


def test_two_column_sidebar_long_resume_flows() -> None:
    lines: list[str] = []
    for index in range(14):
        lines.extend(
            (
                f"Front Desk Associate {index}",
                f"Azure Palm Suites {index}",
                "Handled guest check-in and check-out",
                "Balanced the cashier till at shift end",
                "",
            )
        )
    job = make_job(
        sections=(
            Section("Personal Information", ("Maria Cristina D. Villanueva", "Makati")),
            Section("Work Experience", tuple(lines)),
        )
    )

    pdf = render_pdf(build_document(job, "two_column_sidebar", theme_for(job, "two_column_sidebar")))

    assert pdf_page_count(pdf) >= 2
    extracted = norm(extract_pdf_text(pdf))
    for value in strings_of(job):
        assert norm(value) in extracted


def test_same_document_gives_identical_bytes() -> None:
    job = make_job()
    theme = theme_for(job)

    first = render_pdf(build_document(job, "table_experience", theme))
    second = render_pdf(build_document(job, "table_experience", theme))

    assert first == second


def test_page_count_counts_pages() -> None:
    job = make_job()

    pdf = render_pdf(build_document(job, "single_column", theme_for(job)))

    assert pdf_page_count(pdf) >= 1


def test_raw_document_with_nested_blocks_renders() -> None:
    job = make_job()
    doc = Document(blocks=(Para("plain line"),), theme=theme_for(job))

    assert norm("plain line") in norm(extract_pdf_text(render_pdf(doc)))


def _sidebar_gaps(pdf: bytes) -> tuple[float, float]:
    """Return (left ink to edge, edge to right ink) for the shaded sidebar."""
    import pdfplumber

    with pdfplumber.open(io.BytesIO(pdf)) as document:
        page = document.pages[0]
        bands = [
            rect
            for rect in page.rects
            if rect["x1"] - rect["x0"] > 40 and rect["bottom"] - rect["top"] > 40
        ]
        assert bands, "no sidebar shading rect"
        edge = max(bands, key=lambda rect: rect["bottom"] - rect["top"])["x1"]
        words = page.extract_words()
        left = [word for word in words if word["x1"] <= edge + 0.5]
        right = [word for word in words if word["x0"] >= edge - 0.5]
        assert left and right, "both columns need text"
        return edge - max(word["x1"] for word in left), min(word["x0"] for word in right) - edge


def _sidebar_job() -> RenderJob:
    email = "abcdefghijklmnopqrstuvwxyz0123456789abcd"
    assert len(email) == 40
    return make_job(
        sections=(
            Section("Personal Information", (email, "Makati")),
            Section(
                "Work Experience",
                ("Front Desk Associate", "Azure Palm Suites", "Handled guest check-in"),
            ),
        ),
        plan=_plan("two_column_sidebar"),
    )


def test_sidebar_gutter_at_least_12pt() -> None:
    job = _sidebar_job()

    pdf = render_pdf(build_document(job, "two_column_sidebar", theme_for(job, "two_column_sidebar")))

    _, gutter = _sidebar_gaps(pdf)
    assert gutter >= 12.0 - 0.5


def test_sidebar_text_padding_at_least_8pt() -> None:
    job = _sidebar_job()

    pdf = render_pdf(build_document(job, "two_column_sidebar", theme_for(job, "two_column_sidebar")))

    padding, _ = _sidebar_gaps(pdf)
    assert padding >= 8.0 - 0.5


def test_all_strings_still_survive() -> None:
    job = _sidebar_job()

    pdf = render_pdf(build_document(job, "two_column_sidebar", theme_for(job, "two_column_sidebar")))

    extracted = norm(extract_pdf_text(pdf))
    for value in strings_of(job):
        assert norm(value) in extracted, value
