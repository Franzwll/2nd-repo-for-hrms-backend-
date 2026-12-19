"""Tests for re-derived skill labels under the current dictionary."""
from __future__ import annotations

import json
from pathlib import Path

import pytest

from training.synthetic.skill_labels import derive_skill_labels

KNOWN_FLIPPED = {
    ("app_0020", "wok and range cooking"),
    ("app_0021", "garnishing and pass inspection"),
    ("app_0024", "garnishing and pass inspection"),
    ("app_0189", "back-of-house batch cooking"),
    ("app_0191", "back-of-house batch cooking"),
    ("app_0247", "back-of-house batch cooking"),
    ("app_0254", "wok and range cooking"),
    ("app_0278", "wok and range cooking"),
    ("app_0286", "wok and range cooking"),
}


def _fixture(tmp_path: Path, skills_reference: dict) -> tuple[Path, Path, Path]:
    profiles = tmp_path / "profiles.jsonl"
    profiles.write_text(
        json.dumps(
            {
                "id": "app_0001",
                "skills": [
                    {"name": "Cooking", "written_as": "cooking"},
                    {"name": "Cleaning", "written_as": "cleaning inspection"},
                ],
            }
        )
        + "\n",
        encoding="utf-8",
    )
    ground_truth = tmp_path / "ground_truth.jsonl"
    ground_truth.write_text(
        json.dumps(
            {
                "id": "app_0001",
                "skills": [
                    {"canonical": "Cooking", "written_as": "cooking", "in_dictionary": False},
                    {
                        "canonical": "Cleaning",
                        "written_as": "cleaning inspection",
                        "in_dictionary": True,
                    },
                ],
            }
        )
        + "\n",
        encoding="utf-8",
    )
    data_dir = tmp_path / "refdata"
    data_dir.mkdir()
    (data_dir / "skills.json").write_text(json.dumps(skills_reference), encoding="utf-8")
    (data_dir / "certifications.json").write_text("{}", encoding="utf-8")
    (data_dir / "job_roles.json").write_text("{}", encoding="utf-8")
    return profiles, ground_truth, data_dir


def test_flipped_detection_and_header_row(tmp_path):
    profiles, ground_truth, data_dir = _fixture(
        tmp_path, {"Cooking": ["cooking"], "Cleaning": ["cleaning inspection"]}
    )
    rows = derive_skill_labels(profiles, ground_truth, data_dir=data_dir)

    header = rows[0]
    assert header["record"] == "header"
    assert "service_commit" in header
    assert header["reference_files"] == [
        "certifications.json",
        "job_roles.json",
        "skills.json",
    ]
    data_rows = rows[1:]
    assert all(row["dictionary_fingerprint"] == header["dictionary_fingerprint"] for row in data_rows)
    cooking, cleaning = data_rows
    assert cooking["in_dictionary_at_generation"] is False
    assert cooking["in_dictionary_now"] is True
    assert cooking["flipped"] is True
    assert cleaning["flipped"] is False


def test_fingerprint_is_stable_across_runs(tmp_path):
    profiles, ground_truth, data_dir = _fixture(tmp_path, {"Cooking": ["cooking"]})
    first = derive_skill_labels(profiles, ground_truth, data_dir=data_dir)
    second = derive_skill_labels(profiles, ground_truth, data_dir=data_dir)
    assert first == second


def test_fingerprint_changes_when_reference_file_changes(tmp_path):
    profiles, ground_truth, data_dir = _fixture(tmp_path, {"Cooking": ["cooking"]})
    before = derive_skill_labels(profiles, ground_truth, data_dir=data_dir)
    (data_dir / "skills.json").write_text(
        json.dumps({"Cleaning": ["cleaning inspection"]}), encoding="utf-8"
    )
    after = derive_skill_labels(profiles, ground_truth, data_dir=data_dir)
    assert after[0]["dictionary_fingerprint"] != before[0]["dictionary_fingerprint"]
    assert after[1]["in_dictionary_now"] is False
    assert after[1]["flipped"] is False


def test_known_dictionary_drift():
    base = Path(__file__).resolve().parents[2] / "data" / "synthetic"
    rows = derive_skill_labels(base / "profiles.jsonl", base / "ground_truth.jsonl")
    flipped = {
        (row["id"], row["written_as"]) for row in rows if row.get("flipped")
    }
    assert flipped == KNOWN_FLIPPED, (
        "Dictionary drift changed since commit 187f5c74; "
        f"expected {sorted(KNOWN_FLIPPED)}, got {sorted(flipped)}"
    )
