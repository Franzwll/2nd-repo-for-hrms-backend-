"""Location of labelled fact spans inside flattened resume text."""
from __future__ import annotations

import re
import unicodedata

LABELS = ("PERSON", "EDUCATION", "JOB_TITLE", "SKILL", "CERTIFICATION")

_WS_RE = re.compile(r"\s+")


def normalize_text(s: str) -> str:
    """NFC-normalize, collapse every whitespace run to one space, and strip."""
    return _WS_RE.sub(" ", unicodedata.normalize("NFC", s)).strip()


def build_normalized_index(text: str) -> tuple[str, list[int], list[int]]:
    """Map NFC/whitespace-normalized characters back to [start, end) offsets in `text`."""
    norm_chars: list[str] = []
    starts: list[int] = []
    ends: list[int] = []

    idx = 0
    length = len(text)
    while idx < length:
        if text[idx].isspace():
            run_start = idx
            while idx < length and text[idx].isspace():
                idx += 1
            norm_chars.append(" ")
            starts.append(run_start)
            ends.append(idx)
            continue

        cluster_start = idx
        idx += 1
        while idx < length and unicodedata.combining(text[idx]) != 0:
            idx += 1
        nfc_cluster = unicodedata.normalize("NFC", text[cluster_start:idx])
        for ch in nfc_cluster:
            norm_chars.append(ch)
            starts.append(cluster_start)
            ends.append(idx)

    return "".join(norm_chars), starts, ends


def find_fact_spans(
    text: str,
    value: str,
    indexed: tuple[str, list[int], list[int]] | None = None,
) -> list[tuple[int, int]]:
    """Return every (start, end) in `text` matching `value` up to NFC and whitespace."""
    norm_value = normalize_text(value)
    if not norm_value:
        return []
    norm_text, starts, ends = indexed if indexed is not None else build_normalized_index(text)
    spans: list[tuple[int, int]] = []
    pos = norm_text.find(norm_value)
    while pos >= 0:
        end_pos = pos + len(norm_value)
        spans.append((starts[pos], ends[end_pos - 1]))
        pos = norm_text.find(norm_value, end_pos)
    return spans


def _sources(profile: dict) -> list[tuple[str, str]]:
    """Return (label, text) pairs for every fact that gets a span."""
    sources: list[tuple[str, str]] = [("PERSON", profile["person"]["full_name"])]
    for edu in profile["education"]:
        sources.append(("EDUCATION", edu["degree"]))
        sources.append(("EDUCATION", edu["school"]))
    for exp in profile["experience"]:
        sources.append(("JOB_TITLE", exp["title"]))
    for skill in profile["skills"]:
        sources.append(("SKILL", skill["written_as"]))
    for cert in profile["certifications"]:
        sources.append(("CERTIFICATION", cert["name"]))
    return [(label, value) for label, value in sources if value]


def locate_spans(text: str, profile: dict) -> list[dict]:
    """Label every occurrence of each fact, keeping the longest on overlap."""
    indexed = build_normalized_index(text)
    candidates: list[dict] = []
    for label, value in _sources(profile):
        for start, end in find_fact_spans(text, value, indexed=indexed):
            candidates.append(
                {"start": start, "end": end, "label": label, "text": text[start:end]}
            )

    kept: list[dict] = []
    for span in sorted(candidates, key=lambda s: (-(s["end"] - s["start"]), s["start"])):
        if all(span["end"] <= other["start"] or span["start"] >= other["end"] for other in kept):
            kept.append(span)

    kept.sort(key=lambda s: s["start"])
    return kept
