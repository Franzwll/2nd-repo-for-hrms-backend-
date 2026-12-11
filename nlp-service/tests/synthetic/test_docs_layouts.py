"""Tests for the supporting-document PDF layout engine."""
from __future__ import annotations

import io
import random
import re

import pytest
from pypdf import PdfReader

from training.synthetic.documents.doc_catalog import (
    DOC_KINDS,
    DOC_LAYOUT_POOLS,
    DOC_TITLES,
    FORBIDDEN_PHRASES,
    LETTERHEAD_STREETS,
    SIGNATORIES,
)
from training.synthetic.documents.layouts import choose_doc_theme, format_issue_date
from training.synthetic.documents.pdf_docs import draw_document
from training.synthetic.render.fonts import find_fonts
from training.synthetic.render.pdf_backend import extract_pdf_text, pdf_page_count

ALL_PRESETS = [
    (kind, split, layout)
    for kind in DOC_KINDS
    for split, layouts in DOC_LAYOUT_POOLS[kind].items()
    for layout in layouts
]
LANDSCAPE = {"tor_banded", "cred_wide"}
FOOTER = "Synthetic test document – fictional data"

FACTS_BY_KIND = {
    "coe": {
        "NAME": "Maria Santos Dela Cruz",
        "EMPLOYER": "Azure Palm Suites",
        "TITLE": "Front Desk Receptionist",
        "START": "Mar 2022",
        "END": "May 2024",
    },
    "diploma": {
        "NAME": "Maria Santos Dela Cruz",
        "DEGREE": "BS in Hospitality Management",
        "SCHOOL": "Bayview Institute of Hospitality",
        "END_YEAR": "2022",
    },
    "tor": {
        "NAME": "Maria Santos Dela Cruz",
        "DEGREE": "BS in Hospitality Management",
        "SCHOOL": "Bayview Institute of Hospitality",
        "START_YEAR": "2018",
        "END_YEAR": "2022",
    },
    "credential": {
        "NAME": "Maria Santos Dela Cruz",
        "CERTIFICATION": "Housekeeping NC II",
        "ISSUER": "Laguna Facilities Skills Center",
        "YEAR": "2021",
    },
}


def _normalize(text: str) -> str:
    return " ".join(text.casefold().split())


def _row(kind: str, layout: str, split: str, facts: dict, date_style: str = "iso") -> dict:
    return {
        "doc_id": f"app_0001-{kind}-1",
        "applicant_id": "app_0001",
        "kind": kind,
        "split": split,
        "layout": layout,
        "facts": facts,
        "style": {
            "tone": "formal",
            "language_mix": "english",
            "date_style": date_style,
            "signatory": SIGNATORIES[split][0].name,
            "reference_no": "COE-2024-1234",
            "issue_date": "2025-01-16",
        },
    }


def _paragraphs(kind: str, facts: dict) -> tuple[str, ...]:
    if kind == "coe":
        return (
            f"This letter confirms that {facts['NAME']} worked at {facts['EMPLOYER']} "
            f"as {facts['TITLE']} from {facts['START']} to {facts['END']}.",
        )
    if kind == "diploma":
        return (
            f"This diploma is awarded to {facts['NAME']} for {facts['DEGREE']} "
            f"at {facts['SCHOOL']}, completed in {facts['END_YEAR']}.",
        )
    if kind == "tor":
        return (
            f"This transcript belongs to {facts['NAME']} for {facts['DEGREE']} "
            f"at {facts['SCHOOL']} from {facts['START_YEAR']} to {facts['END_YEAR']}.",
        )
    return (
        f"This certificate confirms that {facts['NAME']} completed "
        f"{facts['CERTIFICATION']} from {facts['ISSUER']} in {facts['YEAR']}.",
    )


def _theme(text: str, seed: int = 7):
    sans, serif = find_fonts()
    return choose_doc_theme(random.Random(seed), sans, serif, text)


def _draw(
    kind: str,
    layout: str,
    split: str,
    paragraphs: tuple[str, ...] | None = None,
    closing: str = "Issued upon request.",
    date_style: str = "iso",
    seed: int = 7,
    tor_row_count: int | None = None,
):
    facts = dict(FACTS_BY_KIND[kind])
    row = _row(kind, layout, split, facts, date_style=date_style)
    paras = paragraphs if paragraphs is not None else _paragraphs(kind, facts)
    all_text = " ".join(paras) + " " + closing + " " + FOOTER + " ".join(facts.values())
    theme = _theme(all_text, seed)
    data = draw_document(
        row, paras, closing, theme, random.Random(seed), tor_row_count=tor_row_count
    )
    return data, row, facts


def _page_texts(data: bytes) -> list[str]:
    import pypdfium2 as pdfium

    document = pdfium.PdfDocument(data)
    try:
        pages = []
        for page in document:
            textpage = page.get_textpage()
            try:
                pages.append(textpage.get_text_bounded() or "")
            finally:
                textpage.close()
        return pages
    finally:
        document.close()


@pytest.mark.parametrize(("kind", "split", "layout"), ALL_PRESETS)
def test_renders_and_every_printed_fact_survives_text_extraction(kind, split, layout):
    closing = "Thank you for reading."
    data, row, facts = _draw(kind, layout, split, closing=closing)
    extracted = _normalize(extract_pdf_text(data))
    for value in facts.values():
        assert _normalize(value) in extracted
    assert _normalize(row["style"]["reference_no"]) in extracted or kind != "credential"
    assert any(_normalize(title) in extracted for title in DOC_TITLES[kind])
    if kind == "coe" and layout == "coe_letterhead":
        assert any(street.casefold() in extracted for street in LETTERHEAD_STREETS)


@pytest.mark.parametrize(("kind", "split", "layout"), ALL_PRESETS)
def test_footer_on_every_page(kind, split, layout):
    data, _, _ = _draw(kind, layout, split)
    pages = _page_texts(data)
    assert pages
    for page in pages:
        assert _normalize(FOOTER) in _normalize(page)


@pytest.mark.parametrize(("kind", "split", "layout"), ALL_PRESETS)
def test_signature_is_text_and_a_line_only(kind, split, layout):
    data, row, _ = _draw(kind, layout, split)
    extracted = extract_pdf_text(data)
    assert row["style"]["signatory"] in extracted
    title = SIGNATORIES[split][0].title_by_kind[kind]
    assert title in extracted
    reader = PdfReader(io.BytesIO(data))
    images = 0
    for page in reader.pages:
        resources = page.get("/Resources") or {}
        xobjects = resources.get("/XObject") or {}
        for ref in xobjects.values():
            obj = ref.get_object()
            if obj.get("/Subtype") == "/Image":
                images += 1
    assert images == 0


@pytest.mark.parametrize(("kind", "split", "layout"), ALL_PRESETS)
def test_landscape_and_portrait_follow_the_preset(kind, split, layout):
    data, _, _ = _draw(kind, layout, split)
    page = PdfReader(io.BytesIO(data)).pages[0]
    width = float(page.mediabox.width)
    height = float(page.mediabox.height)
    if layout in LANDSCAPE:
        assert width > height
    else:
        assert height > width


def test_tor_flows_to_multiple_pages_with_header_repeated_and_no_lost_rows():
    data, _, _ = _draw("tor", "tor_standard", "train", tor_row_count=36)
    assert pdf_page_count(data) >= 2
    pages = _page_texts(data)
    for page in pages:
        normalized = _normalize(page)
        assert "course" in normalized
        assert "grade" in normalized
    extracted = _normalize(extract_pdf_text(data))
    codes = ["hosp 101", "hosp 102", "hosp 201", "hosp 202", "hosp 203"]
    assert sum(extracted.count(code) for code in codes) >= 10


def test_unicode_and_markup_characters_render_literally():
    facts = dict(FACTS_BY_KIND["coe"])
    facts["NAME"] = "Muñoz, R&D <Lead>"
    paragraphs = (
        f"This letter confirms that {facts['NAME']} worked at {facts['EMPLOYER']} "
        f"as {facts['TITLE']} from {facts['START']} to {facts['END']}.",
    )
    data, _, _ = _draw("coe", "coe_plain", "train", paragraphs=paragraphs)
    extracted = _normalize(extract_pdf_text(data))
    assert "muñoz" in extracted
    assert "r&d <lead>" in extracted


def test_long_unbroken_token_is_not_split():
    token = "A" * 70
    paragraphs = (f"Reference token {token} appears in this record.",)
    data, _, _ = _draw("coe", "coe_plain", "train", paragraphs=paragraphs)
    extracted = _normalize(extract_pdf_text(data))
    assert token.lower() in extracted


def test_same_inputs_give_identical_bytes():
    first, _, _ = _draw("diploma", "diploma_classic", "train", seed=11)
    second, _, _ = _draw("diploma", "diploma_classic", "train", seed=11)
    assert first == second


def test_rendered_text_contains_no_forbidden_phrases():
    for kind in DOC_KINDS:
        layout = DOC_LAYOUT_POOLS[kind]["train"][0]
        data, _, facts = _draw(kind, layout, "train")
        extracted = extract_pdf_text(data).casefold()
        fact_text = " ".join(facts.values()).casefold()
        for phrase in FORBIDDEN_PHRASES:
            if phrase in fact_text:
                continue
            assert phrase not in extracted, (kind, phrase)


@pytest.mark.parametrize(
    ("style", "expected"),
    [
        ("iso", "2025-01-16"),
        ("mon_yyyy", "16 Jan 2025"),
        ("month_yyyy", "January 16, 2025"),
        ("mm_yyyy", "01/16/2025"),
    ],
)
def test_issue_date_formats_follow_date_style(style, expected):
    assert format_issue_date("2025-01-16", style) == expected
    paragraphs = ("This record was issued on {ISSUE_DATE} for the named holder.",)
    data, _, _ = _draw(
        "coe", "coe_plain", "train", paragraphs=paragraphs, date_style=style
    )
    assert expected in extract_pdf_text(data)


def test_issue_date_iso_string_in_text_is_reformatted():
    paragraphs = ("This record was issued on 2025-01-16 for the named holder.",)
    data, _, _ = _draw(
        "coe", "coe_plain", "train", paragraphs=paragraphs, date_style="mon_yyyy"
    )
    extracted = extract_pdf_text(data)
    assert "16 Jan 2025" in extracted
    assert "2025-01-16" not in extracted


def _signature_page(pages: list[str], row: dict) -> int:
    name = row["style"]["signatory"]
    matches = [index for index, page in enumerate(pages) if name in page]
    assert len(matches) == 1, matches
    return matches[0]


@pytest.mark.parametrize(
    "row_count", [24, 28, 29, 36, 64, 65, 72, 100, 101, 136, 137, 172, 173]
)
def test_tor_signature_stays_with_last_grade_rows(row_count):
    data, row, _ = _draw("tor", "tor_standard", "train", tor_row_count=row_count)
    pages = _page_texts(data)
    index = _signature_page(pages, row)
    assert "Registrar" in pages[index]
    grade_rows = len(re.findall(r"\b(?:HOSP|TOUR|BUS|FAC) \d{3}\b", pages[index]))
    assert grade_rows >= 2, (row_count, index + 1, grade_rows)


_NON_TOR_PRESETS = [
    (kind, split, layout)
    for kind in DOC_KINDS
    if kind != "tor"
    for split, layouts in DOC_LAYOUT_POOLS[kind].items()
    for layout in layouts
]


@pytest.mark.parametrize(("kind", "split", "layout"), _NON_TOR_PRESETS)
def test_long_wording_signature_never_alone_on_page(kind, split, layout):
    paragraphs = tuple(
        (f"uniqueword{index} " + "filler text for the record " * 30)[:600]
        for index in range(3)
    )
    data, row, _ = _draw(kind, layout, split, paragraphs=paragraphs)
    pages = _page_texts(data)
    index = _signature_page(pages, row)
    title = SIGNATORIES[split][0].title_by_kind[kind]
    assert title in pages[index]
    assert "uniqueword2" in _normalize(pages[index])
