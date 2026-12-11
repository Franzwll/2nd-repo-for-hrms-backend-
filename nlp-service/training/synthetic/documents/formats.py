"""Convert a clean supporting-document PDF into its planned file format."""
from __future__ import annotations

import random
import re

from training.synthetic.render.degrade import (
    PHOTO_PRESETS,
    SCAN_PRESETS,
    HeicUnavailable,
    apply_photo,
    apply_scan,
    encode_photo,
    rasterize_pdf,
    to_scanned_pdf,
)
from training.synthetic.render.jobs import rng_for

__all__ = ["HeicUnavailable", "render_file"]


def _deterministic_pdf_dates(data: bytes) -> bytes:
    """Replace PIL's creation/modification dates with a fixed same-length value."""

    def repl(match: re.Match) -> bytes:
        inner_len = len(match.group(0)) - 2
        fixed = b"D:20260101000000Z"
        return b"(" + fixed.ljust(inner_len, b" ")[:inner_len] + b")"

    return re.sub(rb"\(D:[^)]*\)", repl, data)


def render_file(row: dict, clean_pdf: bytes, seed: int) -> tuple[bytes, dict]:
    """Return (file bytes, effects) for the row's format and quality level."""
    file_format = row["file_format"]
    quality = row["quality_level"]
    extension = str(row.get("file_extension", "")).lower().lstrip(".")
    tag = (row.get("mutation") or {}).get("tag")
    extra_blur_sigma = 1.0 if tag == "heavy_blur" else 0.0
    identity = row.get("doc_id") or row.get("applicant_id") or "document"
    rng = rng_for(seed, str(identity), "format")

    if file_format == "native_pdf":
        if quality != "clean":
            raise ValueError(
                f"native_pdf requires quality_level clean, got {quality!r}"
            )
        return clean_pdf, {
            "format": file_format,
            "quality_level": quality,
            "extra_blur_sigma": extra_blur_sigma,
        }

    if file_format == "scanned_pdf":
        preset = SCAN_PRESETS[quality]
        pages = rasterize_pdf(clean_pdf, dpi=preset.dpi)
        degraded = []
        page_effects = []
        for page in pages:
            image, effects = apply_scan(
                page, preset, rng, extra_blur_sigma=extra_blur_sigma
            )
            degraded.append(image)
            page_effects.append(effects)
        scanned = _deterministic_pdf_dates(to_scanned_pdf(degraded, preset.jpeg_quality))
        return scanned, {
            "format": file_format,
            "quality_level": quality,
            "extra_blur_sigma": extra_blur_sigma,
            "dpi": preset.dpi,
            "pages": page_effects,
        }

    if file_format == "phone_photo":
        # The planner can draw quality "clean" for a photo; the least degraded
        # photo preset (mild) stands in for it.
        preset_level = "mild" if quality == "clean" else quality
        preset = PHOTO_PRESETS[preset_level]
        first_page = rasterize_pdf(clean_pdf, dpi=150)[0]
        photo, effects = apply_photo(
            first_page, preset, rng, extra_blur_sigma=extra_blur_sigma
        )
        data = encode_photo(photo, extension, preset.jpeg_quality)
        return data, {
            "format": file_format,
            "quality_level": quality,
            "preset_level": preset_level,
            "extra_blur_sigma": extra_blur_sigma,
            "photo": effects,
        }

    raise ValueError(f"unsupported file_format: {file_format!r}")
