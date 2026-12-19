"""Tests for SOP 3, SOP 5, and document-verdict evaluators."""
from __future__ import annotations

from pathlib import Path

import pytest

from training.synthetic.evaluation.cases import EvalCase, EvalDocument
from training.synthetic.evaluation.sop35 import (
    evaluate_documents,
    evaluate_sop3,
    evaluate_sop5,
    fair_removal_counts,
    scorer_ambiguous,
    unable_reason_category,
)


def _doc(doc_id, tag="matched", group="matched", strength="firm", expected="VERIFIED", facts=None, resume_facts=None):
    return EvalDocument(
        doc_id=doc_id,
        kind="coe",
        scorer_type="COE",
        path=Path(f"{doc_id}.pdf"),
        expected_verdict=expected,
        strength=strength,
        mutation_tag=tag,
        group=group,
        claim_ref={"kind": "experience", "index": 0},
        file_format="native_pdf",
        quality_applied="clean",
        facts=facts or {},
        resume_facts=resume_facts or {},
    )


def _case(applicant_id, pre, post, split="train", defects=(), documents=(), level=3):
    return EvalCase(
        applicant_id=applicant_id,
        split=split,
        resume_path=Path(f"{applicant_id}.pdf"),
        resume_format="native_pdf",
        resume_layout="single_column",
        resume_quality="clean",
        job_id="front_desk",
        requirements={"title": "Front Desk", "required_certifications": ["Housekeeping NC II"]},
        open_jobs=[],
        gt_outcome_resume_only=pre,
        gt_outcome_with_documents=post,
        gt_qualification_level=level,
        gt_defects=tuple(defects),
        gt_trap_tags=(),
        gt_gaps={},
        text="Maria Dela Cruz maria@example.com 0917-555-1234",
        spans=(),
        skills=(),
        facts={"name": "Maria Dela Cruz", "email": "maria@example.com", "phone": "0917-555-1234"},
        documents=tuple(documents),
        missing_claims=(),
        applicant_name="Maria Dela Cruz",
    )


def _response(case, score_decision, reclassify_decision, score_value=50.0, post_value=50.0, verifications=None):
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
                "processing_status": "PROCESSED",
                "screening_status": score_decision,
                "match_score": score_value,
                "resume_match_score": score_value,
                "profile": {},
                "validation": {},
            },
            "raw_text": None,
        },
        "verifications": verifications or [],
        "reclassify": {
            "call": "reclassify",
            "status_code": 200,
            "ok": True,
            "error_kind": None,
            "latency_s": 0.1,
            "body": {
                "success": True,
                "screening_status": reclassify_decision,
                "match_score": post_value,
                "resume_match_score": score_value,
            },
            "raw_text": None,
        }
        if reclassify_decision is not None
        else None,
        "ts": "2026-12-16T00:00:00+00:00",
    }


def _sop3_set():
    weak_doc = _doc(
        "app_0005-coe-1",
        tag="name_different_person",
        group="discrepancy",
        strength="name_gate_conflict",
        expected="DISCREPANCY_FOUND",
        facts={"NAME": "Other Person"},
        resume_facts={"NAME": "Maria Dela Cruz"},
    )
    ambiguous_doc = _doc(
        "app_0006-credential-1",
        tag="credential_issuer_different",
        group="discrepancy",
        strength="firm",
        expected="DISCREPANCY_FOUND",
        facts={
            "CERTIFICATION": "TESDA Housekeeping NC II",
            "ISSUER": "Laguna Facilities Skills Center",
        },
        resume_facts={
            "CERTIFICATION": "TESDA Housekeeping NC II",
            "ISSUER": "TESDA",
        },
    )
    firm_doc = _doc(
        "app_0007-coe-1",
        tag="coe_employer_different",
        group="discrepancy",
        strength="firm",
        expected="DISCREPANCY_FOUND",
    )
    cases = [
        _case("app_0001", "PERFECT_FOR_THE_JOB", "PERFECT_FOR_THE_JOB"),
        _case("app_0002", "FIT_FOR_OTHER_JOB", "FIT_FOR_OTHER_JOB"),
        _case(
            "app_0003",
            "INVALID_CREDENTIAL",
            "INVALID_CREDENTIAL",
            defects=("overlapping_jobs",),
            documents=(firm_doc,),
        ),
        _case(
            "app_0004",
            "INVALID_CREDENTIAL",
            "INVALID_CREDENTIAL",
            defects=("malformed_email",),
        ),
        _case(
            "app_0005",
            "NOT_FITTED_TO_JOB",
            "INVALID_CREDENTIAL",
            split="dev",
            documents=(weak_doc,),
        ),
        _case(
            "app_0006",
            "NOT_FITTED_TO_JOB",
            "INVALID_CREDENTIAL",
            split="test",
            documents=(ambiguous_doc,),
        ),
        _case(
            "app_0007",
            "NOT_FITTED_TO_JOB",
            "INVALID_CREDENTIAL",
            split="test",
            documents=(firm_doc,),
        ),
    ]
    responses = [
        _response(cases[0], "PERFECT_FOR_THE_JOB", "PERFECT_FOR_THE_JOB"),
        _response(cases[1], "FIT_FOR_OTHER_JOB", "NOT_FITTED_TO_JOB"),
        _response(cases[2], "INVALID_CREDENTIAL", "INVALID_CREDENTIAL"),
        _response(cases[3], "NOT_FITTED_TO_JOB", "NOT_FITTED_TO_JOB"),
        _response(cases[4], "NOT_FITTED_TO_JOB", "NOT_FITTED_TO_JOB"),
        _response(cases[5], "NOT_FITTED_TO_JOB", "PERFECT_FOR_THE_JOB"),
        _response(cases[6], "NOT_FITTED_TO_JOB", "INVALID_CREDENTIAL"),
    ]
    return cases, responses


def test_sop3_two_views_baselines_and_low_support():
    cases, responses = _sop3_set()
    result = evaluate_sop3(cases, responses)

    constructed_pre = result["as_constructed"]["pre_documents"]
    assert constructed_pre["accuracy"] == pytest.approx(6 / 7)
    assert constructed_pre["no_result"] == 0
    constructed_post = result["as_constructed"]["post_documents"]
    assert constructed_post["accuracy"] == pytest.approx(3 / 7)

    fair_pre = result["fair"]["pre_documents"]
    assert fair_pre["accuracy"] == 1.0
    assert fair_pre["n"] == 6
    fair_post = result["fair"]["post_documents"]
    assert fair_post["accuracy"] == pytest.approx(3 / 4)
    assert fair_post["n"] == 4

    removed = result["fair"]["removed"]
    assert removed["train"]["malformed_only"] == 1
    assert removed["dev"]["weak_documents_only"] == 0  # weak-doc removal is post-stage
    removed_post = result["fair"]["removed_post"]
    assert removed_post["train"]["malformed_only"] == 1
    assert removed_post["dev"]["weak_documents_only"] == 1
    assert removed_post["test"]["scorer_ambiguous_only"] == 1

    baselines = constructed_pre["baselines"]
    assert baselines["always_most_common"]["class"] == "NOT_FITTED"
    assert baselines["always_most_common"]["accuracy"] == pytest.approx(3 / 7)
    assert baselines["always_INVALID_CREDENTIAL"]["accuracy"] == pytest.approx(2 / 7)
    assert baselines["always_INVALID_CREDENTIAL"]["macro_f1"] == pytest.approx(4 / 9)
    assert set(constructed_pre["baselines"]) == {
        "always_most_common",
        "always_INVALID_CREDENTIAL",
    }
    # Most common post class is INVALID_CREDENTIAL: only one baseline row.
    assert set(constructed_post["baselines"]) == {"always_most_common"}
    assert constructed_post["per_label"]["PERFECT"]["predicted"] == 2
    assert constructed_post["per_label"]["PERFECT"]["support"] == 1
    assert constructed_pre["per_label"]["NOT_FITTED"]["predicted"] == 4

    fit_entry = constructed_pre["per_label"]["FIT_FOR_OTHER_JOB"]
    assert fit_entry["support"] == 1
    assert fit_entry["low_support"] is True
    assert fit_entry["warning"] == "low support: interpret with caution"
    assert constructed_pre["supports"]["PERFECT"] == 1


def test_fair_removal_counts_function():
    cases, _responses = _sop3_set()
    counts = fair_removal_counts(cases)
    assert counts["pre"]["train"]["malformed_only"] == 1
    assert counts["post"]["test"]["scorer_ambiguous_only"] == 1
    assert counts["post"]["dev"]["weak_documents_only"] == 1


def test_sop5_spearman_auc_and_calibration():
    levels = [3, 3, 1, 0, 0]
    scores = [90.0, 80.0, 50.0, 15.0, 10.0]
    cases = []
    responses = []
    for index, (level, score) in enumerate(zip(levels, scores), start=1):
        case = _case(f"app_{index:04d}", "PERFECT_FOR_THE_JOB", "PERFECT_FOR_THE_JOB", level=level)
        cases.append(case)
        responses.append(_response(case, "PERFECT_FOR_THE_JOB", "PERFECT_FOR_THE_JOB", score_value=score, post_value=score))
    result = evaluate_sop5(cases, responses)
    assert result["levels_in_use"] == [0, 1, 3]
    assert result["level_counts"] == {"0": 2, "1": 1, "2": 0, "3": 2}
    assert result["post_documents"]["spearman"]["value"] == pytest.approx(
        9 / (90**0.5)
    )
    assert result["post_documents"]["auc_perfect_vs_rest"] == 1.0
    bands = {band["band"]: band for band in result["post_documents"]["calibration"]}
    assert bands["75-100"]["n"] == 2
    assert bands["75-100"]["perfect_share"] == 1.0
    assert bands["0-25"]["perfect_share"] == 0.0
    assert result["per_level"]["3"]["mean_post_score"] == 85.0


def _verify_entry(doc_id, status, summary):
    return {
        "doc_id": doc_id,
        "call": "verify",
        "status_code": 200,
        "ok": True,
        "error_kind": None,
        "latency_s": 0.1,
        "body": {
            "verification_status": status,
            "summary": summary,
            "checks": {},
            "extracted_document_profile": {},
        },
        "raw_text": None,
    }


def test_document_groups_unable_reasons_and_headline():
    firm_ok = _doc("app_0001-coe-1")
    firm_bad_caught = _doc(
        "app_0002-coe-1",
        tag="coe_employer_different",
        group="discrepancy",
        expected="DISCREPANCY_FOUND",
    )
    weak = _doc(
        "app_0003-coe-1",
        tag="coe_dates_shortened",
        group="discrepancy",
        strength="scorer_unchecked_field",
        expected="DISCREPANCY_FOUND",
    )
    gate = _doc(
        "app_0004-coe-1",
        tag="name_different_person",
        group="discrepancy",
        strength="name_gate_conflict",
        expected="DISCREPANCY_FOUND",
    )
    blur = _doc(
        "app_0005-coe-1",
        tag="heavy_blur",
        group="unable",
        strength="ocr_dependent",
        expected="UNABLE_TO_VERIFY",
    )
    ambiguous = _doc(
        "app_0006-credential-1",
        tag="credential_issuer_different",
        group="discrepancy",
        strength="firm",
        expected="DISCREPANCY_FOUND",
        facts={"CERTIFICATION": "TESDA Housekeeping NC II", "ISSUER": "Laguna Skills"},
        resume_facts={"CERTIFICATION": "TESDA Housekeeping NC II", "ISSUER": "TESDA"},
    )
    unclaimed = _doc(
        "app_0007-coe-9",
        tag="unclaimed_extra",
        group="unclaimed",
        strength="undefined",
        expected=None,
    )
    cases = [
        _case("app_0001", "PERFECT_FOR_THE_JOB", "PERFECT_FOR_THE_JOB", documents=(firm_ok,)),
        _case("app_0002", "PERFECT_FOR_THE_JOB", "PERFECT_FOR_THE_JOB", documents=(firm_bad_caught,)),
        _case("app_0003", "PERFECT_FOR_THE_JOB", "PERFECT_FOR_THE_JOB", documents=(weak,)),
        _case("app_0004", "PERFECT_FOR_THE_JOB", "PERFECT_FOR_THE_JOB", documents=(gate,)),
        _case("app_0005", "PERFECT_FOR_THE_JOB", "PERFECT_FOR_THE_JOB", documents=(blur,)),
        _case("app_0006", "PERFECT_FOR_THE_JOB", "PERFECT_FOR_THE_JOB", documents=(ambiguous,)),
        _case("app_0007", "PERFECT_FOR_THE_JOB", "PERFECT_FOR_THE_JOB", documents=(unclaimed,)),
    ]
    responses = [
        _response(cases[0], "PERFECT_FOR_THE_JOB", "PERFECT_FOR_THE_JOB", verifications=[_verify_entry("app_0001-coe-1", "VERIFIED", "ok")]),
        _response(cases[1], "PERFECT_FOR_THE_JOB", "PERFECT_FOR_THE_JOB", verifications=[_verify_entry("app_0002-coe-1", "DISCREPANCY_FOUND", "employer differs")]),
        _response(cases[2], "PERFECT_FOR_THE_JOB", "PERFECT_FOR_THE_JOB", verifications=[_verify_entry("app_0003-coe-1", "VERIFIED", "ok")]),
        _response(
            cases[3],
            "PERFECT_FOR_THE_JOB",
            "PERFECT_FOR_THE_JOB",
            verifications=[
                _verify_entry(
                    "app_0004-coe-1",
                    "UNABLE_TO_VERIFY",
                    "The applicant's name appears nowhere in the document — the recipient area may be torn off or unreadable, or this may be someone else's paper — so its claims cannot be attributed to this applicant. Manual HR review is required.",
                )
            ],
        ),
        _response(
            cases[4],
            "PERFECT_FOR_THE_JOB",
            "PERFECT_FOR_THE_JOB",
            verifications=[
                _verify_entry(
                    "app_0005-coe-1",
                    "UNABLE_TO_VERIFY",
                    "No readable text could be extracted from the document, so no comparison against the resume claims was possible.",
                )
            ],
        ),
        _response(cases[5], "PERFECT_FOR_THE_JOB", "PERFECT_FOR_THE_JOB", verifications=[_verify_entry("app_0006-credential-1", "VERIFIED", "issuer matched")]),
        _response(cases[6], "PERFECT_FOR_THE_JOB", "PERFECT_FOR_THE_JOB", verifications=[_verify_entry("app_0007-coe-9", "VERIFIED", "ok")]),
    ]
    result = evaluate_documents(cases, responses)
    assert result["profile_source"] == "service"
    assert result["headline_accuracy"] == 1.0
    assert result["groups"]["firm"]["n"] == 2
    assert result["groups"]["scorer_unchecked_field"]["accuracy"] == 0.0
    assert result["groups"]["scorer_ambiguous"]["n"] == 1
    assert result["unscored_unclaimed"] == 1
    assert result["unable_reasons"]["name_gate"] == 1
    assert result["unable_reasons"]["extraction_or_ocr"] == 1
    assert result["name_gate_false_rejections"] == 0


def test_unable_reason_category_strings():
    assert (
        unable_reason_category({"summary": "The document could not be read: OCR failed"})
        == "extraction_or_ocr"
    )
    assert (
        unable_reason_category(
            {"summary": "The applicant's name appears nowhere in the document"}
        )
        == "name_gate"
    )
    assert (
        unable_reason_category(
            {
                "summary": "The certificate of employment could not be verified: Employer, Job title, Start date and End date could not be compared against the resume claims."
            }
        )
        == "fields_not_comparable"
    )


def test_scorer_ambiguous_detection():
    doc = _doc(
        "x",
        tag="credential_issuer_different",
        group="discrepancy",
        facts={"CERTIFICATION": "TESDA Cookery NC II", "ISSUER": "Laguna Skills"},
        resume_facts={"CERTIFICATION": "TESDA Cookery NC II", "ISSUER": "TESDA"},
    )
    assert scorer_ambiguous(doc) is True
    other = _doc(
        "y",
        tag="credential_issuer_different",
        group="discrepancy",
        facts={"CERTIFICATION": "Housekeeping Training", "ISSUER": "Laguna Skills"},
        resume_facts={"CERTIFICATION": "Housekeeping Training", "ISSUER": "TESDA"},
    )
    assert scorer_ambiguous(other) is False
