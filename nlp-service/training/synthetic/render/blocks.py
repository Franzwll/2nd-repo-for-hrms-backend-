"""Backend-neutral block model and theme selection."""
from __future__ import annotations

import random
from collections.abc import Mapping, Sequence
from dataclasses import dataclass

from training.synthetic.render.fonts import FontFamily, NoCoveringFont, family_covers

ACCENT_COLORS: tuple[str, ...] = (
    "#1F2A37",
    "#243447",
    "#2E3A2F",
    "#3A2E2A",
    "#33272E",
    "#20293A",
)

_KEYWORDS: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("experience", ("experience", "work", "employment")),
    ("education", ("educat",)),
    ("skills", ("skill",)),
    ("certifications", ("licen", "certif", "training")),
    ("personal_details", ("personal", "contact")),
)


@dataclass(frozen=True)
class Heading:
    """A section heading."""

    text: str


@dataclass(frozen=True)
class Para:
    """A plain paragraph line."""

    text: str


@dataclass(frozen=True)
class Bullet:
    """A bullet line, verbatim, including any leading dash."""

    text: str


@dataclass(frozen=True)
class Banner:
    """A header band drawn verbatim; the first line is larger."""

    lines: tuple[str, ...]


@dataclass(frozen=True)
class Spacer:
    """Vertical space in millimetres."""

    mm: float


@dataclass(frozen=True)
class PhotoPlaceholder:
    """A grey silhouette image and its drawn width."""

    png: bytes
    width_mm: float


@dataclass(frozen=True)
class Table:
    """Rows of cells, each cell holding blocks."""

    rows: tuple[tuple[tuple["Block", ...], ...], ...]
    col_fractions: tuple[float, ...]
    shade_first_col: bool = False


@dataclass(frozen=True)
class Columns:
    """Two stacked columns of blocks."""

    left: tuple["Block", ...]
    right: tuple["Block", ...]
    left_fraction: float
    left_shade_hex: str | None = None


Block = Heading | Para | Bullet | Banner | Spacer | PhotoPlaceholder | Table | Columns


@dataclass(frozen=True)
class Theme:
    """Fonts and typographic values for one document."""

    sans: FontFamily
    serif: FontFamily
    body_font: str
    base_pt: float
    accent_hex: str
    margin_mm: float
    line_spacing: float


@dataclass(frozen=True)
class Document:
    """A block list and the theme used to draw it."""

    blocks: tuple[Block, ...]
    theme: Theme


def classify_section(heading: str, section_names: Mapping[str, str | None]) -> str:
    """Map a heading to its logical section, by configured name first, then by keyword."""
    wanted = heading.strip().lower()
    for key in ("experience", "education", "skills", "certifications", "personal_details"):
        value = section_names.get(key) if section_names else None
        if isinstance(value, str) and value.strip().lower() == wanted:
            return key
    for key, needles in _KEYWORDS:
        if any(needle in wanted for needle in needles):
            return key
    return "other"


def choose_theme(
    rng: random.Random,
    layout: str,
    sans: Sequence[FontFamily],
    serif: Sequence[FontFamily],
    text: str,
) -> Theme:
    """Pick a covering font and typographic values for one layout."""
    sans_ok = [family for family in sans if family_covers(family, text)]
    serif_ok = [family for family in serif if family_covers(family, text)]
    if not sans_ok and not serif_ok:
        raise NoCoveringFont("no available font family covers the resume text")

    if sans_ok and serif_ok:
        body_font = rng.choice(("sans", "serif"))
    else:
        body_font = "sans" if sans_ok else "serif"
    body_family = rng.choice(sans_ok if body_font == "sans" else serif_ok)

    dense = layout == "dense_compact"
    return Theme(
        sans=body_family if body_font == "sans" else sans_ok[0],
        serif=body_family if body_font == "serif" else serif_ok[0],
        body_font=body_font,
        base_pt=round(rng.uniform(8.5, 9.5) if dense else rng.uniform(10.0, 11.5), 2),
        accent_hex=rng.choice(ACCENT_COLORS),
        margin_mm=round(rng.uniform(10.0, 14.0) if dense else rng.uniform(16.0, 22.0), 2),
        line_spacing=round(rng.uniform(1.1, 1.35), 3),
    )
