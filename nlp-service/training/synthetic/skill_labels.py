"""Re-derive skill dictionary flags under the current reference data."""
from __future__ import annotations

from collections.abc import Sequence
import hashlib
import json
from pathlib import Path
import subprocess

from app import config
from app.services import reference_data as refdata
from training.synthetic.jsonl import read_jsonl

REFERENCE_FILES: tuple[str, ...] = (
    "certifications.json",
    "job_roles.json",
    "skills.json",
)


def _reference_files(data_dir: Path) -> list[str]:
    return [name for name in REFERENCE_FILES if (data_dir / name).is_file()]


def _fingerprint(data_dir: Path, files: Sequence[str]) -> str:
    digest = hashlib.sha256()
    for name in files:
        digest.update(name.encode("utf-8"))
        digest.update(b"\0")
        digest.update((data_dir / name).read_bytes())
        digest.update(b"\0")
    return digest.hexdigest()


def _git_commit(start: Path) -> str | None:
    for parent in (start.resolve(), *start.resolve().parents):
        if (parent / ".git").exists():
            try:
                result = subprocess.run(
                    ["git", "-C", str(parent), "rev-parse", "HEAD"],
                    capture_output=True,
                    text=True,
                    timeout=10,
                    check=True,
                )
            except (OSError, subprocess.SubprocessError):
                return None
            commit = result.stdout.strip()
            return commit or None
    return None


def derive_skill_labels(
    profiles_path: Path,
    ground_truth_path: Path,
    data_dir: Path | None = None,
) -> list[dict]:
    """Return header + one row per profile skill wording with current flags."""
    profiles_path = Path(profiles_path)
    ground_truth_path = Path(ground_truth_path)
    resolved_data_dir = Path(data_dir) if data_dir is not None else Path(config.DATA_DIR)
    files = _reference_files(resolved_data_dir)
    fingerprint = _fingerprint(resolved_data_dir, files)

    skills_path = resolved_data_dir / "skills.json"
    skills_reference = (
        json.loads(skills_path.read_text(encoding="utf-8")) if skills_path.is_file() else {}
    )

    ground_truth = {row["id"]: row for row in read_jsonl(ground_truth_path)}
    rows: list[dict] = [
        {
            "record": "header",
            "service_commit": _git_commit(profiles_path.parent),
            "dictionary_fingerprint": fingerprint,
            "reference_files": files,
        }
    ]
    for profile in read_jsonl(profiles_path):
        applicant_id = profile["id"]
        stored_skills = (ground_truth.get(applicant_id) or {}).get("skills") or []
        stored_by_key = {
            (entry.get("canonical"), entry.get("written_as")): entry
            for entry in stored_skills
        }
        for index, skill in enumerate(profile.get("skills") or []):
            canonical = skill.get("name")
            written_as = skill.get("written_as", "")
            stored = None
            if index < len(stored_skills):
                candidate = stored_skills[index]
                if (
                    candidate.get("canonical") == canonical
                    and candidate.get("written_as") == written_as
                ):
                    stored = candidate
            if stored is None:
                stored = stored_by_key.get((canonical, written_as))
            at_generation = bool(stored.get("in_dictionary")) if stored else False
            classified = refdata.classify_items([written_as], skills_reference)
            now = bool(classified["recognized"])
            rows.append(
                {
                    "id": applicant_id,
                    "canonical": canonical,
                    "written_as": written_as,
                    "in_dictionary_at_generation": at_generation,
                    "in_dictionary_now": now,
                    "flipped": now != at_generation,
                    "dictionary_fingerprint": fingerprint,
                }
            )
    return rows
