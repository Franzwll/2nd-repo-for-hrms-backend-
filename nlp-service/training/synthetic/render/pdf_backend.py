"""PDF rendering with ReportLab platypus."""
from __future__ import annotations

import io
from collections.abc import Sequence
from xml.sax.saxutils import escape

from PIL import Image as PILImage
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.platypus import Image, Paragraph, SimpleDocTemplate
from reportlab.platypus import Spacer as PdfSpacer
from reportlab.platypus import Table, TableStyle

from training.synthetic.render import blocks as blk
from training.synthetic.render.fonts import register_pdf_fonts

MIN_FONT_PT = 6.5
_CELL_PADDING = 3.0
_INNER_RIGHT_PADDING = 8.0
_INNER_LEFT_PADDING = 12.0
_TEXT_HEX = "#1A1A1A"


def _cell_padding(index: int, count: int) -> tuple[float, float]:
    """Horizontal padding for one cell: page edge stays tight, shared edge gets the gutter."""
    left = _CELL_PADDING if index == 0 else _INNER_LEFT_PADDING
    right = _CELL_PADDING if index == count - 1 else _INNER_RIGHT_PADDING
    return left, right


def _inner_width(width: float, index: int, count: int) -> float:
    """Content width of a cell after its own padding, never below one point."""
    left, right = _cell_padding(index, count)
    return max(width - left - right, 1.0)


def _styles(theme: blk.Theme) -> tuple[ParagraphStyle, ParagraphStyle, ParagraphStyle, ParagraphStyle]:
    """Return body, heading, banner-title, and banner-line styles for one theme."""
    family = theme.sans if theme.body_font == "sans" else theme.serif
    leading = theme.base_pt * theme.line_spacing
    accent = colors.HexColor(theme.accent_hex)
    body = ParagraphStyle(
        "resume-body",
        fontName=family.name,
        fontSize=theme.base_pt,
        leading=leading,
        textColor=colors.HexColor(_TEXT_HEX),
        splitLongWords=0,
        spaceAfter=1.5,
    )
    heading = ParagraphStyle(
        "resume-heading",
        parent=body,
        fontName=f"{family.name}-Bold",
        fontSize=round(theme.base_pt * 1.2, 2),
        leading=round(leading * 1.2, 2),
        textColor=accent,
        spaceBefore=6,
        spaceAfter=2,
    )
    banner_title = ParagraphStyle(
        "resume-banner-title",
        parent=body,
        fontName=f"{family.name}-Bold",
        fontSize=round(theme.base_pt * 1.35, 2),
        leading=round(leading * 1.35, 2),
        textColor=colors.white,
    )
    banner_line = ParagraphStyle(
        "resume-banner-line",
        parent=body,
        textColor=colors.white,
        spaceAfter=0.5,
    )
    return body, heading, banner_title, banner_line


def _paragraph(text: str, style: ParagraphStyle, width: float) -> Paragraph:
    """Build a paragraph that shrinks to fit a long token, down to 6.5 pt."""
    size = style.fontSize
    tokens = text.split()
    if tokens and width > 0:
        widest = max(tokens, key=lambda token: pdfmetrics.stringWidth(token, style.fontName, size))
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


def _photo_flowable(block: blk.PhotoPlaceholder) -> Image:
    width = block.width_mm * mm
    with PILImage.open(io.BytesIO(block.png)) as image:
        ratio = image.height / image.width
    return Image(io.BytesIO(block.png), width=width, height=width * ratio)


def _banner_flowable(
    block: blk.Banner,
    width: float,
    styles: tuple[ParagraphStyle, ...],
    accent: colors.Color,
) -> Table:
    _, _, banner_title, banner_line = styles
    inner_width = _inner_width(width, 0, 1)
    cell = [
        _paragraph(line, banner_title if index == 0 else banner_line, inner_width)
        for index, line in enumerate(block.lines)
    ]
    table = Table([[cell]], colWidths=[width])
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), accent),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), _CELL_PADDING),
                ("RIGHTPADDING", (0, 0), (-1, -1), _CELL_PADDING),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    return table


def _table_flowable(
    block: blk.Table,
    width: float,
    styles: tuple[ParagraphStyle, ...],
    theme: blk.Theme,
) -> Table:
    fractions = tuple(block.col_fractions)
    col_widths = [width * fraction for fraction in fractions]
    columns = len(col_widths)
    data = [
        [
            _flowables(
                cell,
                _inner_width(col_widths[index], index, columns),
                styles,
                theme,
            )
            for index, cell in enumerate(row)
        ]
        for row in block.rows
    ]
    table = Table(data, colWidths=col_widths)
    commands: list[tuple] = [("VALIGN", (0, 0), (-1, -1), "TOP")]
    for index in range(columns):
        left, right = _cell_padding(index, columns)
        commands.append(("LEFTPADDING", (index, 0), (index, -1), left))
        commands.append(("RIGHTPADDING", (index, 0), (index, -1), right))
    commands.extend(
        [
            ("TOPPADDING", (0, 0), (-1, -1), 2),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
        ]
    )
    if block.shade_first_col:
        commands.append(("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#F2F3F5")))
        commands.append(("GRID", (0, 0), (-1, -1), 0.3, colors.HexColor("#C9CCD2")))
    table.setStyle(TableStyle(commands))
    table.repeatRows = 0
    table.splitByRow = 1
    return table


def _columns_flowable(
    block: blk.Columns,
    width: float,
    styles: tuple[ParagraphStyle, ...],
    theme: blk.Theme,
) -> Table:
    left_width = width * block.left_fraction
    right_width = width - left_width
    left = _flowables(block.left, _inner_width(left_width, 0, 2), styles, theme)
    right = _flowables(block.right, _inner_width(right_width, 1, 2), styles, theme)
    rows = [
        [
            [left[index]] if index < len(left) else [],
            [right[index]] if index < len(right) else [],
        ]
        for index in range(max(len(left), len(right)))
    ]
    table = Table(rows, colWidths=[left_width, right_width])
    commands: list[tuple] = [("VALIGN", (0, 0), (-1, -1), "TOP")]
    for index in range(2):
        left_pad, right_pad = _cell_padding(index, 2)
        commands.append(("LEFTPADDING", (index, 0), (index, -1), left_pad))
        commands.append(("RIGHTPADDING", (index, 0), (index, -1), right_pad))
    commands.extend(
        [
            ("TOPPADDING", (0, 0), (-1, -1), 1.5),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 1.5),
        ]
    )
    if block.left_shade_hex:
        commands.append(("BACKGROUND", (0, 0), (0, -1), colors.HexColor(block.left_shade_hex)))
    table.setStyle(TableStyle(commands))
    table.repeatRows = 0
    table.splitByRow = 1
    return table


def _flowables(
    blocks: Sequence[blk.Block],
    width: float,
    styles: tuple[ParagraphStyle, ...],
    theme: blk.Theme,
) -> list:
    body, heading, _, _ = styles
    accent = colors.HexColor(theme.accent_hex)
    flowables: list = []
    for block in blocks:
        if isinstance(block, blk.Heading):
            flowables.append(_paragraph(block.text, heading, width))
        elif isinstance(block, blk.Bullet):
            flowables.append(_paragraph(block.text, body, max(width - 2 * mm, 1.0)))
        elif isinstance(block, blk.Para):
            flowables.append(_paragraph(block.text, body, width))
        elif isinstance(block, blk.Banner):
            flowables.append(_banner_flowable(block, width, styles, accent))
        elif isinstance(block, blk.Spacer):
            flowables.append(PdfSpacer(1, block.mm * mm))
        elif isinstance(block, blk.PhotoPlaceholder):
            flowables.append(_photo_flowable(block))
        elif isinstance(block, blk.Table):
            flowables.append(_table_flowable(block, width, styles, theme))
        elif isinstance(block, blk.Columns):
            flowables.append(_columns_flowable(block, width, styles, theme))
        else:
            raise TypeError(f"unknown block type: {type(block).__name__}")
    return flowables


def render_pdf(doc: blk.Document) -> bytes:
    """Render the document as a deterministic A4 PDF."""
    register_pdf_fonts((doc.theme.sans, doc.theme.serif))
    theme = doc.theme
    margin = theme.margin_mm * mm
    buffer = io.BytesIO()
    document = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=margin,
        rightMargin=margin,
        topMargin=margin,
        bottomMargin=margin,
        invariant=1,
        title="",
        author="",
        subject="",
        creator="",
    )
    width = A4[0] - 2 * margin
    document.build(_flowables(doc.blocks, width, _styles(theme), theme))
    return buffer.getvalue()


def pdf_page_count(pdf: bytes) -> int:
    """Count pages in a PDF."""
    from pypdf import PdfReader

    return len(PdfReader(io.BytesIO(pdf)).pages)


def extract_pdf_text(pdf: bytes) -> str:
    """Extract text with the libraries the NLP service uses, keeping column order."""
    try:
        import pypdfium2 as pdfium
    except ImportError:
        pdfium = None

    if pdfium is not None:
        document = pdfium.PdfDocument(pdf)
        try:
            pages: list[str] = []
            for page in document:
                textpage = page.get_textpage()
                try:
                    pages.append(textpage.get_text_bounded() or "")
                finally:
                    textpage.close()
            return "\n".join(pages).replace("\r\n", "\n").replace("\r", "\n")
        finally:
            document.close()

    import pdfplumber

    with pdfplumber.open(io.BytesIO(pdf)) as document:
        return "\n".join(page.extract_text() or "" for page in document.pages)
