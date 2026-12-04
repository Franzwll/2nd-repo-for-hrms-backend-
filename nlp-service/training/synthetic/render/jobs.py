"""Load verified resumes from the plan-2 JSONL files as render jobs."""
from __future__ import annotations

import json
import random
from collections.abc import Collection, Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import NamedTuple

from training.synthetic.generate_resumes import insert_personal_details
from training.synthetic.reply import ReplyFormatError, parse_reply

_PLAN_FIELDS = ("split", "layout", "file_format", "file_extension", "quality_level")


class Section(NamedTuple):
    """One heading and its verbatim lines."""

    heading: str
    lines: tuple[str, ...]


@dataclass(frozen=True)
class RenderPlan:
    """The rendering assignment from the ground-truth record."""

    split: str
    layout: str
    file_format: str
    file_extension: str
    quality_level: str


@dataclass(frozen=True)
class RenderJob:
    """Everything needed to render one verified resume."""

    id: str
    sections: tuple[Section, ...]
    plan: RenderPlan
    section_names: Mapping[str, str | None]
    text: str


def _read_rows(path: Path) -> list[dict]:
    """Read JSONL rows, skipping blank, corrupt, and non-object lines."""
    path = Path(path)
    if not path.exists():
        return []
    rows: list[dict] = []
    with path.open("r", encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            try:
                row = json.loads(line)
            except ValueError:
                continue
            if isinstance(row, dict):
                rows.append(row)
    return rows


def _index_by_id(rows: list[dict], key: str | None = None) -> dict[str, dict]:
    indexed: dict[str, dict] = {}
    for row in rows:
        rid = row.get("id")
        if not isinstance(rid, str):
            continue
        if key is not None and not isinstance(row.get(key), dict):
            continue
        indexed[rid] = row
    return indexed


def _to_plan(rendering: dict) -> RenderPlan | None:
    values: dict[str, str] = {}
    for field in _PLAN_FIELDS:
        value = rendering.get(field)
        if not isinstance(value, str):
            return None
        values[field] = value
    return RenderPlan(**values)


def _to_sections(profile: dict, raw: str) -> tuple[Section, ...] | None:
    try:
        parsed = parse_reply(raw)
        with_contact = insert_personal_details(profile, parsed)
    except (ReplyFormatError, KeyError, TypeError):
        return None
    return tuple(
        Section(heading=item["heading"], lines=tuple(item["lines"]))
        for item in with_contact
    )


def load_render_jobs(
    results_path: Path,
    ground_truth_path: Path,
    profiles_path: Path,
    ids: Collection[str] | None = None,
) -> list[RenderJob]:
    """Return one job per verified id, sorted by id, using the last verified record."""
    wanted = set(ids) if ids is not None else None
    verified = _index_by_id(
        [row for row in _read_rows(results_path) if row.get("status") == "verified"]
    )
    ground_truth = _index_by_id(_read_rows(ground_truth_path), key="rendering")
    profiles = _index_by_id(_read_rows(profiles_path), key="style")

    jobs: list[RenderJob] = []
    for rid in sorted(verified):
        if wanted is not None and rid not in wanted:
            continue
        plan = _to_plan(ground_truth[rid]["rendering"]) if rid in ground_truth else None
        profile = profiles.get(rid)
        if plan is None or profile is None:
            continue
        raw = verified[rid].get("raw")
        sections = _to_sections(profile, raw) if isinstance(raw, str) else None
        if sections is None:
            continue
        text = verified[rid].get("text")
        jobs.append(
            RenderJob(
                id=rid,
                sections=sections,
                plan=plan,
                section_names=dict(profile["style"].get("section_names") or {}),
                text=text if isinstance(text, str) else "",
            )
        )
    return jobs


def rng_for(seed: int, job_id: str, purpose: str) -> random.Random:
    """Return the deterministic random generator for one job and purpose."""
    return random.Random(f"{seed}:{job_id}:{purpose}")
