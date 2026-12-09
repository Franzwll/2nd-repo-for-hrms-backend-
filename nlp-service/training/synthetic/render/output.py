"""Produce one resume file and its manifest record."""
from __future__ import annotations

import os
from collections.abc import Sequence
from datetime import datetime, timezone
from pathlib import Path

from training.synthetic.render.blocks import choose_theme
from training.synthetic.render.degrade import (
    PHOTO_PRESETS,
    SCAN_PRESETS,
    HeicUnavailable,
    PhotoPreset,
    apply_photo,
    apply_scan,
    encode_photo,
    rasterize_pdf,
    to_scanned_pdf,
)
from training.synthetic.render.docx_backend import render_docx
from training.synthetic.render.docx_textbox import render_docx_textboxes
from training.synthetic.render.factcheck import check_clean_render
from training.synthetic.render.fonts import FontFamily
from training.synthetic.render.jobs import RenderJob, rng_for
from training.synthetic.render.layouts import build_document
from training.synthetic.render.pdf_backend import pdf_page_count, render_pdf

PHOTO_RASTER_DPI = 150


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _base_record(job: RenderJob) -> dict:
    plan = job.plan
    return {
        "id": job.id,
        "status": "error",
        "path": None,
        "split": plan.split,
        "layout": plan.layout,
        "file_format": plan.file_format,
        "file_extension": plan.file_extension,
        "quality_level": plan.quality_level,
        "pages": None,
        "bytes": None,
        "effects": None,
        "theme": None,
        "fact_check": "failed",
        "missing_strings": [],
        "error": None,
        "ts": _utc_now(),
    }


def _write_atomic(target: Path, data: bytes) -> None:
    """Write to a temp name and rename, so a killed run leaves no half file."""
    target.parent.mkdir(parents=True, exist_ok=True)
    temporary = target.with_name(target.name + ".tmp")
    try:
        temporary.write_bytes(data)
        os.replace(temporary, target)
    finally:
        if temporary.exists():
            temporary.unlink()


def _photo_preset(quality_level: str) -> PhotoPreset:
    # Photos have no "clean" level; a clean assignment falls back to the mildest photo preset.
    return PHOTO_PRESETS.get(quality_level, PHOTO_PRESETS["mild"])


def _produce(job: RenderJob, theme, seed: int) -> tuple[bytes, str, bytes, int, object]:
    """Return (clean bytes, clean extension, final bytes, pages, effects)."""
    plan = job.plan
    if plan.layout == "docx_textboxes":
        data = render_docx_textboxes(job, theme)
        return data, "docx", data, 1, None

    document = build_document(job, plan.layout, theme)
    if plan.file_format == "docx":
        data = render_docx(document)
        return data, "docx", data, 1, None

    clean = render_pdf(document)
    if plan.file_format == "native_pdf":
        return clean, "pdf", clean, pdf_page_count(clean), None

    if plan.file_format == "scanned_pdf":
        preset = SCAN_PRESETS[plan.quality_level]
        rng = rng_for(seed, job.id, "scan")
        scanned: list = []
        effects: list[dict] = []
        for page in rasterize_pdf(clean, preset.dpi):
            image, sampled = apply_scan(page, preset, rng)
            scanned.append(image)
            effects.append(sampled)
        data = to_scanned_pdf(scanned, preset.jpeg_quality)
        return clean, "pdf", data, len(scanned), effects[0] if len(effects) == 1 else effects

    if plan.file_format == "phone_photo":
        preset = _photo_preset(plan.quality_level)
        pages = rasterize_pdf(clean, PHOTO_RASTER_DPI)
        image, effects = apply_photo(pages[0], preset, rng_for(seed, job.id, "photo"))
        data = encode_photo(image, plan.file_extension, preset.jpeg_quality)
        return clean, "pdf", data, 1, effects

    raise ValueError(f"unsupported file format: {plan.file_format}")


def render_one(
    job: RenderJob,
    seed: int,
    out_dir: Path,
    sans: Sequence[FontFamily],
    serif: Sequence[FontFamily],
) -> dict:
    """Render one job, write its file only on success, and return its manifest record."""
    record = _base_record(job)
    out_dir = Path(out_dir)
    try:
        if job.plan.layout == "docx_textboxes" and job.plan.file_format != "docx":
            raise ValueError("docx_textboxes requires the docx format")

        theme = choose_theme(rng_for(seed, job.id, "theme"), job.plan.layout, sans, serif, job.text)
        record["theme"] = {
            "sans": theme.sans.name,
            "serif": theme.serif.name,
            "body_font": theme.body_font,
            "base_pt": theme.base_pt,
            "accent_hex": theme.accent_hex,
        }

        clean, check_extension, data, pages, effects = _produce(job, theme, seed)
        missing = check_clean_render(clean, check_extension, job)
        record["missing_strings"] = missing
        if missing:
            record["status"] = "fact_check_failed"
            return record

        relative = f"{job.id}.{job.plan.file_extension}"
        _write_atomic(out_dir / relative, data)
        record.update(
            status="ok",
            path=relative,
            pages=pages,
            bytes=len(data),
            effects=effects,
            fact_check="ok",
        )
    except HeicUnavailable as exc:
        record["status"] = "skipped_heic_unavailable"
        record["error"] = str(exc)
    except Exception as exc:  # one bad resume must never stop the run
        record["status"] = "error"
        record["error"] = f"{type(exc).__name__}: {exc}"
    return record
