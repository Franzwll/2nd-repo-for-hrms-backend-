"""Check that every heading and line survived into the rendered file."""
from __future__ import annotations

import unicodedata

from training.synthetic.render.docx_backend import extract_docx_text
from training.synthetic.render.jobs import RenderJob
from training.synthetic.render.pdf_backend import extract_pdf_text


def normalize(text: str) -> str:
    """Unicode NFC, whitespace runs collapsed to one space, trimmed."""
    return " ".join(unicodedata.normalize("NFC", text).split())


def missing_strings(extracted: str, job: RenderJob) -> list[str]:
    """Return each heading and non-empty line not found as a normalized substring."""
    haystack = normalize(extracted)
    missing: list[str] = []
    seen: set[str] = set()
    for section in job.sections:
        for value in (section.heading, *section.lines):
            needle = normalize(value)
            if not needle or needle in seen:
                continue
            seen.add(needle)
            if needle not in haystack:
                missing.append(value)
    return missing


def check_clean_render(data: bytes, extension: str, job: RenderJob) -> list[str]:
    """Check a clean PDF or DOCX render, returning the strings that are missing."""
    suffix = extension.lower().lstrip(".")
    if suffix == "pdf":
        return missing_strings(extract_pdf_text(data), job)
    if suffix == "docx":
        return missing_strings(extract_docx_text(data), job)
    raise ValueError(f"cannot text-check a .{suffix} file")
