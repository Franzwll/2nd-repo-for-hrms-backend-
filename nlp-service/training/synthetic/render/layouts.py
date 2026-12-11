"""Turn resume sections into backend-neutral block documents, one builder per layout."""
from __future__ import annotations

from collections.abc import Sequence
import math
import re

from training.synthetic.render.blocks import (
    Banner,
    Block,
    Bullet,
    Columns,
    Document,
    Heading,
    Para,
    PhotoPlaceholder,
    Table,
    Theme,
    classify_section,
)
from training.synthetic.render.jobs import RenderJob, Section
from training.synthetic.render.silhouette import silhouette_png

BLOCK_LAYOUTS: tuple[str, ...] = (
    "single_column",
    "two_column_sidebar",
    "table_experience",
    "dense_compact",
    "header_banner",
    "timeline",
    "photo_placeholder",
)

_SIDEBAR_KINDS = frozenset({"personal_details", "skills", "certifications"})
_BULLET_KINDS = frozenset({"skills", "certifications"})
_ENTRY_TABLE_KINDS = frozenset({"experience", "education"})
SIDEBAR_SHADE_HEX = "#EEF1F5"
PHOTO_WIDTH_MM = 32.0

_A4_WIDTH_MM = 210.0
_A4_HEIGHT_MM = 297.0
_MM_PT = 72.0 / 25.4
_UNSPLIT_ROW_FRACTION = 0.5  # 60% is the limit; stay below it for estimate error

_DATE_RE = re.compile(
    r"""
    (?:\b(?:19|20)\d{2}[-/]\d{1,2}\b)
    |(?:\b\d{1,2}[-/](?:19|20)\d{2}\b)
    |(?:\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?
        |Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?
        |Dec(?:ember)?)\.?\s+(?:19|20)\d{2}\b)
    |(?:\b(?:19|20)\d{2}\b)
    |(?:\bpresent\b)
    """,
    re.IGNORECASE | re.VERBOSE,
)
_RANGE_SEPARATORS = frozenset({"-", "–", "—", "to"})


def _date_tokens(line: str) -> int:
    """Count date-like tokens in a line, used as an entry boundary marker."""
    stripped = line.strip()
    if stripped.lower() in _RANGE_SEPARATORS:
        return 2
    return len(_DATE_RE.findall(line))


def _line_height(text: str, width_pt: float, theme: Theme) -> float:
    """Estimate the wrapped paragraph height of one line in points."""
    size = theme.base_pt
    chars_per_line = max(1.0, width_pt / (size * 0.5))
    wrapped = max(1, math.ceil(len(text) / chars_per_line))
    return wrapped * size * theme.line_spacing + 1.5


def _chunk_entry(
    entry: Sequence[str], theme: Theme, col_fractions: tuple[float, ...]
) -> list[list[str]]:
    """Split a tall entry into rows that fit well below one page frame."""
    content_width = (_A4_WIDTH_MM - 2.0 * theme.margin_mm) * _MM_PT
    frame_height = (_A4_HEIGHT_MM - 2.0 * theme.margin_mm) * _MM_PT
    max_row = frame_height * _UNSPLIT_ROW_FRACTION - 4.0
    first_width = max(content_width * col_fractions[0] - 15.0, 1.0)
    rest_width = max(content_width * col_fractions[1] - 15.0, 1.0)

    chunks: list[list[str]] = []
    current: list[str] = [entry[0]]
    first_height = _line_height(entry[0], first_width, theme)
    rest_height = 0.0
    for line in entry[1:]:
        line_height = _line_height(line, rest_width, theme)
        if len(current) > 1 and max(first_height, rest_height + line_height) > max_row:
            chunks.append(current)
            current = [line]
            first_height = _line_height(line, first_width, theme)
            rest_height = 0.0
        else:
            current.append(line)
            rest_height += line_height
    chunks.append(current)
    return chunks


def _line_blocks(lines: Sequence[str], bullet: bool = False) -> tuple[Block, ...]:
    """Return one block per non-empty line, verbatim."""
    block_type = Bullet if bullet else Para
    return tuple(block_type(line) for line in lines if line.strip())


def _heading_and_lines(section: Section, bullet: bool = False) -> tuple[Block, ...]:
    return (Heading(section.heading), *_line_blocks(section.lines, bullet))


def _entries(lines: Sequence[str]) -> list[list[str]]:
    """Group lines into entries at blank lines or after a complete date range."""
    groups: list[list[str]] = []
    current: list[str] = []
    date_tokens = 0
    complete = False
    for line in lines:
        if not line.strip():
            if current:
                groups.append(current)
            current, date_tokens, complete = [], 0, False
            continue
        if complete:
            groups.append(current)
            current, date_tokens, complete = [], 0, False
        current.append(line)
        date_tokens += _date_tokens(line)
        if date_tokens >= 2:
            complete = True
    if current:
        groups.append(current)
    return groups


def _entry_rows(
    lines: Sequence[str], theme: Theme, col_fractions: tuple[float, ...]
) -> tuple[tuple[tuple[Block, ...], ...], ...]:
    """One row per entry: first line in the narrow column, the rest beside it."""
    rows: list[tuple[tuple[Block, ...], ...]] = []
    for entry in _entries(lines):
        for chunk in _chunk_entry(entry, theme, col_fractions):
            first, rest = chunk[0], chunk[1:]
            rows.append(((Para(first),), tuple(Para(line) for line in rest)))
    return tuple(rows)


def _single_column(job: RenderJob, theme: Theme, bullet_kinds: frozenset[str]) -> Document:
    blocks: list[Block] = []
    for section in job.sections:
        kind = classify_section(section.heading, job.section_names)
        blocks.extend(_heading_and_lines(section, bullet=kind in bullet_kinds))
    return Document(tuple(blocks), theme)


def _two_column_sidebar(job: RenderJob, theme: Theme) -> Document:
    left: list[Block] = []
    right: list[Block] = []
    for section in job.sections:
        kind = classify_section(section.heading, job.section_names)
        target = left if kind in _SIDEBAR_KINDS else right
        target.extend(_heading_and_lines(section))
    return Document(
        (
            Columns(
                left=tuple(left),
                right=tuple(right),
                left_fraction=0.34,
                left_shade_hex=SIDEBAR_SHADE_HEX,
            ),
        ),
        theme,
    )


def _entry_table_layout(
    job: RenderJob,
    theme: Theme,
    col_fractions: tuple[float, ...],
    shade_first_col: bool,
) -> Document:
    blocks: list[Block] = []
    for section in job.sections:
        kind = classify_section(section.heading, job.section_names)
        blocks.append(Heading(section.heading))
        rows = _entry_rows(section.lines, theme, col_fractions)
        if kind in _ENTRY_TABLE_KINDS and rows:
            blocks.append(Table(rows, col_fractions, shade_first_col))
        else:
            blocks.extend(_line_blocks(section.lines))
    return Document(tuple(blocks), theme)


def _header_banner(job: RenderJob, theme: Theme) -> Document:
    blocks: list[Block] = []
    for section in job.sections:
        kind = classify_section(section.heading, job.section_names)
        if kind == "personal_details":
            blocks.append(Heading(section.heading))
            blocks.append(
                Banner(tuple(line for line in section.lines if line.strip()))
            )
        else:
            blocks.extend(_heading_and_lines(section))
    return Document(tuple(blocks), theme)


def _photo_placeholder(job: RenderJob, theme: Theme) -> Document:
    personal: list[Block] = []
    rest: list[Block] = []
    for section in job.sections:
        kind = classify_section(section.heading, job.section_names)
        target = personal if kind == "personal_details" else rest
        target.extend(_heading_and_lines(section))

    table = Table(
        rows=(((PhotoPlaceholder(silhouette_png(), PHOTO_WIDTH_MM),), tuple(personal)),),
        col_fractions=(0.30, 0.70),
    )
    return Document((table, *rest), theme)


def build_document(job: RenderJob, layout: str, theme: Theme) -> Document:
    """Build the block document for one layout."""
    if layout == "single_column":
        return _single_column(job, theme, frozenset())
    if layout == "dense_compact":
        return _single_column(job, theme, _BULLET_KINDS)
    if layout == "two_column_sidebar":
        return _two_column_sidebar(job, theme)
    if layout == "table_experience":
        return _entry_table_layout(job, theme, (0.38, 0.62), True)
    if layout == "timeline":
        return _entry_table_layout(job, theme, (0.18, 0.82), False)
    if layout == "header_banner":
        return _header_banner(job, theme)
    if layout == "photo_placeholder":
        return _photo_placeholder(job, theme)
    raise ValueError(f"unsupported layout for block documents: {layout}")


def document_strings(doc: Document) -> list[str]:
    """Every heading, paragraph, bullet, and banner line, in block order."""
    found: list[str] = []

    def walk(blocks: Sequence[Block]) -> None:
        for block in blocks:
            if isinstance(block, (Heading, Para, Bullet)):
                found.append(block.text)
            elif isinstance(block, Banner):
                found.extend(block.lines)
            elif isinstance(block, Table):
                for row in block.rows:
                    for cell in row:
                        walk(cell)
            elif isinstance(block, Columns):
                walk(block.left)
                walk(block.right)

    walk(doc.blocks)
    return found
