"""PDF layout engine for the 15 supporting-document presets."""
from __future__ import annotations

from collections.abc import Sequence
import io
import random
import re
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.platypus import (
    HRFlowable,
    KeepTogether,
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from training.synthetic.documents.doc_catalog import DOC_TITLES, SIGNATORIES
from training.synthetic.documents.layouts import (
    FOOTER_TEXT,
    PRESETS,
    DocTheme,
    format_issue_date,
    letterhead_lines,
    tor_rows,
)
from training.synthetic.render.fonts import family_covers, register_pdf_fonts

MIN_FONT_PT = 7.0
_TEXT_HEX = "#1A1A1A"
_FALLBACK_TITLES = {
    "diploma": "Registrar",
    "tor": "Registrar",
    "credential": "Training Director",
    "coe": "Human Resources Manager",
}


def _flow_height(flowable, width: float, frame_height: float) -> float:
    try:
        height = float(flowable.wrap(width, frame_height)[1])
    except Exception:
        return 0.0
    for method_name in ("getSpaceBefore", "getSpaceAfter"):
        method = getattr(flowable, method_name, None)
        if callable(method):
            try:
                height += float(method())
            except Exception:
                pass
    return height


def _signatory_title(row: dict) -> str:
    kind = row["kind"]
    name = row.get("style", {}).get("signatory", "")
    for signatory in SIGNATORIES.get(row.get("split", ""), ()):
        if signatory.name == name:
            return signatory.title_by_kind.get(kind, _FALLBACK_TITLES.get(kind, ""))
    return _FALLBACK_TITLES.get(kind, "")


def _apply_issue_date(texts: Sequence[str], row: dict) -> tuple[str, ...]:
    style = row.get("style") or {}
    issue_date = style.get("issue_date")
    if not issue_date:
        return tuple(texts)
    formatted = format_issue_date(str(issue_date), str(style.get("date_style", "iso")))
    return tuple(
        text.replace("{ISSUE_DATE}", formatted).replace(str(issue_date), formatted)
        for text in texts
    )


def _para(text: str, style: ParagraphStyle, width: float) -> Paragraph:
    """Paragraph that shrinks a long token to fit, down to a 7 pt floor."""
    size = style.fontSize
    tokens = text.split()
    if tokens and width > 0:
        widest = max(
            tokens,
            key=lambda token: pdfmetrics.stringWidth(token, style.fontName, size),
        )
        needed = pdfmetrics.stringWidth(widest, style.fontName, size)
        if needed > width:
            size = max(MIN_FONT_PT, size * width / needed)
    if size < style.fontSize:
        style = ParagraphStyle(
            f"{style.name}-{size:.2f}",
            parent=style,
            fontSize=size,
            leading=size * (style.leading / style.fontSize),
        )
    return Paragraph(escape(text), style)


def _draw_document_once(
    row: dict,
    paragraphs: Sequence[str],
    closing: str,
    theme: DocTheme,
    rng: random.Random,
    tor_row_count: int | None = None,
    force_tail_split: bool = False,
) -> bytes:
    """Render one supporting document PDF for the row's layout preset."""
    register_pdf_fonts((theme.sans, theme.serif))
    kind = row["kind"]
    layout = row["layout"]
    spec = PRESETS[layout]
    family = theme.serif if spec.font == "serif" else theme.sans
    accent = colors.HexColor(theme.accent_hex)
    border_color = colors.HexColor(theme.border_hex)

    body_size = 9.5 if spec.compact else 11.0
    leading = body_size * 1.45
    body = ParagraphStyle(
        "doc-body",
        fontName=family.name,
        fontSize=body_size,
        leading=leading,
        textColor=colors.HexColor(_TEXT_HEX),
        alignment=1 if spec.centered else 0,
        splitLongWords=0,
        spaceAfter=4,
    )
    title_style = ParagraphStyle(
        "doc-title",
        parent=body,
        fontName=f"{family.name}-Bold",
        fontSize=16 if not spec.compact else 13,
        leading=19 if not spec.compact else 16,
        textColor=accent,
        alignment=1 if spec.centered or spec.banner else 0,
        spaceAfter=6,
    )
    small = ParagraphStyle(
        "doc-small", parent=body, fontSize=max(8.0, body_size - 2), leading=leading
    )
    cell_style = ParagraphStyle(
        "doc-cell", parent=body, fontSize=body_size - 1, leading=(body_size - 1) * 1.35
    )
    header_cell = ParagraphStyle(
        "doc-cell-header",
        parent=cell_style,
        fontName=f"{family.name}-Bold",
        textColor=colors.white,
    )

    pagesize = landscape(A4) if spec.orientation == "landscape" else A4
    content_width = pagesize[0] - 2 * spec.margin_mm * mm

    def footer(canvas, document) -> None:
        canvas.saveState()
        footer_family = family
        if not family_covers(family, FOOTER_TEXT):
            for candidate in (theme.sans, theme.serif):
                if family_covers(candidate, FOOTER_TEXT):
                    footer_family = candidate
                    break
        canvas.setFont(footer_family.name, 8)
        canvas.setFillColor(colors.HexColor("#555555"))
        canvas.drawCentredString(pagesize[0] / 2, 10 * mm, FOOTER_TEXT)
        if spec.bordered:
            inset = spec.margin_mm * mm / 2
            canvas.setStrokeColor(border_color)
            canvas.setLineWidth(1.2)
            canvas.rect(inset, inset, pagesize[0] - 2 * inset, pagesize[1] - 2 * inset)
            if spec.double_border:
                inset += 5
                canvas.setLineWidth(0.6)
                canvas.rect(
                    inset, inset, pagesize[0] - 2 * inset, pagesize[1] - 2 * inset
                )
        if spec.left_band:
            canvas.setFillColor(accent)
            canvas.rect(0, 0, 6 * mm, pagesize[1], stroke=0, fill=1)
        canvas.restoreState()

    filled = _apply_issue_date(paragraphs, row)
    filled_closing = _apply_issue_date((closing,), row)[0]
    title = rng.choice(DOC_TITLES[kind])

    story = []
    if spec.letterhead:
        employer = (row.get("facts") or {}).get("EMPLOYER", "")
        name_line, place_line = letterhead_lines(str(employer), rng)
        story.append(_para(name_line, title_style, content_width))
        story.append(_para(place_line, small, content_width))
        story.append(Spacer(1, 3 * mm))
        story.append(HRFlowable(width="100%", thickness=0.8, color=accent))
        story.append(Spacer(1, 4 * mm))

    if spec.banner:
        banner = Table(
            [[_para(title, ParagraphStyle("doc-banner", parent=title_style, textColor=colors.white, alignment=1), content_width - 12)]],
            colWidths=[content_width],
        )
        banner.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, -1), accent),
                    ("TOPPADDING", (0, 0), (-1, -1), 8),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
                    ("LEFTPADDING", (0, 0), (-1, -1), 6),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                ]
            )
        )
        story.append(banner)
    elif not spec.letterhead:
        story.append(_para(title, title_style, content_width))
    else:
        story.append(_para(title, title_style, content_width))
    story.append(Spacer(1, 3 * mm))

    if kind == "credential":
        reference = row.get("style", {}).get("reference_no", "")
        if reference:
            ref_text = f"Reference No.: {reference}"
            story.append(_para(ref_text, small, content_width))
            story.append(Spacer(1, 2 * mm))

    para_flowables = [
        _para(text, body, content_width) for text in filled if text.strip()
    ]

    closing_flowables: list = []
    if filled_closing.strip():
        closing_flowables = [
            Spacer(1, 3 * mm),
            _para(filled_closing, body, content_width),
        ]

    signature_name = row.get("style", {}).get("signatory", "")
    signature_title = _signatory_title(row)
    signature_flowables: list = [
        Spacer(1, 14 * mm),
        HRFlowable(width="45%", thickness=0.8, color=accent, hAlign="LEFT"),
    ]
    if signature_name:
        signature_flowables.append(_para(signature_name, body, content_width))
    if signature_title:
        signature_flowables.append(_para(signature_title, small, content_width))

    frame_height = pagesize[1] - 2 * spec.margin_mm * mm

    if kind == "tor":
        story.extend(para_flowables)
        rows = tor_rows(rng, count=tor_row_count)
        widths = [0.16, 0.52, 0.12, 0.20]
        col_widths = [fraction * content_width for fraction in widths]

        def _header_cells():
            return [
                _para("Course", header_cell, col_widths[0]),
                _para("Description", header_cell, col_widths[1]),
                _para("Units", header_cell, col_widths[2]),
                _para("Grade", header_cell, col_widths[3]),
            ]

        data_rows = [
            [
                _para(code, cell_style, col_widths[0]),
                _para(subject, cell_style, col_widths[1]),
                _para(str(units), cell_style, col_widths[2]),
                _para(grade, cell_style, col_widths[3]),
            ]
            for code, subject, units, grade in rows
        ]

        def _make_table(body_rows, include_header: bool = True):
            data = ([_header_cells()] if include_header else []) + list(body_rows)
            table = Table(
                data,
                colWidths=col_widths,
                repeatRows=1 if include_header else 0,
            )
            style = [
                ("BACKGROUND", (0, 0), (-1, 0), accent),
                ("GRID", (0, 0), (-1, -1), 0.4, border_color),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("TOPPADDING", (0, 0), (-1, -1), 3),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
            ]
            if spec.banded_rows:
                style.append(
                    (
                        "ROWBACKGROUNDS",
                        (0, 1),
                        (-1, -1),
                        [colors.white, colors.HexColor("#E8EDF2")],
                    )
                )
            table.setStyle(TableStyle(style))
            return table

        def _row_height(cells) -> float:
            return (
                max(
                    float(cell.wrap(width, frame_height)[1])
                    for cell, width in zip(cells, col_widths, strict=True)
                )
                + 6.0
            )

        header_height = _row_height(_header_cells())
        table_height = header_height + sum(_row_height(cells) for cells in data_rows)
        intro_height = (
            sum(_flow_height(flowable, content_width, frame_height) for flowable in story)
            + 3 * mm
        )
        needed_after = sum(
            _flow_height(flowable, content_width, frame_height)
            for flowable in [*closing_flowables, *signature_flowables]
        )
        position = (intro_height + table_height) % frame_height
        remainder = 0.0 if position < 1e-6 else frame_height - position

        story.append(Spacer(1, 3 * mm))
        if remainder >= needed_after and not force_tail_split:
            story.append(_make_table(data_rows))
            story.extend(closing_flowables)
            story.extend(signature_flowables)
        else:
            # Split off the last three rows so they stay with the closing and
            # signature block. When they do not fit after the main table, the
            # tail starts a fresh page (with its header row repeated there).
            main_rows = data_rows[:-3]
            tail_rows = data_rows[-3:]
            main_height = header_height + sum(
                _row_height(cells) for cells in main_rows
            )
            main_position = (intro_height + main_height) % frame_height
            main_remainder = (
                0.0 if main_position < 1e-6 else frame_height - main_position
            )
            tail_height = sum(_row_height(cells) for cells in tail_rows)
            story.append(_make_table(main_rows))
            if force_tail_split or main_remainder < tail_height + needed_after:
                story.append(PageBreak())
                story.append(_make_table(tail_rows))
            else:
                story.append(_make_table(tail_rows, include_header=False))
            story.extend(closing_flowables)
            story.extend(signature_flowables)
    else:
        story.extend(para_flowables[:-1])
        tail = [
            *para_flowables[-1:],
            *closing_flowables,
            *signature_flowables,
        ]
        tail_height = sum(
            _flow_height(flowable, content_width, frame_height) for flowable in tail
        )
        before_height = sum(
            _flow_height(flowable, content_width, frame_height) for flowable in story
        )
        position = before_height % frame_height
        remaining = 0.0 if position < 1e-6 else frame_height - position
        if remaining < tail_height or force_tail_split:
            story.append(PageBreak())
        story.extend(tail)

    buffer = io.BytesIO()
    document = SimpleDocTemplate(
        buffer,
        pagesize=pagesize,
        leftMargin=spec.margin_mm * mm,
        rightMargin=spec.margin_mm * mm,
        topMargin=spec.margin_mm * mm,
        bottomMargin=spec.margin_mm * mm,
        invariant=1,
        title="",
        author="",
        subject="",
        creator="",
    )
    document.build(story, onFirstPage=footer, onLaterPages=footer)
    return buffer.getvalue()


def _signature_placement_ok(data: bytes, row: dict) -> bool:
    """True when signatory name/title share a page that also has grade rows (TOR)."""
    name = row.get("style", {}).get("signatory", "")
    if not name:
        return True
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
    finally:
        document.close()
    matches = [index for index, page in enumerate(pages) if name in page]
    if not matches:
        return False
    page_text = pages[matches[-1]]
    title = _signatory_title(row)
    if title and title not in page_text:
        return False
    if row.get("kind") == "tor":
        grade_rows = len(re.findall(r"\b(?:HOSP|TOUR|BUS|FAC) \d{3}\b", page_text))
        if grade_rows < 2:
            return False
    return True


def draw_document(
    row: dict,
    paragraphs: Sequence[str],
    closing: str,
    theme: DocTheme,
    rng: random.Random,
    tor_row_count: int | None = None,
) -> bytes:
    """Render one PDF; rebuild with a forced tail split if the signature orphans."""
    state = rng.getstate()
    data = _draw_document_once(
        row, paragraphs, closing, theme, rng, tor_row_count=tor_row_count
    )
    if _signature_placement_ok(data, row):
        return data
    rng.setstate(state)
    return _draw_document_once(
        row,
        paragraphs,
        closing,
        theme,
        rng,
        tor_row_count=tor_row_count,
        force_tail_split=True,
    )
