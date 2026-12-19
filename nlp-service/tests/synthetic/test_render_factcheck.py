"""Tests for the fact survival check."""
from __future__ import annotations

import random
import unicodedata

from training.synthetic.render.factcheck import (
    check_clean_render,
    missing_strings,
    normalize,
)
from training.synthetic.render.jobs import RenderJob, RenderPlan, Section


def make_job(sections=None) -> RenderJob:
    return RenderJob(
        id="app_0001",
        sections=sections
        if sections is not None
        else (
            Section("Personal Information", ("Maria Cristina D. Villanueva", "Makati")),
            Section("Work Experience", ("Front Desk Associate", "Azure Palm Suites")),
        ),
        plan=RenderPlan("train", "single_column", "native_pdf", "pdf", "clean"),
        section_names={},
        text="text",
    )


def test_normalize_collapses_whitespace_and_applies_nfc() -> None:
    decomposed = unicodedata.normalize("NFD", "Muñoz")

    assert normalize("  a \n\t b  ") == "a b"
    assert normalize(decomposed) == "Muñoz"


def test_all_present_returns_empty_list() -> None:
    job = make_job()
    extracted = "Personal Information Maria Cristina D. Villanueva Makati Work Experience Front Desk Associate Azure Palm Suites"

    assert missing_strings(extracted, job) == []


def test_missing_line_is_reported() -> None:
    job = make_job()

    missing = missing_strings("Maria Cristina D. Villanueva Makati Front Desk Associate", job)

    assert "Azure Palm Suites" in missing
    assert "Personal Information" in missing


def test_whitespace_and_line_wrap_differences_do_not_fail() -> None:
    job = make_job()
    extracted = "Maria   Cristina D.\nVillanueva\tMakati Front Desk\nAssociate Azure Palm Suites Personal\nInformation Work Experience"

    assert missing_strings(extracted, job) == []


def test_nfc_and_decomposed_accents_match() -> None:
    composed = unicodedata.normalize("NFC", "Muñoz")
    decomposed = unicodedata.normalize("NFD", "Muñoz")
    job = make_job(sections=(Section("Personal Information", (composed,)),))

    assert missing_strings(f"Personal Information {decomposed}", job) == []


def test_order_does_not_matter() -> None:
    job = make_job()
    extracted = "Azure Palm Suites Front Desk Associate Work Experience Makati Maria Cristina D. Villanueva Personal Information"

    assert missing_strings(extracted, job) == []


def test_check_clean_render_detects_a_dropped_line_in_a_real_pdf() -> None:
    from training.synthetic.render.blocks import Document, Heading, Para, choose_theme
    from training.synthetic.render.fonts import find_fonts
    from training.synthetic.render.pdf_backend import render_pdf

    sans, serif = find_fonts()
    theme = choose_theme(random.Random(1), "single_column", sans, serif, "Front Desk Associate")

    dropped = Document(
        blocks=(Heading("Work Experience"), Para("Front Desk")), theme=theme
    )

    missing = check_clean_render(render_pdf(dropped), "pdf", RenderJob(
        id="app_0001",
        sections=(Section("Work Experience", ("Front Desk Associate",)),),
        plan=RenderPlan("train", "single_column", "native_pdf", "pdf", "clean"),
        section_names={},
        text="text",
    ))

    assert missing == ["Front Desk Associate"]


def test_check_clean_render_passes_a_complete_pdf() -> None:
    from training.synthetic.render.blocks import Document, Heading, Para, choose_theme
    from training.synthetic.render.fonts import find_fonts
    from training.synthetic.render.pdf_backend import render_pdf

    sans, serif = find_fonts()
    theme = choose_theme(random.Random(1), "single_column", sans, serif, "Front Desk Associate")
    job = make_job(sections=(Section("Work Experience", ("Front Desk Associate",)),))

    data = render_pdf(
        Document(blocks=(Heading("Work Experience"), Para("Front Desk Associate")), theme=theme)
    )

    assert check_clean_render(data, "pdf", job) == []


def test_check_clean_render_rejects_unknown_extension() -> None:
    import pytest

    with pytest.raises(ValueError):
        check_clean_render(b"data", "txt", make_job())
