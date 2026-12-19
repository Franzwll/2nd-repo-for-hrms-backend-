"""Render supporting documents from the plan and write the manifest."""
from __future__ import annotations

from collections import Counter
from collections.abc import Sequence
from datetime import datetime, timezone
import errno
import json
import os
from pathlib import Path
import random
import shutil

from training.synthetic.documents.check import check_clean_render
from training.synthetic.documents.doc_catalog import DOC_KINDS, SIGNATORIES
from training.synthetic.documents.formats import HeicUnavailable, render_file
from training.synthetic.documents.layouts import FOOTER_TEXT, choose_doc_theme
from training.synthetic.documents.pdf_docs import draw_document
from training.synthetic.documents.wording import (
    NoTemplate,
    choose_held_out_writer,
    eligible_with_level,
    fill,
    load_library,
)
from training.synthetic.jsonl import append_jsonl, read_jsonl
from training.synthetic.render.fonts import find_fonts
from training.synthetic.render.jobs import rng_for
from training.synthetic.render.pdf_backend import pdf_page_count

FAILED_STATUSES = frozenset(
    {
        "fact_check_failed",
        "mutation_check_failed",
        "error",
        "skipped_heic_unavailable",
        "no_wording",
    }
)
_SIZE_ESTIMATES = {"native_pdf": 60_000, "scanned_pdf": 60_000, "phone_photo": 30_000}


def _atomic_write(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.tmp")
    try:
        tmp.write_bytes(data)
        os.replace(tmp, path)
    except BaseException:
        tmp.unlink(missing_ok=True)
        raise


def _base_record(row: dict) -> dict:
    style = row.get("style") or {}
    quality = row.get("quality_level")
    applied = quality
    return {
        "doc_id": row.get("doc_id"),
        "applicant_id": row.get("applicant_id"),
        "status": "error",
        "path": None,
        "kind": row.get("kind"),
        "layout": row.get("layout"),
        "file_format": row.get("file_format"),
        "file_extension": row.get("file_extension"),
        "quality_level": quality,
        "quality_level_applied": applied,
        "pages": 0,
        "bytes": 0,
        "wording_id": None,
        "wording_source": None,
        "wording_language_mix": None,
        "wording_tone": None,
        "wording_level": None,
        "planned_language_mix": style.get("language_mix"),
        "planned_tone": style.get("tone"),
        "effects": {},
        "theme": None,
        "missing_facts": [],
        "violations": [],
        "error": None,
        "ts": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }


def _signatory_title(row: dict) -> str:
    name = (row.get("style") or {}).get("signatory", "")
    for signatory in SIGNATORIES.get(row.get("split", ""), ()):
        if signatory.name == name:
            return signatory.title_by_kind.get(row.get("kind", ""), "")
    return ""


def render_one(row, library, held_out_writer, seed, out_dir, sans, serif) -> dict:
    """Render one plan row; writes the file only when every check passes."""
    out_dir = Path(out_dir)
    record = _base_record(row)
    style = row.get("style") or {}
    try:
        templates, level = eligible_with_level(
            library,
            row["kind"],
            style.get("language_mix", "english"),
            style.get("tone", "formal"),
            row.get("split", "train"),
            held_out_writer,
        )
    except NoTemplate as exc:
        record["status"] = "no_wording"
        record["error"] = str(exc)
        return record

    template = rng_for(seed, row["doc_id"], "wording").choice(templates)
    record.update(
        {
            "wording_id": template.id,
            "wording_source": template.source,
            "wording_language_mix": template.language_mix,
            "wording_tone": template.tone,
            "wording_level": level,
        }
    )

    try:
        facts = dict(row.get("facts") or {})
        facts["ISSUE_DATE"] = style.get("issue_date", "")
        facts["SIGNATORY"] = style.get("signatory", "")
        facts["SIGNATORY_TITLE"] = _signatory_title(row)
        paragraphs, closing = fill(template, facts)
        text = (
            " ".join(paragraphs)
            + " "
            + closing
            + " "
            + FOOTER_TEXT
            + " "
            + " ".join(str(value) for value in (row.get("facts") or {}).values())
        )
        theme = choose_doc_theme(
            rng_for(seed, row["doc_id"], "theme"), sans, serif, text
        )
        record["theme"] = {
            "sans": theme.sans.name,
            "serif": theme.serif.name,
            "accent_hex": theme.accent_hex,
            "border_hex": theme.border_hex,
            "margin_mm": theme.margin_mm,
        }
        clean_pdf = draw_document(
            row, paragraphs, closing, theme, rng_for(seed, row["doc_id"], "draw")
        )
    except OSError as exc:
        if exc.errno == errno.ENOSPC:
            raise
        record["status"] = "error"
        record["error"] = str(exc)
        return record
    except Exception as exc:  # one failing document never stops the run
        record["status"] = "error"
        record["error"] = str(exc)
        return record

    check = check_clean_render(clean_pdf, row)
    record["missing_facts"] = check["missing"]
    record["violations"] = check["violations"]
    if check["missing"]:
        record["status"] = "fact_check_failed"
        return record
    if check["violations"]:
        record["status"] = "mutation_check_failed"
        return record

    try:
        data, effects = render_file(row, clean_pdf, seed)
    except HeicUnavailable as exc:
        record["status"] = "skipped_heic_unavailable"
        record["error"] = str(exc)
        return record
    except OSError as exc:
        if exc.errno == errno.ENOSPC:
            raise
        record["status"] = "error"
        record["error"] = str(exc)
        return record
    except Exception as exc:
        record["status"] = "error"
        record["error"] = str(exc)
        return record

    extension = str(row.get("file_extension", "")).lower().lstrip(".")
    relative = Path(str(row.get("applicant_id"))) / f"{row.get('doc_id')}.{extension}"
    try:
        _atomic_write(out_dir / relative, data)
    except OSError as exc:
        if exc.errno == errno.ENOSPC:
            raise
        record["status"] = "error"
        record["error"] = str(exc)
        return record

    record.update(
        {
            "status": "ok",
            "path": relative.as_posix(),
            "pages": 1 if row.get("file_format") == "phone_photo" else pdf_page_count(data),
            "bytes": len(data),
            "effects": effects,
        }
    )
    if effects.get("preset_level"):
        record["quality_level_applied"] = effects["preset_level"]
    return record


def _latest_manifest(path: Path) -> dict[str, dict]:
    latest: dict[str, dict] = {}
    if not Path(path).exists():
        return latest
    for line in Path(path).read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        try:
            record = json.loads(line)
        except ValueError:
            continue
        if isinstance(record, dict) and record.get("doc_id"):
            latest[record["doc_id"]] = record
    return latest


def _verified_ids(results_path: Path) -> set[str]:
    verified: set[str] = set()
    latest: dict[str, str] = {}
    if not Path(results_path).exists():
        return verified
    for line in Path(results_path).read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if isinstance(row, dict) and row.get("id"):
            latest[row["id"]] = str(row.get("status"))
    return {applicant_id for applicant_id, status in latest.items() if status == "verified"}


def _select_candidates(rows, latest, out_dir, verified, args) -> tuple[list[dict], int]:
    # The limit selects the first N verified rows; already-rendered rows among
    # them are then skipped, so a rerun renders nothing new.
    considered: list[dict] = []
    skipped = 0
    for row in rows:
        if args.ids and row.get("applicant_id") not in args.ids:
            continue
        if not args.include_unverified and row.get("applicant_id") not in verified:
            skipped += 1
            continue
        considered.append(row)
    if args.limit is not None:
        considered = considered[: args.limit]

    candidates: list[dict] = []
    for row in considered:
        previous = latest.get(row.get("doc_id"))
        if previous is not None and not args.overwrite:
            if previous.get("status") == "ok":
                relative = previous.get("path")
                target = Path(out_dir) / relative if relative else None
                if target is not None and target.exists() and target.stat().st_size > 0:
                    skipped += 1
                    continue
            elif previous.get("status") in FAILED_STATUSES and not args.retry_failed:
                skipped += 1
                continue
        candidates.append(row)
    return candidates, skipped


def summary_counts(pairs) -> dict[str, dict[str, int]]:
    """Count (record, row) pairs by kind/status, layout, group, quality, wording."""
    counts: dict[str, dict[str, int]] = {
        key: {}
        for key in (
            "kind_status",
            "layout",
            "mutation_group",
            "quality_level",
            "wording_level_split",
            "wording_source",
        )
    }

    def add(key: str, value: str) -> None:
        counts[key][value] = counts[key].get(value, 0) + 1

    for record, row in pairs:
        add("kind_status", f"{record.get('kind')}/{record.get('status')}")
        add("layout", str(record.get("layout")))
        add("mutation_group", str((row.get("mutation") or {}).get("group")))
        add("quality_level", str(record.get("quality_level")))
        add(
            "wording_level_split",
            f"{row.get('split')}/{record.get('wording_level') or 'none'}",
        )
        add("wording_source", str(record.get("wording_source") or "none"))
    return counts


def format_summary(counts: dict[str, dict[str, int]]) -> str:
    lines: list[str] = []
    for key in counts:
        lines.append(f"by {key.replace('_', ' ')}")
        for value in sorted(counts[key]):
            lines.append(f"  {value:<40} {counts[key][value]}")
        lines.append("")
    return "\n".join(lines).rstrip()


def main(argv: Sequence[str] | None = None) -> int:
    """Render planned documents and append manifest records."""
    import argparse

    parser = argparse.ArgumentParser(description="Render synthetic supporting documents.")
    parser.add_argument("--seed", type=int, default=20261201)
    parser.add_argument("--limit", type=int, default=None)
    parser.add_argument("--ids", nargs="+", default=None)
    parser.add_argument("--out-dir", type=Path, default=Path("data/synthetic/doc_files"))
    parser.add_argument("--plan", type=Path, default=Path("data/synthetic/document_plan.jsonl"))
    parser.add_argument("--library", type=Path, default=Path("data/synthetic/doc_wording.jsonl"))
    parser.add_argument("--manifest", type=Path, default=Path("data/synthetic/doc_manifest.jsonl"))
    parser.add_argument("--include-unverified", action="store_true")
    parser.add_argument("--overwrite", action="store_true")
    parser.add_argument("--retry-failed", action="store_true")
    parser.add_argument("--font-dir", nargs="+", default=[])
    parser.add_argument("--min-free-gb", type=float, default=2.0)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args(argv)

    rows = read_jsonl(Path(args.plan))
    library = load_library(Path(args.library))
    verified = _verified_ids(Path(args.plan).parent / "results.jsonl")
    latest = _latest_manifest(Path(args.manifest))
    candidates, skipped = _select_candidates(rows, latest, Path(args.out_dir), verified, args)
    held_by_kind = {
        kind: choose_held_out_writer(library, kind) for kind in DOC_KINDS
    }

    estimated_bytes = sum(
        _SIZE_ESTIMATES.get(row.get("file_format", ""), 60_000) for row in candidates
    )
    estimated_gb = estimated_bytes / 1e9

    Path(args.out_dir).mkdir(parents=True, exist_ok=True)
    if args.dry_run:
        level_counts: Counter = Counter()
        for row in candidates:
            style = row.get("style") or {}
            try:
                _templates, level = eligible_with_level(
                    library,
                    row["kind"],
                    style.get("language_mix", "english"),
                    style.get("tone", "formal"),
                    row.get("split", "train"),
                    held_by_kind[row["kind"]],
                )
            except NoTemplate:
                level = "no_wording"
            level_counts[(row.get("split"), level)] += 1
        print(f"Dry run: would render {len(candidates)} documents (skipped {skipped})")
        print(f"Estimated size: {estimated_gb:.3f} GB")
        print("wording_level counts by split:")
        for split in ("train", "dev", "test"):
            parts = " ".join(
                f"{level}={level_counts.get((split, level), 0)}"
                for level in ("exact", "any_tone", "any_mix", "no_wording")
            )
            print(f"  {split}: {parts}")
        usage = shutil.disk_usage(Path(args.out_dir))
        if usage.free < args.min_free_gb * 1e9:
            print(
                f"Aborting: free space {usage.free / 1e9:.3f} GB is below "
                f"--min-free-gb {args.min_free_gb} GB."
            )
            return 2
        return 0

    print(f"Documents to write: {len(candidates)} (skipped {skipped})")
    print(f"Estimated size: {estimated_gb:.3f} GB")
    usage = shutil.disk_usage(Path(args.out_dir))
    if usage.free < args.min_free_gb * 1e9:
        print(
            f"Aborting: free space {usage.free / 1e9:.3f} GB is below "
            f"--min-free-gb {args.min_free_gb} GB."
        )
        return 2

    sans, serif = find_fonts([Path(directory) for directory in args.font_dir])
    pairs: list[tuple[dict, dict]] = []
    out_of_space = False
    for row in candidates:
        try:
            record = render_one(
                row,
                library,
                held_by_kind[row["kind"]],
                args.seed,
                Path(args.out_dir),
                sans,
                serif,
            )
        except OSError as exc:
            if exc.errno == errno.ENOSPC:
                print("Out of space: stopping cleanly; no manifest line for this document.")
                out_of_space = True
                break
            raise
        try:
            append_jsonl(Path(args.manifest), record)
        except OSError as exc:
            if exc.errno == errno.ENOSPC:
                print("Out of space: stopping cleanly; no manifest line for this document.")
                out_of_space = True
                break
            raise
        pairs.append((record, row))

    print(format_summary(summary_counts(pairs)))
    print(f"skipped {skipped}")
    return 1 if out_of_space else 0
