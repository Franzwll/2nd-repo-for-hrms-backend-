"""Tests for the supporting-document facts source."""
import json
from pathlib import Path

import pytest

from training.synthetic.documents.facts import (
    CertificationClaim,
    DocApplicant,
    EducationClaim,
    ExperienceClaim,
    NameParts,
    ProfileDriftError,
    load_doc_applicants,
)
from training.synthetic.generate_profiles import build_dataset, generate_profiles
from training.synthetic.jsonl import read_jsonl


def _fixture(tmp_path: Path, n: int = 5) -> tuple[Path, Path]:
    out_dir = tmp_path / f"n_{n}"
    generate_profiles(n, 42, out_dir)
    return out_dir / "profiles.jsonl", out_dir / "ground_truth.jsonl"


def _rewrite_profiles(path: Path, rows: list[dict]) -> None:
    path.write_text(
        "".join(json.dumps(row) + "\n" for row in rows),
        encoding="utf-8",
    )


def test_loads_all_fields_with_full_middle_name(tmp_path):
    profiles_path, gt_path = _fixture(tmp_path)
    applicants, _, ground_truths, _ = build_dataset(5, 42)
    docs = {doc.id: doc for doc in load_doc_applicants(profiles_path, gt_path)}

    assert set(docs) == {app.applicant_id for app in applicants}
    for applicant, ground_truth in zip(applicants, ground_truths, strict=True):
        doc = docs[applicant.applicant_id]
        assert isinstance(doc, DocApplicant)
        assert doc.name == NameParts(
            first=applicant.first_name,
            middle=applicant.middle_name,
            last=applicant.last_name,
        )
        assert doc.education == tuple(
            EducationClaim(
                degree=edu.degree,
                school=edu.school,
                level=edu.level,
                start_year=edu.start_year,
                end_year=edu.end_year,
                status=edu.status,
            )
            for edu in applicant.education
        )
        assert doc.experience == tuple(
            ExperienceClaim(
                title=exp.title,
                employer=exp.employer,
                city=exp.city,
                start=iso["start"],
                end=iso["end"],
            )
            for exp, iso in zip(
                applicant.experience, ground_truth["experience_iso"], strict=True
            )
        )
        assert doc.certifications == tuple(
            CertificationClaim(name=cert.name, issuer=cert.issuer, year=cert.year)
            for cert in applicant.certifications
        )

    assert any(len(doc.name.middle) > 1 for doc in docs.values())


def test_split_and_outcome_come_from_ground_truth(tmp_path):
    profiles_path, gt_path = _fixture(tmp_path)
    ground_truths = {row["id"]: row for row in read_jsonl(gt_path)}
    for doc in load_doc_applicants(profiles_path, gt_path):
        gt = ground_truths[doc.id]
        assert doc.split == gt["rendering"]["split"]
        assert doc.resume_only_outcome == gt["computed_outcome"]


def test_rebuilt_profiles_match_stored_rows(tmp_path):
    profiles_path, gt_path = _fixture(tmp_path)
    docs = load_doc_applicants(profiles_path, gt_path)
    assert len(docs) == 5


def test_drift_raises_with_the_id(tmp_path):
    profiles_path, gt_path = _fixture(tmp_path)
    rows = read_jsonl(profiles_path)
    rows[2]["person"]["city"] = "Nowhere City"
    _rewrite_profiles(profiles_path, rows)

    with pytest.raises(ProfileDriftError) as exc:
        load_doc_applicants(profiles_path, gt_path)
    assert exc.value.applicant_id == rows[2]["id"]
    assert rows[2]["id"] in str(exc.value)


def test_ids_filter_and_sorted_order(tmp_path):
    profiles_path, gt_path = _fixture(tmp_path)
    docs = load_doc_applicants(profiles_path, gt_path, ids=["app_0003", "app_0001"])
    assert [doc.id for doc in docs] == ["app_0001", "app_0003"]

    none = load_doc_applicants(profiles_path, gt_path)
    assert [doc.id for doc in none] == sorted(doc.id for doc in none)


def test_present_end_is_lowercase_present(tmp_path):
    profiles_path, gt_path = _fixture(tmp_path, n=6)
    ends = [claim.end for doc in load_doc_applicants(profiles_path, gt_path) for claim in doc.experience]
    assert "present" in ends
    assert not any(end.lower() != end for end in ends)
    for end in ends:
        assert end == "present" or len(end) == 7 and end[4] == "-"
