"""Regression tests: tall section entries must split into page-sized table rows."""
from __future__ import annotations

import random

import pytest

from training.synthetic.render.blocks import choose_theme
from training.synthetic.render.factcheck import check_clean_render
from training.synthetic.render.fonts import find_fonts
from training.synthetic.render.jobs import RenderJob, RenderPlan, Section
from training.synthetic.render.layouts import build_document, document_strings
from training.synthetic.render.pdf_backend import render_pdf

SECTION_NAMES = {
    "experience": "Work Experience",
    "education": "Education",
    "skills": "Skills",
    "certifications": "Certifications",
    "personal_details": "Personal Information",
}


def _job(lines: tuple[str, ...]) -> RenderJob:
    return RenderJob(
        id="app_9001",
        sections=(
            Section("Personal Information", ("Melinda Panganiban", "Tagaytay")),
            Section("Work Experience", lines),
            Section("Skills", ("Front Office Operations",)),
        ),
        plan=RenderPlan("train", "table_experience", "native_pdf", "pdf", "clean"),
        section_names=SECTION_NAMES,
        text=" ".join(lines),
    )


def _render(job: RenderJob, layout: str) -> tuple[bytes, list[str]]:
    sans, serif = find_fonts()
    theme = choose_theme(
        random.Random("layout-split-test"),
        layout,
        sans,
        serif,
        job.text,
    )
    document = build_document(job, layout, theme)
    plan_strings = document_strings(document)
    assert all(line in plan_strings for line in job.sections[1].lines)

    data = render_pdf(document)
    return data, check_clean_render(data, "pdf", job)


def _ten_jobs_without_blank_lines() -> tuple[str, ...]:
    lines: list[str] = []
    for index in range(10):
        lines.extend(
            (
                f"Front Desk Receptionist {index}",
                f"Azure Palm Suites {index}",
                "Quezon City",
                f"20{10 + index}-01",
                f"20{11 + index}-02",
                "Handled guest check-in and check-out",
                "Coordinated shift handoffs",
            )
        )
    return tuple(lines)


@pytest.mark.parametrize("layout", ["table_experience", "timeline"])
def test_ten_jobs_without_blank_lines_render_with_every_string(layout):
    job = _job(_ten_jobs_without_blank_lines())
    _, missing = _render(job, layout)
    assert missing == []


@pytest.mark.parametrize("layout", ["table_experience", "timeline"])
def test_sixty_line_single_entry_renders_with_every_string(layout):
    lines = tuple(f"Duty line {index:02d}: handled the daily shift log" for index in range(60))
    job = _job(lines)
    _, missing = _render(job, layout)
    assert missing == []
