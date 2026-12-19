"""Font discovery for the renderers, and ReportLab registration."""
from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont, TTFontFile

SYSTEM_FONT_DIRS: tuple[Path, ...] = (
    Path(r"C:\Windows\Fonts"),
    Path("/usr/share/fonts"),
    Path("/Library/Fonts"),
)

_FAMILIES: dict[str, tuple[tuple[str, tuple[str, ...], tuple[str, ...]], ...]] = {
    "sans": (
        ("Arial", ("arial.ttf",), ("arialbd.ttf", "arial-bold.ttf")),
        ("Calibri", ("calibri.ttf",), ("calibrib.ttf", "calibri-bold.ttf")),
        ("Segoe UI", ("segoeui.ttf",), ("segoeuib.ttf", "segoeui-bold.ttf")),
        ("DejaVu Sans", ("dejavusans.ttf",), ("dejavusans-bold.ttf",)),
        (
            "Liberation Sans",
            ("liberationsans-regular.ttf",),
            ("liberationsans-bold.ttf",),
        ),
    ),
    "serif": (
        ("Times New Roman", ("times.ttf",), ("timesbd.ttf", "times-bold.ttf")),
        ("Georgia", ("georgia.ttf",), ("georgiabd.ttf", "georgia-bold.ttf")),
        ("Cambria", ("cambria.ttc", "cambria.ttf"), ("cambriab.ttf", "cambria-bold.ttf")),
        ("DejaVu Serif", ("dejavuserif.ttf",), ("dejavuserif-bold.ttf",)),
        (
            "Liberation Serif",
            ("liberationserif-regular.ttf",),
            ("liberationserif-bold.ttf",),
        ),
    ),
}


class FontsNotFound(RuntimeError):
    """Raised when the machine has no usable sans or serif font pair."""


class NoCoveringFont(RuntimeError):
    """Raised when no available family can draw every character of the text."""


@dataclass(frozen=True)
class FontFamily:
    """A regular and bold file for one font family."""

    name: str
    regular: Path
    bold: Path


def _font_index(directory: Path) -> dict[str, Path]:
    """Map lower-case file name to path for every font file under `directory`."""
    index: dict[str, Path] = {}
    if not directory.is_dir():
        return index
    for path in sorted(directory.rglob("*"), key=lambda item: str(item).lower()):
        if path.is_file():
            index.setdefault(path.name.lower(), path)
    return index


def find_fonts(
    extra_dirs: Sequence[Path] = (),
) -> tuple[tuple[FontFamily, ...], tuple[FontFamily, ...]]:
    """Return every complete (sans, serif) font pair found on this machine."""
    index: dict[str, Path] = {}
    for directory in (*SYSTEM_FONT_DIRS, *extra_dirs):
        for name, path in _font_index(Path(directory)).items():
            index.setdefault(name, path)

    found: dict[str, list[FontFamily]] = {"sans": [], "serif": []}
    for kind, candidates in _FAMILIES.items():
        for name, regulars, bolds in candidates:
            regular = next(
                (index[item.lower()] for item in regulars if item.lower() in index), None
            )
            bold = next((index[item.lower()] for item in bolds if item.lower() in index), None)
            if regular is not None and bold is not None:
                found[kind].append(FontFamily(name, regular, bold))

    if not found["sans"] or not found["serif"]:
        raise FontsNotFound(
            f"missing {'sans' if not found['sans'] else 'serif'} font pair in "
            f"{[str(item) for item in (*SYSTEM_FONT_DIRS, *extra_dirs)]}"
        )
    return tuple(found["sans"]), tuple(found["serif"])


@lru_cache(maxsize=None)
def _glyph_ids(path: Path) -> frozenset[int]:
    """Return the code points a font file has a glyph for, or none if unreadable."""
    try:
        face = TTFontFile(str(path))
    except Exception:
        return frozenset()
    return frozenset(face.charToGlyph)


def family_covers(family: FontFamily, text: str) -> bool:
    """True when the family's regular face has a glyph for every visible character."""
    glyphs = _glyph_ids(family.regular)
    return bool(glyphs) and all(
        ord(char) in glyphs for char in text if ord(char) >= 32
    )


def register_pdf_fonts(families: Sequence[FontFamily]) -> None:
    """Register each family with ReportLab as `<name>` and `<name>-Bold`."""
    for family in families:
        for name, path in ((family.name, family.regular), (f"{family.name}-Bold", family.bold)):
            if name in pdfmetrics.getRegisteredFontNames():
                continue
            pdfmetrics.registerFont(TTFont(name, str(path)))
