"""Tests for SOP 1 and SOP 2 evaluators (hand-built cases and responses)."""
from __future__ import annotations

import json
from pathlib import Path

import pytest

from training.synthetic.evaluation.cases import EvalCase, load_eval_cases
from training.synthetic.evaluation.sop12 import (
    TAG_LABELS,
    evaluate_missing_variants,
    evaluate_sop1,
    evaluate_sop2,
    expected_counts,
    expected_labels,
    load_missing_variants,
)

DATA_DIR = Path(__file__).resolve().parents[2] / "data" / "synthetic"
METHOD_DOC = Path(__file__).resolve().parents[3] / "docs" / "synthetic-evaluation-method.md"


def _case(
    applicant_id="app_0001",
    split="train",
    fmt="native_pdf",
    quality="clean",
    layout="single_column",
    defects=(),
    traps=(),
    skills=(),
):
    return EvalCase(
        applicant_id=applicant_id,
        split=split,
        resume_path=Path(f"{applicant_id}.pdf"),
        resume_format=fmt,
        resume_layout=layout,
        resume_quality=quality,
        job_id="front_desk",
        requirements={"title": "Front Desk", "required_certifications": ["Housekeeping NC II"]},
        open_jobs=[],
        gt_outcome_resume_only="PERFECT_FOR_THE_JOB",
        gt_outcome_with_documents="PERFECT_FOR_THE_JOB",
        gt_qualification_level=3,
        gt_defects=tuple(defects),
        gt_trap_tags=tuple(traps),
        gt_gaps={},
        text="Maria Dela Cruz maria@example.com 0917-555-1234",
        spans=(),
        skills=tuple(skills),
        facts={
            "name": "Maria Dela Cruz",
            "email": "maria@example.com",
            "phone": "0917-555-1234",
            "education": [],
            "job_titles": [],
            "certifications": [],
            "skills": [],
        },
        documents=(),
        missing_claims=(),
        applicant_name="Maria Dela Cruz",
    )


def _response(case, processing="PROCESSED", decision="PERFECT_FOR_THE_JOB", validation=None, profile=None):
    return {
        "applicant_id": case.applicant_id,
        "split": case.split,
        "score": {
            "call": "score",
            "status_code": 200,
            "ok": True,
            "error_kind": None,
            "latency_s": 0.1,
            "body": {
                "success": True,
                "processing_status": processing,
                "screening_status": decision,
                "match_score": 90.0,
                "profile": profile
                if profile is not None
                else {
                    "personal_information": {"name": "Maria Dela Cruz"},
                    "education": [{"degree": "BSHM"}],
                },
                "validation": validation or {},
            },
            "raw_text": None,
        },
        "verifications": [],
        "reclassify": None,
        "ts": "2026-12-16T00:00:00+00:00",
    }


def _sop1_set(tmp_path):
    clean = _case("app_0001", skills=({"canonical": "Y", "written_as": "y", "in_dictionary_now": True},))
    defect = _case("app_0002", defects=("malformed_email",), traps=("malformed_email",))
    false_flag = _case(
        "app_0003",
        split="dev",
        fmt="scanned_pdf",
        quality="mild",
        layout="dense_compact",
        skills=({"canonical": "Y", "written_as": "y", "in_dictionary_now": True},),
    )
    unrecognized = _case(
        "app_0004",
        split="dev",
        fmt="scanned_pdf",
        quality="mild",
        layout="dense_compact",
        skills=({"canonical": "X", "written_as": "x", "in_dictionary_now": False},),
    )
    cases = [clean, defect, false_flag, unrecognized]
    responses = [
        _response(clean),
        _response(
            defect,
            processing="PARTIALLY_PROCESSED",
            decision="INVALID_CREDENTIAL",
            validation={"invalid_format": ["email"]},
        ),
        _response(false_flag, processing="PARTIALLY_PROCESSED"),
        _response(
            unrecognized,
            processing="PARTIALLY_PROCESSED",
            decision="FIT_FOR_OTHER_JOB",
            validation={"skill_analysis": {"recognized": [], "unrecognized": ["X"]}},
        ),
    ]
    return cases, responses


def test_sop1_rates_hand_built(tmp_path):
    cases, responses = _sop1_set(tmp_path)
    result = evaluate_sop1(cases, responses)
    overall = result["overall"]
    assert overall["parse_success_rate"]["rate"] == 1.0
    assert overall["parse_success_rate"]["n"] == 4
    # no_intervention denominator: clean + false_flag (defect and unrecognized excluded)
    assert overall["no_intervention_rate"]["n"] == 2
    assert overall["no_intervention_rate"]["rate"] == 0.5
    # correct_flag: clean correct, defect correct (PARTIALLY), false_flag wrong, unrecognized correct
    assert overall["correct_flag_rate"]["rate"] == 0.75
    for block in overall.values():
        assert block["ci_low"] <= block["rate"] <= block["ci_high"]


def test_sop1_breakdowns_sum_to_overall(tmp_path):
    cases, responses = _sop1_set(tmp_path)
    result = evaluate_sop1(cases, responses)
    for dimension in ("split", "resume_format", "resume_quality", "resume_layout"):
        for metric in ("parse_success_rate", "no_intervention_rate", "correct_flag_rate"):
            total_n = sum(block[metric]["n"] for block in result[dimension].values())
            assert total_n == result["overall"][metric]["n"], (dimension, metric)
    # Every known layout is listed even when absent from this subset.
    from training.synthetic.catalog import DEV_LAYOUTS, TEST_LAYOUTS, TRAIN_LAYOUTS

    assert set(result["resume_layout"]) >= set(TRAIN_LAYOUTS) | set(DEV_LAYOUTS) | set(TEST_LAYOUTS)


def test_sop2_per_label_and_items(tmp_path):
    malformed = _case("app_0001", defects=("malformed_email",))
    overlap = _case("app_0002", defects=("overlapping_jobs",))
    unrecognized = _case(
        "app_0003",
        skills=(
            {"canonical": "X", "written_as": "x", "in_dictionary_now": False},
            {"canonical": "Y", "written_as": "y", "in_dictionary_now": True},
        ),
    )
    clean = _case(
        "app_0004",
        skills=({"canonical": "Y", "written_as": "y", "in_dictionary_now": True},),
    )
    gap = _case("app_0005", traps=("missing_required_cert",))
    cases = [malformed, overlap, unrecognized, clean, gap]
    responses = [
        _response(malformed, processing="PARTIALLY_PROCESSED", validation={"invalid_format": ["email"]}),
        _response(
            overlap,
            processing="PARTIALLY_PROCESSED",
            decision="FIT_FOR_OTHER_JOB",
            validation={
                "credential_verification": {
                    "warning_count": 1,
                    "flags": [{"severity": "WARNING", "message": "overlap"}],
                }
            },
        ),
        _response(
            unrecognized,
            processing="PARTIALLY_PROCESSED",
            decision="NOT_FITTED_TO_JOB",
            validation={"skill_analysis": {"recognized": ["Y"], "unrecognized": ["X"]}},
        ),
        _response(clean, validation={"skill_analysis": {"recognized": ["Y"], "unrecognized": []}}),
        _response(
            gap,
            validation={"credential_analysis": [{"certification": "Housekeeping NC II", "status": "missing"}]},
        ),
    ]
    result = evaluate_sop2(cases, responses)

    labels = result["applicant_level"]
    assert labels["INVALID_FORMAT"]["tp"] == 1
    assert labels["INVALID_FORMAT"]["precision"] == 1.0
    assert labels["MANUAL_VERIFICATION"]["tp"] == 1
    assert labels["MANUAL_VERIFICATION"]["recall"] == 1.0
    assert labels["UNRECOGNIZED"]["tp"] == 1
    assert labels["MISSING"]["precision"] is None
    assert labels["MISSING"]["recall"] is None
    assert labels["INVALID_CREDENTIAL"]["precision"] is None

    items = result["skill_items"]
    assert items["unrecognized"]["tp"] == 1
    assert items["unrecognized"]["recall"] == 1.0
    assert items["recognized"]["tp"] == 2

    rank = result["requirement_gap"]
    assert rank["applicants"] == 1
    assert rank["perfect_despite_gap"] == 1
    assert rank["gap_in_validation"] == 1
    assert rank["gap_in_score_breakdown"] == 0

    assert result["unrecognized_only_rejected"] == 1
    assert result["manual_escalation"] == {"credential_warning": 1}


def test_skills_by_written_as_table(tmp_path):
    case = _case(
        "app_0001",
        skills=(
            {"canonical": "Y", "written_as": "front desk", "in_dictionary_now": True},
            {"canonical": "Z", "written_as": "underwater basket", "in_dictionary_now": True},
            {"canonical": "X", "written_as": "mystery task", "in_dictionary_now": False},
            {"canonical": "W", "written_as": "gone task", "in_dictionary_now": False},
        ),
    )
    response = _response(
        case,
        validation={
            "skill_analysis": {
                "recognized": ["Front Desk"],
                "unrecognized": ["mystery task"],
            }
        },
    )
    result = evaluate_sop2([case], [response])
    by_written = result["skill_items_by_written_as"]
    assert by_written["table"]["true"] == {
        "extracted_recognized": 1,
        "extracted_unrecognized": 0,
        "not_extracted": 1,
        "total": 2,
    }
    assert by_written["table"]["false"]["extracted_unrecognized"] == 1
    assert by_written["table"]["false"]["not_extracted"] == 1
    assert by_written["extraction_recall"] == {"true": 0.5, "false": 0.5}
    assert by_written["classification_accuracy_extracted"] == 1.0
    # Old canonical-name view kept, separate.
    assert result["skill_items"]["recognized"]["tp"] == 0


def test_expected_labels_personal_details_from_text(tmp_path):
    case = _case("app_0009")
    case = _case("app_0009")
    object.__setattr__(case, "text", "Objective only, no contact block here.")
    assert "MISSING" in expected_labels(case)


def test_every_ground_truth_tag_has_a_mapping_row():
    rows = [
        json.loads(line)
        for line in (DATA_DIR / "ground_truth.jsonl").read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]
    tags = set()
    for row in rows:
        tags.update(row.get("defects") or [])
        tags.update(row.get("trap_tags") or [])
    assert tags <= set(TAG_LABELS)
    method_text = METHOD_DOC.read_text(encoding="utf-8")
    for tag in tags:
        assert tag in method_text
    assert "include_personal_details=false" in TAG_LABELS
    assert "include_personal_details=false" in method_text


def test_expected_counts_on_real_cases():
    cases, problems = load_eval_cases(DATA_DIR)
    assert not problems
    counts = expected_counts(cases)
    assert counts["cases_per_split"] == {"train": 210, "dev": 30, "test": 60}
    assert counts["per_qualification_level"] == {"0": 94, "1": 56, "2": 0, "3": 150}
    assert counts["requirement_gap_applicants"] == 150
    assert counts["missing_applicants"] == 0
    assert counts["post_invalid_credential_applicants"] == 124
    assert counts["documents_per_group"] == {
        "benign": 120,
        "discrepancy": 172,
        "matched": 287,
        "unclaimed": 33,
        "unable": 57,
    }
    assert counts["outcomes_per_split"]["test"]["with_documents"] == {
        "PERFECT_FOR_THE_JOB": 10,
        "FIT_FOR_OTHER_JOB": 6,
        "NOT_FITTED_TO_JOB": 7,
        "INVALID_CREDENTIAL": 37,
    }
    from training.synthetic.evaluation.sop35 import fair_removal_counts

    removals = fair_removal_counts(cases)
    assert removals["pre"]["train"]["malformed_only"] == 24
    assert removals["pre"]["dev"]["malformed_only"] == 1
    assert removals["pre"]["test"]["malformed_only"] == 5
    assert removals["post"]["train"] == {
        "malformed_only": 17,
        "weak_documents_only": 29,
        "scorer_ambiguous_only": 1,
    }
    assert removals["post"]["test"] == {
        "malformed_only": 4,
        "weak_documents_only": 7,
        "scorer_ambiguous_only": 2,
    }


def _variants_fixture(tmp_path):
    variants_dir = tmp_path / "missing_variants"
    (variants_dir / "files").mkdir(parents=True)
    (variants_dir / "files" / "app_0001-m1.pdf").write_bytes(b"%PDF-variant")
    rows = [
        {
            "variant_id": "app_0001-m1",
            "source_applicant_id": "app_0001",
            "split": "train",
            "kind": "missing_email",
            "expected_label": "MISSING",
            "expected_missing": ["email"],
            "layout": "single_column",
            "file_format": "native_pdf",
            "file_extension": "pdf",
            "quality_level": "clean",
        },
        {
            "variant_id": "app_0002-m3",
            "source_applicant_id": "app_0002",
            "split": "dev",
            "kind": "missing_email_phone",
            "expected_label": "MISSING",
            "expected_missing": ["email", "phone"],
            "layout": "single_column",
            "file_format": "native_pdf",
            "file_extension": "pdf",
            "quality_level": "clean",
        },
    ]
    (variants_dir / "missing_variants.jsonl").write_text(
        "".join(json.dumps(row) + "\n" for row in rows), encoding="utf-8"
    )
    return variants_dir


def _variant_response(variant_id, applicant_id, missing):
    return {
        "variant_id": variant_id,
        "applicant_id": applicant_id,
        "score": {
            "call": "score",
            "status_code": 200,
            "ok": True,
            "error_kind": None,
            "latency_s": 0.1,
            "body": {
                "success": True,
                "processing_status": "PARTIALLY_PROCESSED",
                "validation": {"missing_information": missing},
            },
            "raw_text": None,
        },
    }


def test_load_missing_variants_reports_missing_files(tmp_path):
    variants_dir = _variants_fixture(tmp_path)
    variants, problems = load_missing_variants(variants_dir)
    assert [variant.variant_id for variant in variants] == ["app_0001-m1"]
    assert any("app_0002-m3" in problem for problem in problems)


def test_evaluate_missing_variants_recall_and_false_alarms(tmp_path):
    variants_dir = _variants_fixture(tmp_path)
    (variants_dir / "files" / "app_0002-m3.pdf").write_bytes(b"%PDF-variant2")
    variants, problems = load_missing_variants(variants_dir)
    assert not problems
    responses = [
        _variant_response("app_0001-m1", "app_0001", ["email"]),
        _variant_response("app_0002-m3", "app_0002", ["email"]),
    ]
    base_case = _case("app_0009")
    base_responses = [
        _response(base_case, validation={"missing_information": ["phone"]})
    ]
    result = evaluate_missing_variants(
        variants, responses, base_cases=[base_case], base_responses=base_responses
    )
    assert result["variants"] == 2
    assert result["detected"] == 1
    assert result["missing_recall"] == 0.5
    assert result["wrong_extra_variants"] == 0
    assert result["false_alarms"] == 1
    assert result["per_kind"]["missing_email"]["detected"] == 1


def test_core_fields_correct_exact_and_fuzzy(tmp_path):
    exact_case = _case("app_0001")
    fuzzy_case = _case("app_0002")
    wrong_case = _case("app_0003")
    absent_case = _case("app_0004")
    object.__setattr__(absent_case, "text", "Objective only, no contact block here.")
    cases = [exact_case, fuzzy_case, wrong_case, absent_case]

    def profile(name, email, phone):
        return {
            "personal_information": {"name": name, "email": email, "phone": phone},
            "education": [{"degree": "BSHM"}],
        }

    responses = [
        _response(exact_case, profile=profile("Maria Dela Cruz", "maria@example.com", "0917-555-1234")),
        _response(fuzzy_case, profile=profile("Maria Dela Cruz", "maria@examp1e.com", "0917-555-1234")),
        _response(wrong_case, profile=profile("Maria Dela Cruz", "other@example.com", "0917-555-1234")),
        _response(absent_case, profile=profile("Maria Dela Cruz", "maria@example.com", "0917-555-1234")),
    ]
    result = evaluate_sop1(cases, responses)
    overall = result["overall"]
    # exact: app_0001 and app_0004 (absent expected + service fields absent? no:
    # absent_case profile HAS fields but answer key text lacks them, so exact
    # personal check is by text determination -> expected missing, service has
    # values -> not correct). So exact correct = 1/4.
    assert overall["core_fields_correct_rate"]["rate"] == 0.25
    # fuzzy: app_0001 + app_0002 (email fuzzy) = 2/4
    assert overall["core_fields_correct_fuzzy_rate"]["rate"] == 0.5
    assert overall["core_fields_correct_rate"]["n"] == 4
    # Breakdowns carry the new rates too.
    assert "core_fields_correct_rate" in result["resume_format"]["native_pdf"]


def test_why_partially_processed_breakdown(tmp_path):
    clean = _case("app_0001")
    ocr_only = _case("app_0002")
    multi = _case("app_0003")
    cases = [clean, ocr_only, multi]
    responses = [
        _response(clean),
        _response(
            ocr_only,
            processing="PARTIALLY_PROCESSED",
            validation={},
        ),
        _response(
            multi,
            processing="PARTIALLY_PROCESSED",
            validation={
                "missing_information": ["phone"],
                "skill_analysis": {"recognized": [], "unrecognized": ["X"]},
            },
        ),
    ]
    # Inject an extraction warning on ocr_only's body.
    responses[1]["score"]["body"]["text_extraction"] = {"warnings": ["OCR low confidence"]}
    result = evaluate_sop1(cases, responses)
    why = result["why_partially_processed"]
    assert why["none"] == 1
    assert why["extraction_or_ocr_only"] == 1
    assert why["multiple"] == 1
