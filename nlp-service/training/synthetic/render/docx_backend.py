"""DOCX rendering with python-docx, using direct XML where the API has no support."""
from __future__ import annotations

import io
import zipfile
from collections.abc import Sequence
from datetime import datetime

from docx import Document as WordDocument
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Mm, Pt, RGBColor
from lxml import etree

from training.synthetic.render import blocks as blk

CREATED = datetime(2026, 12, 1, 0, 0, 0)
W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
A4_WIDTH_MM = 210.0
A4_HEIGHT_MM = 297.0
_BODY_RGB = RGBColor(0x1A, 0x1A, 0x1A)
_CELL_PADDING_PT = 3.0
_INNER_RIGHT_PADDING_PT = 8.0
_INNER_LEFT_PADDING_PT = 12.0


def _cell_padding(index: int, count: int) -> tuple[float, float]:
    """Horizontal cell margins in points: tight at the page edge, wide at the gutter."""
    left = _CELL_PADDING_PT if index == 0 else _INNER_LEFT_PADDING_PT
    right = _CELL_PADDING_PT if index == count - 1 else _INNER_RIGHT_PADDING_PT
    return left, right


def _cell_margins(cell, left_pt: float, right_pt: float) -> None:
    """Set the left and right cell margins in twips through direct XML."""
    tc_pr = cell._tc.get_or_add_tcPr()
    margins = OxmlElement("w:tcMar")
    for side, points in (("left", left_pt), ("right", right_pt)):
        node = OxmlElement(f"w:{side}")
        node.set(qn("w:w"), str(int(round(points * 20))))
        node.set(qn("w:type"), "dxa")
        margins.append(node)
    tc_pr.append(margins)


def _text_width_mm(theme: blk.Theme) -> float:
    return A4_WIDTH_MM - 2 * theme.margin_mm


def _family(theme: blk.Theme) -> str:
    return theme.sans.name if theme.body_font == "sans" else theme.serif.name


def _shade(tc_pr_owner, hex_color: str) -> None:
    """Apply a solid cell or paragraph shading fill through direct XML."""
    tc_pr = tc_pr_owner.get_or_add_tcPr() if hasattr(tc_pr_owner, "get_or_add_tcPr") else tc_pr_owner
    shading = OxmlElement("w:shd")
    shading.set(qn("w:val"), "clear")
    shading.set(qn("w:color"), "auto")
    shading.set(qn("w:fill"), hex_color.lstrip("#").upper())
    tc_pr.append(shading)


class _Container:
    """A document or table cell that accepts paragraphs and tables."""

    def __init__(self, target) -> None:
        self.target = target
        self._reuse = target.paragraphs[0] if getattr(target, "paragraphs", None) else None

    def paragraph(self):
        if self._reuse is not None:
            paragraph, self._reuse = self._reuse, None
            return paragraph
        return self.target.add_paragraph()

    def table(self, rows: int, cols: int):
        return self.target.add_table(rows=rows, cols=cols)


def _run(paragraph, text: str, theme: blk.Theme, size_pt: float, bold: bool, rgb: RGBColor):
    run = paragraph.add_run(text)
    run.font.name = _family(theme)
    run.font.size = Pt(size_pt)
    run.font.bold = bold
    run.font.color.rgb = rgb
    return run


def _write_blocks(
    container: _Container, blocks: Sequence[blk.Block], theme: blk.Theme
) -> None:
    accent = RGBColor.from_string(theme.accent_hex.lstrip("#").upper())
    for block in blocks:
        if isinstance(block, blk.Heading):
            paragraph = container.paragraph()
            paragraph.paragraph_format.space_before = Pt(6)
            paragraph.paragraph_format.space_after = Pt(2)
            _run(paragraph, block.text, theme, theme.base_pt * 1.2, True, accent)
        elif isinstance(block, (blk.Para, blk.Bullet)):
            paragraph = container.paragraph()
            paragraph.paragraph_format.space_after = Pt(1.5)
            if isinstance(block, blk.Bullet):
                paragraph.paragraph_format.left_indent = Mm(3)
            _run(paragraph, block.text, theme, theme.base_pt, False, _BODY_RGB)
        elif isinstance(block, blk.Banner):
            table = container.table(1, 1)
            cell = table.cell(0, 0)
            cell.width = Mm(_text_width_mm(theme))
            _shade(cell._tc, theme.accent_hex)
            inner = _Container(cell)
            for index, line in enumerate(block.lines):
                paragraph = inner.paragraph()
                paragraph.paragraph_format.space_after = Pt(0.5)
                size = theme.base_pt * (1.35 if index == 0 else 1.0)
                _run(paragraph, line, theme, size, index == 0, RGBColor(0xFF, 0xFF, 0xFF))
        elif isinstance(block, blk.Spacer):
            paragraph = container.paragraph()
            paragraph.paragraph_format.space_after = Pt(block.mm * 72 / 25.4)
        elif isinstance(block, blk.PhotoPlaceholder):
            paragraph = container.paragraph()
            paragraph.add_run().add_picture(io.BytesIO(block.png), width=Mm(block.width_mm))
        elif isinstance(block, blk.Table):
            _write_table(container, block, theme)
        elif isinstance(block, blk.Columns):
            table = container.table(1, 2)
            widths = (
                _text_width_mm(theme) * block.left_fraction,
                _text_width_mm(theme) * (1 - block.left_fraction),
            )
            for index, blocks_for_cell in enumerate((block.left, block.right)):
                cell = table.cell(0, index)
                cell.width = Mm(widths[index])
                if index == 0 and block.left_shade_hex:
                    _shade(cell._tc, block.left_shade_hex)
                _cell_margins(cell, *_cell_padding(index, 2))
                _write_blocks(_Container(cell), blocks_for_cell, theme)
        else:
            raise TypeError(f"unknown block type: {type(block).__name__}")


def _write_table(container: _Container, block: blk.Table, theme: blk.Theme) -> None:
    table = container.table(len(block.rows), len(block.col_fractions))
    widths = [_text_width_mm(theme) * fraction for fraction in block.col_fractions]
    columns = len(widths)
    for row_index, row in enumerate(block.rows):
        for col_index, cell_blocks in enumerate(row):
            cell = table.cell(row_index, col_index)
            cell.width = Mm(widths[col_index])
            if block.shade_first_col and col_index == 0:
                _shade(cell._tc, "#F2F3F5")
            _cell_margins(cell, *_cell_padding(col_index, columns))
            _write_blocks(_Container(cell), cell_blocks, theme)


def _setup_page(word, theme: blk.Theme) -> None:
    section = word.sections[0]
    section.page_width = Mm(A4_WIDTH_MM)
    section.page_height = Mm(A4_HEIGHT_MM)
    for attribute in ("left_margin", "right_margin", "top_margin", "bottom_margin"):
        setattr(section, attribute, Mm(theme.margin_mm))


def _setup_normal_style(word, theme: blk.Theme) -> None:
    style = word.styles["Normal"]
    style.font.name = _family(theme)
    style.font.size = Pt(theme.base_pt)
    style.paragraph_format.space_after = Pt(0)


def render_docx(doc: blk.Document) -> bytes:
    """Render the document as a DOCX file with fixed core properties."""
    word = WordDocument()
    _setup_page(word, doc.theme)
    _setup_normal_style(word, doc.theme)
    _write_blocks(_Container(word), doc.blocks, doc.theme)

    properties = word.core_properties
    properties.author = ""
    properties.last_modified_by = ""
    properties.title = ""
    properties.revision = 1
    properties.created = CREATED
    properties.modified = CREATED

    buffer = io.BytesIO()
    word.save(buffer)
    return buffer.getvalue()


def extract_docx_text(docx: bytes) -> str:
    """Return one line per paragraph of word/document.xml, including tables and text boxes."""
    with zipfile.ZipFile(io.BytesIO(docx)) as archive:
        root = etree.fromstring(archive.read("word/document.xml"))
    lines: list[str] = []
    for paragraph in root.iter(f"{{{W_NS}}}p"):
        # Text inside a nested paragraph (a text box) belongs to that paragraph only.
        own_text = [
            node.text or ""
            for node in paragraph.iter(f"{{{W_NS}}}t")
            if next(node.iterancestors(f"{{{W_NS}}}p"), None) is paragraph
        ]
        lines.append("".join(own_text))
    return "\n".join(lines)
