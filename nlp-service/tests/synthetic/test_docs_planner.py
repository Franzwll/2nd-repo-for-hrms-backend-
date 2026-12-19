"""Tests for the synthetic supporting-document planner."""
from __future__ import annotations

import hashlib
from datetime import date, timedelta
from pathlib import Path

import pytest

from training.synthetic.catalog import REFERENCE_DATE
from training.synthetic.documents.doc_catalog import DOC_LAYOUT_POOLS, DOC_KINDS
from training.synthetic.documents.facts import load_doc_applicants
from training.synthetic.documents.mutations import MUTATIONS, _parse_month
from training.synthetic.documents.planner import build_plan
from training.synthetic.generate_profiles import generate_profiles
from training.synthetic.plan_documents import main

SEED = 20261201
NAME_MUTATIONS = {
    "middle_initial_variation",
    "nickname_added",
    "name_different_person",
    "name_garbled",
    "name_surname_variant",
    "name_nickname_only",
}
GROUP_WEIGHTS = {
    "matched": 0.45,
    "benign": 0.20,
    "discrepancy": 0.25,
    "unable": 0.10,
}
COVERAGE_WEIGHTS = {"full": 0.40, "partial": 0.35, "none": 0.25}
DOCUMENT_KEYS = {
    "doc_id",
    "applicant_id",
    "kind",
    "scorer_type",
    "split",
    "layout",
    "file_format",
    "file_extension",
    "quality_level",
    "claim_ref",
    "mutation",
    "facts",
    "facts_iso",
    "resume_facts",
    "expected_verdict",
    "expectation_strength",
    "scorer_checks_field",
    "effect_under_current_rule",
    "style",
}
COVERAGE_KEYS = {
    "applicant_id",
    "split",
    "coverage",
    "claims",
    "docs",
    "missing_claims",
    "resume_only_outcome",
    "with_documents_outcome",
}


def _fixture(tmp_path: Path, n: int) -> tuple[Path, list, list, list]:
    out_dir = tmp_path / f"n_{n}"
    generate_profiles(n, 42, out_dir)
    applicants = load_doc_applicants(
        out_dir / "profiles.jsonl", out_dir / "ground_truth.jsonl"
    )
    coverage, documents = build_plan(applicants, SEED)
    return out_dir, applicants, coverage, documents


@pytest.fixture(scope="module")
def plan_300(tmp_path_factory):
    out_dir = tmp_path_factory.mktemp("planner_300")
    generate_profiles(300, 42, out_dir)
    applicants = load_doc_applicants(
        out_dir / "profiles.jsonl", out_dir / "ground_truth.jsonl"
    )
    coverage, documents = build_plan(applicants, SEED)
    return applicants, coverage, documents


def test_same_seed_same_plan_and_other_seed_differs(tmp_path):
    _, applicants, coverage, documents = _fixture(tmp_path, 8)
    same_coverage, same_documents = build_plan(applicants, SEED)
    assert same_coverage == coverage
    assert same_documents == documents

    other_coverage, other_documents = build_plan(applicants, SEED + 1)
    assert (other_coverage, other_documents) != (coverage, documents)


def test_document_limit_and_ids_are_unique_and_space_free(plan_300):
    _, coverage, documents = plan_300
    by_applicant: dict[str, list[dict]] = {}
    for row in documents:
        by_applicant.setdefault(row["applicant_id"], []).append(row)
    assert max(row["docs"] for row in coverage) <= 4
    for applicant_id, rows in by_applicant.items():
        assert len(rows) <= 4, applicant_id

    ids = [row["doc_id"] for row in documents]
    assert len(ids) == len(set(ids))
    for doc_id in ids:
        assert " " not in doc_id
        assert "".join(doc_id.split()) == doc_id


def test_coverage_none_has_no_documents_and_partial_lists_missing_claims(plan_300):
    _, coverage, documents = plan_300
    by_applicant: dict[str, list[dict]] = {}
    for row in documents:
        by_applicant.setdefault(row["applicant_id"], []).append(row)

    for row in coverage:
        rows = by_applicant.get(row["applicant_id"], [])
        assert row["docs"] == len(rows)
        if row["coverage"] == "none":
            assert rows == []
        elif row["coverage"] == "full":
            assert row["missing_claims"] == []
        else:
            assert row["missing_claims"]
            documented = {str(doc["claim_ref"]) for doc in rows}
            for ref in row["missing_claims"]:
                assert str(ref) not in documented


def test_layout_comes_from_the_applicants_split_pool(plan_300):
    applicants, _, documents = plan_300
    split_by_id = {applicant.id: applicant.split for applicant in applicants}
    for row in documents:
        split = split_by_id[row["applicant_id"]]
        assert row["split"] == split
        assert row["layout"] in DOC_LAYOUT_POOLS[row["kind"]][split]


def test_discrepancy_documents_make_with_documents_outcome_invalid_credential(plan_300):
    _, coverage, documents = plan_300
    groups: dict[str, set[str]] = {}
    for row in documents:
        groups.setdefault(row["applicant_id"], set()).add(row["mutation"]["group"])

    for row in coverage:
        if "discrepancy" in groups.get(row["applicant_id"], set()):
            assert row["with_documents_outcome"] == "INVALID_CREDENTIAL"
        else:
            assert row["with_documents_outcome"] == row["resume_only_outcome"]


def test_unable_and_missing_do_not_change_the_outcome(plan_300):
    _, coverage, documents = plan_300
    with_discrepancy = {
        row["applicant_id"]
        for row in documents
        if row["mutation"]["group"] == "discrepancy"
    }
    for row in coverage:
        if row["applicant_id"] not in with_discrepancy:
            assert row["with_documents_outcome"] == row["resume_only_outcome"]


def test_heavy_blur_forces_heavy_and_non_native(plan_300):
    _, _, documents = plan_300
    blurred = [row for row in documents if row["mutation"]["tag"] == "heavy_blur"]
    assert blurred
    for row in blurred:
        assert row["quality_level"] == "heavy"
        assert row["file_format"] in ("scanned_pdf", "phone_photo")
        if row["file_format"] == "scanned_pdf":
            assert row["file_extension"] == "pdf"


def test_facts_contain_first_and_last_name_unless_name_mutation(plan_300):
    applicants, _, documents = plan_300
    by_id = {applicant.id: applicant for applicant in applicants}
    for row in documents:
        if row["mutation"]["tag"] in NAME_MUTATIONS:
            continue
        applicant = by_id[row["applicant_id"]]
        name = row["facts"]["NAME"]
        assert applicant.name.first in name
        assert applicant.name.last in name


def test_document_and_coverage_rows_have_the_pinned_keys(plan_300):
    _, coverage, documents = plan_300
    for row in documents:
        assert set(row) == DOCUMENT_KEYS
        assert set(row["mutation"]) == {"tag", "group", "fields"}
        assert {
            "tone",
            "language_mix",
            "name_format",
            "date_style",
            "signatory",
            "reference_no",
            "issue_date",
        } == set(row["style"])
        assert row["kind"] in DOC_KINDS
    for row in coverage:
        assert set(row) == COVERAGE_KEYS


def test_distribution_is_within_tolerance(plan_300):
    _, coverage, documents = plan_300
    total = len(coverage)
    for value, weight in COVERAGE_WEIGHTS.items():
        share = sum(row["coverage"] == value for row in coverage) / total
        assert abs(share - weight) <= 0.08, (value, share)

    normal = [row for row in documents if row["mutation"]["group"] != "unclaimed"]
    for group, weight in GROUP_WEIGHTS.items():
        share = sum(row["mutation"]["group"] == group for row in normal) / len(normal)
        assert abs(share - weight) <= 0.06, (group, share)

    seen = {row["mutation"]["tag"] for row in documents}
    assert set(MUTATIONS) <= seen


def test_plan_does_not_touch_ground_truth_file(tmp_path):
    out_dir, _, _, _ = _fixture(tmp_path, 5)
    path = out_dir / "ground_truth.jsonl"
    before = hashlib.sha256(path.read_bytes()).hexdigest()
    applicants = load_doc_applicants(
        out_dir / "profiles.jsonl", out_dir / "ground_truth.jsonl"
    )
    build_plan(applicants, SEED + 7)
    assert hashlib.sha256(path.read_bytes()).hexdigest() == before


def test_cli_writes_both_plan_files(tmp_path, capsys):
    out_dir = tmp_path / "cli"
    generate_profiles(5, 42, out_dir)
    assert main(["--out", str(out_dir), "--seed", str(SEED)]) == 0
    coverage = (out_dir / "document_coverage.jsonl").read_text(encoding="utf-8")
    documents = (out_dir / "document_plan.jsonl").read_text(encoding="utf-8")
    assert len(coverage.splitlines()) == 5
    assert len(documents.splitlines()) >= 5
    printed = capsys.readouterr().out
    assert "by kind" in printed
    assert "by coverage" in printed


def test_issue_dates_follow_printed_facts(plan_300):
    _, _, documents = plan_300
    for row in documents:
        issue = date.fromisoformat(row["style"]["issue_date"])
        assert row["style"]["reference_no"].split("-")[1] == str(issue.year), row["doc_id"]
        facts = row["facts"]
        if row["kind"] in ("diploma", "tor"):
            assert issue.year == int(facts["END_YEAR"]), row["doc_id"]
            assert 5 <= issue.month <= 8, row["doc_id"]
        elif row["kind"] == "credential":
            assert issue.year == int(facts["YEAR"]), row["doc_id"]
        else:
            end = facts["END"]
            if end.casefold() == "present":
                assert REFERENCE_DATE - timedelta(days=60) <= issue <= REFERENCE_DATE, row[
                    "doc_id"
                ]
            else:
                year, month = _parse_month(end)
                start = date(year, month, 1)
                assert start + timedelta(days=1) <= issue <= start + timedelta(days=60), row[
                    "doc_id"
                ]


def test_native_and_phone_quality_rules(plan_300):
    _, _, documents = plan_300
    for row in documents:
        if row["file_format"] == "native_pdf":
            assert row["quality_level"] == "clean", row["doc_id"]
        if row["file_format"] == "phone_photo":
            assert row["quality_level"] != "clean", row["doc_id"]
