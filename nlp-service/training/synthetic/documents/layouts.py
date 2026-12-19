"""Preset metadata, themes, and date/row helpers for supporting documents."""
from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date
import random

from training.synthetic.catalog import CITIES
from training.synthetic.documents.doc_catalog import LETTERHEAD_STREETS
from training.synthetic.render.blocks import ACCENT_COLORS
from training.synthetic.render.fonts import FontFamily, NoCoveringFont, family_covers

FOOTER_TEXT = "Synthetic test document – fictional data"

_MONTH_ABBR = (
    "",
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
)
_MONTH_FULL = (
    "",
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
)
_GRADE_VALUES = tuple(1.0 + 0.25 * step for step in range(9))


@dataclass(frozen=True)
class DocTheme:
    """Fonts and colors for one supporting document."""

    sans: FontFamily
    serif: FontFamily
    accent_hex: str
    border_hex: str
    margin_mm: float


@dataclass(frozen=True)
class PresetSpec:
    """Page setup for one layout preset."""

    orientation: str  # "portrait" | "landscape"
    font: str  # "sans" | "serif"
    margin_mm: float
    bordered: bool = False
    double_border: bool = False
    banner: bool = False
    left_band: bool = False
    letterhead: bool = False
    banded_rows: bool = False
    compact: bool = False
    centered: bool = False


PRESETS: dict[str, PresetSpec] = {
    "diploma_classic": PresetSpec("portrait", "serif", 18.0, bordered=True, centered=True),
    "diploma_left_band": PresetSpec("portrait", "serif", 18.0, left_band=True),
    "diploma_minimal": PresetSpec("portrait", "sans", 22.0),
    "diploma_ornate": PresetSpec(
        "portrait", "serif", 15.0, bordered=True, double_border=True, centered=True
    ),
    "tor_standard": PresetSpec("portrait", "sans", 16.0),
    "tor_compact": PresetSpec("portrait", "sans", 12.0, compact=True),
    "tor_banded": PresetSpec("landscape", "sans", 14.0, banded_rows=True),
    "cred_banner": PresetSpec("portrait", "sans", 18.0, banner=True, centered=True),
    "cred_plain": PresetSpec("portrait", "sans", 20.0),
    "cred_card": PresetSpec("portrait", "serif", 25.0, bordered=True, centered=True),
    "cred_wide": PresetSpec("landscape", "sans", 16.0),
    "coe_letterhead": PresetSpec("portrait", "serif", 18.0, letterhead=True),
    "coe_plain": PresetSpec("portrait", "serif", 20.0),
    "coe_compact": PresetSpec("portrait", "sans", 12.0, compact=True),
    "coe_bordered": PresetSpec("portrait", "serif", 16.0, bordered=True),
}


def choose_doc_theme(
    rng: random.Random,
    sans: Sequence[FontFamily],
    serif: Sequence[FontFamily],
    text: str,
) -> DocTheme:
    """Choose a theme using only font families that cover every character of text."""
    covering_sans = [family for family in sans if family_covers(family, text)]
    covering_serif = [family for family in serif if family_covers(family, text)]
    if not covering_sans or not covering_serif:
        raise NoCoveringFont("No font family covers every character of the text")
    accent = rng.choice(ACCENT_COLORS)
    border = rng.choice([color for color in ACCENT_COLORS if color != accent])
    return DocTheme(
        sans=rng.choice(covering_sans),
        serif=rng.choice(covering_serif),
        accent_hex=accent,
        border_hex=border,
        margin_mm=rng.choice((15.0, 18.0, 20.0)),
    )


def format_issue_date(iso_date: str, date_style: str) -> str:
    """Print an ISO issue date in the full-date form for the document date style."""
    parsed = date.fromisoformat(iso_date)
    if date_style == "iso":
        return parsed.isoformat()
    if date_style == "mon_yyyy":
        return f"{parsed.day:02d} {_MONTH_ABBR[parsed.month]} {parsed.year}"
    if date_style == "month_yyyy":
        return f"{_MONTH_FULL[parsed.month]} {parsed.day}, {parsed.year}"
    if date_style == "mm_yyyy":
        return f"{parsed.month:02d}/{parsed.day:02d}/{parsed.year}"
    raise ValueError(f"Unsupported date style: {date_style!r}")


def tor_rows(
    rng: random.Random, count: int | None = None
) -> list[tuple[str, str, int, str]]:
    """Seeded grade rows cycling TOR_SUBJECTS, 24 to 36 rows by default."""
    from training.synthetic.documents.doc_catalog import TOR_SUBJECTS

    total = rng.randint(24, 36) if count is None else count
    rows: list[tuple[str, str, int, str]] = []
    for index in range(total):
        code, title, units = TOR_SUBJECTS[index % len(TOR_SUBJECTS)]
        rows.append((code, title, units, f"{rng.choice(_GRADE_VALUES):.2f}"))
    return rows


def letterhead_lines(employer: str, rng: random.Random) -> tuple[str, str]:
    """Letterhead block lines: employer name, then a fictional street and city."""
    return employer, f"{rng.choice(LETTERHEAD_STREETS)}, {rng.choice(CITIES)}"
