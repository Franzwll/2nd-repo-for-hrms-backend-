"""Build missing-information resume variants by removing contact lines."""
from __future__ import annotations

from collections import Counter
from collections.abc import Mapping, Sequence
from dataclasses import replace
import json
from pathlib import Path
import shutil

from training.synthetic.jsonl import append_jsonl, read_jsonl, truncate_broken_tail
from training.synthetic.render.fonts import find_fonts
from training.synthetic.render.jobs import RenderJob, Section, load_render_jobs, rng_for
from training.synthetic.render.output import render_one

VARIANT_KINDS: tuple[str, ...] = (
    "missing_email",
    "missing_phone",
    "missing_email_phone",
    "missing_name",
)

_KIND_FIELDS: dict[str, tuple[str, ...]] = {
    "missing_email": ("email",),
    "missing_phone": ("phone",),
    "missing_email_phone": ("email", "phone"),
    "missing_name": ("name",),
}
_FIELD_LABELS = {"name": "Full Name", "email": "Email", "phone": "Phone"}
_FIELD_KEYS = {"name": "full_name", "email": "email", "phone": "phone"}
_SPLIT_WEIGHTS = (("train", 0.70), ("dev", 0.10), ("test", 0.20))


def _normalize(text: str) -> str:
    return " ".join(str(text).casefold().split())


def _quotas(per_kind: int) -> dict[str, int]:
    quotas = {split: int(per_kind * weight) for split, weight in _SPLIT_WEIGHTS}
    remainder = per_kind - sum(quotas.values())
    order = sorted(
        _SPLIT_WEIGHTS,
        key=lambda item: (-(per_kind * item[1] - quotas[item[0]]), item[0]),
    )
    for split, _weight in order[:remainder]:
        quotas[split] += 1
    return quotas


def build_variant_job(
    job: RenderJob, profile: Mapping, kind: str, variant_id: str
) -> RenderJob | None:
    """Return the job with the kind's contact line(s) removed, or None if unsafe."""
    person = profile.get("person") or {}
    fields = _KIND_FIELDS[kind]
    values = {field: str(person.get(_FIELD_KEYS[field], "")) for field in fields}
    target_lines = {
        field: f"{_FIELD_LABELS[field]}: {values[field]}" for field in fields
    }

    # Every target line must exist exactly as inserted by plan 3.
    all_lines = [line for section in job.sections for line in section.lines]
    for line in target_lines.values():
        if line not in all_lines:
            return None

    # Safety: the removed value must not appear in any other line.
    for field, value in values.items():
        needle = _normalize(value)
        if not needle:
            return None
        name_tokens = [
            token for token in needle.split() if len(token) > 2
        ] if field == "name" else []
        for line in all_lines:
            if line == target_lines[field]:
                continue
            normalized_line = _normalize(line)
            if needle in normalized_line:
                return None
            if field == "name" and any(token in normalized_line.split() for token in name_tokens):
                return None

    removed = set(target_lines.values())
    new_sections = tuple(
        Section(
            heading=section.heading,
            lines=tuple(line for line in section.lines if line not in removed),
        )
        for section in job.sections
    )
    text = "\n".join(
        line for section in new_sections for line in (section.heading, *section.lines)
    )
    return replace(job, id=variant_id, sections=new_sections, text=text)


def select_variants(
    jobs: Sequence[RenderJob],
    profiles_by_id: Mapping[str, Mapping],
    per_kind: int,
    seed: int,
) -> list[tuple[RenderJob, RenderJob, str]]:
    """Pick (source job, variant job, kind) tuples, spread over splits ~70/10/20."""
    by_split: dict[str, list[RenderJob]] = {}
    for job in jobs:
        by_split.setdefault(job.plan.split, []).append(job)

    quotas = _quotas(per_kind)
    used: set[str] = set()
    selected: list[tuple[RenderJob, RenderJob, str]] = []
    for kind_index, kind in enumerate(VARIANT_KINDS, start=1):
        rng = rng_for(seed, kind, "missing_variants")
        for split_name, _weight in _SPLIT_WEIGHTS:
            quota = quotas[split_name]
            if quota <= 0:
                continue
            pool = [job for job in by_split.get(split_name, []) if job.id not in used]
            shuffled = rng.sample(pool, len(pool)) if pool else []
            chosen = 0
            for job in shuffled:
                if chosen >= quota:
                    break
                variant_id = f"{job.id}-m{kind_index}"
                variant = build_variant_job(
                    job, profiles_by_id.get(job.id, {}), kind, variant_id
                )
                if variant is None:
                    continue
                selected.append((job, variant, kind))
                used.add(job.id)
                chosen += 1
    return selected


def _latest_ok_ids(manifest_path: Path) -> dict[str, dict]:
    latest: dict[str, dict] = {}
    if not Path(manifest_path).exists():
        return latest
    for line in Path(manifest_path).read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if isinstance(row, dict) and row.get("id"):
            latest[row["id"]] = row
    return latest


def main(argv: Sequence[str] | None = None) -> int:
    """Render missing-information variants into the out-dir (resumable)."""
    import argparse

    parser = argparse.ArgumentParser(
        description="Build missing-information resume variants from verified resumes."
    )
    parser.add_argument("--seed", type=int, default=20261201)
    parser.add_argument("--per-kind", type=int, default=15)
    parser.add_argument(
        "--out-dir", type=Path, default=Path("data/synthetic/missing_variants")
    )
    parser.add_argument("--data-dir", type=Path, default=Path("data/synthetic"))
    parser.add_argument("--font-dir", nargs="+", default=[])
    args = parser.parse_args(argv)

    data_dir = Path(args.data_dir)
    out_dir = Path(args.out_dir)
    usage_dir = out_dir if out_dir.exists() else data_dir
    free = shutil.disk_usage(usage_dir).free
    if free < 1_000_000_000:
        print(f"Aborting: free disk space {free / 1e9:.3f} GB is below 1 GB.")
        return 2

    jobs = load_render_jobs(
        data_dir / "results.jsonl",
        data_dir / "ground_truth.jsonl",
        data_dir / "profiles.jsonl",
    )
    profiles_by_id = {
        row["id"]: row for row in read_jsonl(data_dir / "profiles.jsonl")
    }
    render_latest = _latest_ok_ids(data_dir / "render_manifest.jsonl")
    eligible = [
        job
        for job in jobs
        if render_latest.get(job.id, {}).get("status") == "ok"
        and (data_dir / "files" / f"{job.id}.{job.plan.file_extension}").is_file()
    ]
    selected = select_variants(eligible, profiles_by_id, args.per_kind, args.seed)

    sans, serif = find_fonts([Path(item) for item in args.font_dir])
    files_dir = out_dir / "files"
    answer_path = out_dir / "missing_variants.jsonl"
    manifest_path = out_dir / "missing_variants_manifest.jsonl"
    files_dir.mkdir(parents=True, exist_ok=True)
    truncate_broken_tail(manifest_path)
    truncate_broken_tail(answer_path)

    existing_answers = set()
    if answer_path.exists():
        for row in _read_jsonl_tolerant(answer_path):
            if row.get("variant_id"):
                existing_answers.add(row["variant_id"])
    manifest_latest = _latest_ok_ids(manifest_path)

    written: list[dict] = []
    for _source_job, variant_job, kind in selected:
        variant_id = variant_job.id
        target = files_dir / f"{variant_id}.{variant_job.plan.file_extension}"
        previous = manifest_latest.get(variant_id)
        if (
            variant_id in existing_answers
            and previous is not None
            and previous.get("status") == "ok"
            and target.is_file()
        ):
            continue
        record = render_one(variant_job, args.seed, files_dir, sans, serif)
        append_jsonl(manifest_path, record)
        manifest_latest[variant_id] = record
        if record.get("status") != "ok":
            print(f"variant {variant_id} failed: {record.get('status')} {record.get('error')}")
            continue
        answer = {
            "variant_id": variant_id,
            "source_applicant_id": _source_job.id,
            "split": variant_job.plan.split,
            "kind": kind,
            "expected_label": "MISSING",
            "expected_missing": list(_KIND_FIELDS[kind]),
            "layout": variant_job.plan.layout,
            "file_format": variant_job.plan.file_format,
            "file_extension": variant_job.plan.file_extension,
            "quality_level": variant_job.plan.quality_level,
        }
        if variant_id not in existing_answers:
            append_jsonl(answer_path, answer)
            existing_answers.add(variant_id)
        written.append(answer)

    print(f"variants written: {len(written)}")
    for label, key in (("kind", "kind"), ("split", "split"), ("file_format", "file_format")):
        counts = Counter(row[key] for row in written)
        print(f"by {label}: " + ", ".join(f"{name}={counts[name]}" for name in sorted(counts)))
    return 0


def _read_jsonl_tolerant(path: Path) -> list[dict]:
    rows: list[dict] = []
    for line in Path(path).read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if isinstance(row, dict):
            rows.append(row)
    return rows


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
