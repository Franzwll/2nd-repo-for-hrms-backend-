"""Location of labelled fact spans inside flattened resume text."""
from __future__ import annotations

LABELS = ("PERSON", "EDUCATION", "JOB_TITLE", "SKILL", "CERTIFICATION")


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
    """Label every exact occurrence of each fact, keeping the longest on overlap."""
    candidates: list[dict] = []
    for label, value in _sources(profile):
        start = text.find(value)
        while start >= 0:
            end = start + len(value)
            candidates.append(
                {"start": start, "end": end, "label": label, "text": text[start:end]}
            )
            start = text.find(value, end)

    kept: list[dict] = []
    for span in sorted(candidates, key=lambda s: (-(s["end"] - s["start"]), s["start"])):
        if all(span["end"] <= other["start"] or span["start"] >= other["end"] for other in kept):
            kept.append(span)

    kept.sort(key=lambda s: s["start"])
    return kept
