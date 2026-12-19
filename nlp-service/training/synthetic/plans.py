"""Deterministic split, writing-style, and rendering plan assignment."""
from __future__ import annotations

import random

from training.synthetic.catalog import (
    DEV_LAYOUTS,
    DOCX_ONLY_LAYOUTS,
    FORMAT_WEIGHTS,
    HELD_OUT_STYLE,
    SECTION_NAME_OPTIONS,
    TEST_LAYOUTS,
    TRAIN_LAYOUTS,
)
from training.synthetic.models import RenderingPlan, Style

_TONES = ("polished", "average", "plain", "padded")
_LENGTHS = ("short", "one_page", "two_page")
_LANGUAGE_MIXES = ("english", "filipino_english")
_TYPO_LEVELS = ("none", "low", "medium")
_DATE_FORMATS = ("mon_yyyy", "month_yyyy", "mm_yyyy", "iso")
_NAME_FORMATS = ("first_mi_last", "first_middle_last", "last_comma_first_mi", "first_last")

_LAYOUTS_BY_SPLIT = {
    "train": TRAIN_LAYOUTS,
    "dev": DEV_LAYOUTS,
    "test": TEST_LAYOUTS,
}
_NON_HELD_OUT_STYLE_PAIRS = tuple(
    (tone, typo)
    for tone in _TONES
    for typo in _TYPO_LEVELS
    if (tone, typo) != HELD_OUT_STYLE
)
_FORMATS = tuple(FORMAT_WEIGHTS.keys())
_FORMAT_PROBS = tuple(FORMAT_WEIGHTS.values())


def assign_splits(n: int, rng: random.Random) -> list[str]:
    """Assign `n` items across train/dev/test with dev=round(0.1*n) and test=round(0.2*n)."""
    if n < 0:
        raise ValueError(f"n must be non-negative, got {n}")
    if n == 0:
        return []
    n_dev = round(0.1 * n)
    n_test = round(0.2 * n)
    n_train = n - n_dev - n_test
    splits = ["train"] * n_train + ["dev"] * n_dev + ["test"] * n_test
    rng.shuffle(splits)
    return splits


def sample_style(rng: random.Random, split: str) -> Style:
    """Sample a writing/formatting Style, reserving `HELD_OUT_STYLE` for the test split."""
    if split not in _LAYOUTS_BY_SPLIT:
        raise ValueError(f"Unsupported split: {split!r}")

    section_names: dict[str, str | None] = {
        key: rng.choice(SECTION_NAME_OPTIONS[key])
        for key in ("experience", "education", "skills", "certifications", "personal_details")
    }
    if rng.random() < 0.10:
        section_names["experience"] = None

    if split == "test":
        if rng.random() < 0.15:
            tone, typo_level = HELD_OUT_STYLE
        else:
            tone = rng.choice(_TONES)
            typo_level = rng.choice(_TYPO_LEVELS)
    else:
        tone, typo_level = rng.choice(_NON_HELD_OUT_STYLE_PAIRS)

    return Style(
        section_names=section_names,
        tone=tone,
        length=rng.choice(_LENGTHS),
        language_mix=rng.choice(_LANGUAGE_MIXES),
        include_objective=rng.random() < 0.65,
        include_personal_details=rng.random() < 0.70,
        typo_level=typo_level,
        date_format=rng.choice(_DATE_FORMATS),
        name_format=rng.choice(_NAME_FORMATS),
    )


def assign_rendering(rng: random.Random, split: str) -> RenderingPlan:
    """Sample a RenderingPlan respecting split-disjoint layouts and format constraints."""
    if split not in _LAYOUTS_BY_SPLIT:
        raise ValueError(f"Unsupported split: {split!r}")

    file_format = rng.choices(_FORMATS, weights=_FORMAT_PROBS, k=1)[0]
    pool = [
        layout
        for layout in _LAYOUTS_BY_SPLIT[split]
        if layout not in DOCX_ONLY_LAYOUTS or file_format == "docx"
    ]
    layout = rng.choice(pool)

    if file_format == "native_pdf":
        file_extension = "pdf"
        quality_level = "clean"
    elif file_format == "docx":
        file_extension = "docx"
        quality_level = "clean"
    elif file_format == "scanned_pdf":
        file_extension = "pdf"
        quality_level = rng.choice(("clean", "mild", "medium", "heavy"))
    else:
        file_extension = rng.choices(("jpg", "png", "heic"), weights=(0.70, 0.20, 0.10), k=1)[0]
        quality_level = rng.choice(("mild", "medium", "heavy"))

    return RenderingPlan(
        split=split,
        layout=layout,
        file_format=file_format,
        file_extension=file_extension,
        quality_level=quality_level,
    )
