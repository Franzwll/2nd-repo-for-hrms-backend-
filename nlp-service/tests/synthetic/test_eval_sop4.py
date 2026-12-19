"""Tests for SOP 4 entity evaluators (values and custom model)."""
from __future__ import annotations

import inspect
from pathlib import Path

import spacy
from spacy.lang.en import English
from spacy.tokens import Span

from training.synthetic.evaluation.cases import EvalCase
from training.synthetic.evaluation.sop4 import evaluate_sop4_model, evaluate_sop4_values


def _case(applicant_id="app_0001", fmt="native_pdf", quality="clean", traps=(), text="Maria Dela Cruz", spans=()):
    return EvalCase(
        applicant_id=applicant_id,
        split="dev",
        resume_path=Path(f"{applicant_id}.pdf"),
        resume_format=fmt,
        resume_layout="single_column",
        resume_quality=quality,
        job_id="front_desk",
        requirements={},
        open_jobs=[],
        gt_outcome_resume_only="PERFECT_FOR_THE_JOB",
        gt_outcome_with_documents="PERFECT_FOR_THE_JOB",
        gt_qualification_level=3,
        gt_defects=(),
        gt_trap_tags=tuple(traps),
        gt_gaps={},
        text=text,
        spans=tuple(spans),
        skills=(),
        facts={
            "name": "Maria Dela Cruz",
            "education": [
                {"degree": "BS in Hospitality Management", "school": "Bayview Institute"}
            ],
            "job_titles": ["Front Desk Receptionist"],
            "certifications": [{"name": "Housekeeping NC II"}],
            "skills": ["front desk operations"],
        },
        documents=(),
        missing_claims=(),
        applicant_name="Maria Dela Cruz",
    )


def _response(case, entities):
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
                "screening_status": "PERFECT_FOR_THE_JOB",
                "profile": {"estimated_years_experience": 2.0},
                "validation": {},
                "entities": entities,
            },
            "raw_text": None,
        },
        "verifications": [],
        "reclassify": None,
        "ts": "2026-12-16T00:00:00+00:00",
    }


def test_value_level_exact_fuzzy_and_extra_labels():
    case = _case()
    entities = [
        {"label": "PERSON", "value": "Maria Dela Cruz"},
        {"label": "EDUCATION", "value": "BS in Hospitality Management, Bayview Institute"},
        {"label": "JOB_TITLE", "value": "Front Desk Receptionist"},
        {"label": "JOB_TITLE", "value": "Manager"},
        {"label": "SKILL", "value": "front desk operation"},
        {"label": "CERTIFICATION", "value": "Housekeeping NC II"},
        {"label": "DATE", "value": "2024"},
    ]
    result = evaluate_sop4_values([case], [_response(case, entities)])
    per_label = result["per_label"]
    assert per_label["PERSON"]["exact"]["tp"] == 1
    assert per_label["EDUCATION"]["exact"]["tp"] == 1
    assert per_label["JOB_TITLE"]["exact"]["precision"] == 0.5
    assert per_label["JOB_TITLE"]["exact"]["recall"] == 1.0
    assert per_label["SKILL"]["exact"]["tp"] == 0
    assert per_label["SKILL"]["fuzzy"]["tp"] == 1
    assert per_label["SKILL"]["fuzzy"]["f1"] == 1.0
    assert per_label["CERTIFICATION"]["exact"]["tp"] == 1
    assert result["extra_labels"] == {"DATE": 1}
    assert "DATE" not in per_label


def test_value_level_format_breakdown_sums_to_overall():
    first = _case("app_0001")
    second = _case("app_0002", fmt="scanned_pdf", quality="medium")
    responses = [
        _response(first, [{"label": "PERSON", "value": "Maria Dela Cruz"}]),
        _response(second, [{"label": "PERSON", "value": "Maria Dela Cruz"}]),
    ]
    result = evaluate_sop4_values([first, second], responses)
    overall_tp = result["per_label"]["PERSON"]["exact"]["tp"]
    by_format_tp = sum(
        block["per_label"]["PERSON"]["exact"]["tp"]
        for block in result["by_resume_format"].values()
    )
    assert overall_tp == by_format_tp == 2


def test_value_level_lenient_person_and_education(tmp_path):
    case = _case()
    entities = [
        {"label": "PERSON", "value": "Full Name: Dela Cruz, Maria"},
        {"label": "EDUCATION", "value": "Bayview Institute"},
    ]
    result = evaluate_sop4_values([case], [_response(case, entities)])
    assert result["per_label"]["PERSON"]["exact"]["tp"] == 0
    assert result["per_label"]["PERSON"]["lenient"]["tp"] == 1
    assert result["per_label"]["EDUCATION"]["lenient"]["tp"] == 1
    assert result["per_label"]["EDUCATION"]["exact"]["tp"] == 0


def test_education_parts_degree_school_both_either():
    case = _case()
    entities = [
        {"label": "PERSON", "value": "Maria Dela Cruz"},
        {"label": "EDUCATION", "value": "BS in Hospitality Management"},
    ]
    result = evaluate_sop4_values([case], [_response(case, entities)])
    parts = result["education_parts"]
    assert parts["degree"]["strict"]["matched"] == 1
    assert parts["degree"]["fuzzy"]["matched"] == 1
    assert parts["school"]["strict"]["matched"] == 0
    assert parts["both"]["fuzzy"]["matched"] == 0
    assert parts["either"]["fuzzy"]["matched"] == 1
    assert parts["either"]["strict"]["matched"] == 1


def test_person_breakdown_categories_and_label_rate():
    clean = _case("app_0001")
    labelled = _case("app_0002")
    garbled = _case("app_0003")
    wrong = _case("app_0004")
    empty = _case("app_0005")

    def person_response(case, name):
        resp = _response(case, [{"label": "PERSON", "value": name}] if name else [])
        resp["score"]["body"]["profile"] = {"personal_information": {"name": name}}
        return resp

    responses = [
        person_response(clean, "Maria Dela Cruz"),
        person_response(labelled, "Full Name: Dela Cruz, Maria"),
        person_response(garbled, "Maria Dela Cruzx"),
        person_response(wrong, "Civil Status: Married"),
        person_response(empty, None),
    ]
    cases = [clean, labelled, garbled, wrong, empty]
    result = evaluate_sop4_values(cases, responses)
    breakdown = result["person_breakdown"]
    assert breakdown["overall"] == {
        "exact_clean": 1,
        "label_prefixed": 1,
        "partial_or_garbled": 1,
        "wrong_span": 1,
        "empty": 1,
    }
    assert breakdown["label_rate"]["with_label"] == 2
    assert breakdown["label_rate"]["rate"] == 0.5
    cats = {row["applicant_id"]: row["category"] for row in breakdown["per_applicant"]}
    assert cats["app_0002"] == "label_prefixed"
    assert cats["app_0004"] == "wrong_span"


def test_trap_metrics_spurious_entities():
    cert_trap = _case("app_0001", traps=("certificate_like_duty",))
    award_trap = _case("app_0002", traps=("award_with_date",))
    responses = [
        _response(
            cert_trap,
            [
                {"label": "CERTIFICATION", "value": "Housekeeping NC II"},
                {"label": "CERTIFICATION", "value": "Food Allergy Handling Certificate"},
            ],
        ),
        _response(
            award_trap,
            [
                {"label": "JOB_TITLE", "value": "Front Desk Receptionist"},
                {"label": "JOB_TITLE", "value": "Best Employee Award"},
            ],
        ),
    ]
    result = evaluate_sop4_values([cert_trap, award_trap], responses)
    traps = result["traps"]
    assert traps["certificate_like_duty"]["spurious_certification_entities"] == 1
    assert traps["certificate_like_duty"]["applicants_with_spurious"] == 1
    assert traps["award_with_date"]["spurious_job_title_entities"] == 1


_RULER_PATTERNS = (("PERSON", "Maria"), ("PERSON", "Maria Dela"), ("SKILL", "housekeeping"))


@English.factory("entityruler")
def _make_ruler(nlp, name="entityruler"):
    """Minimal rule-based ruler stand-in (this spaCy build lacks the factory)."""

    class _Ruler:
        name = "entityruler"
        labels = ["PERSON", "SKILL"]

        def __call__(self, doc):
            candidates = []
            for label, pattern in _RULER_PATTERNS:
                start = doc.text.find(pattern)
                while start >= 0:
                    span = doc.char_span(start, start + len(pattern), label=label)
                    if span is not None:
                        candidates.append(span)
                    start = doc.text.find(pattern, start + 1)
            candidates.sort(key=lambda span: (-(span.end_char - span.start_char), span.start_char))
            chosen = []
            occupied = set()
            for span in candidates:
                indexes = set(range(span.start, span.end))
                if indexes & occupied:
                    continue
                occupied.update(indexes)
                chosen.append(span)
            doc.ents = chosen
            return doc

    return _Ruler()


def _fixture_model(tmp_path: Path) -> Path:
    nlp = English()
    nlp.add_pipe("entityruler")
    model_path = tmp_path / "model"
    nlp.to_disk(model_path)
    return model_path


def test_model_level_exact_and_overlap_counts(tmp_path):
    model_path = _fixture_model(tmp_path)
    text1 = "Maria does housekeeping daily"
    case1 = _case(
        "app_0001",
        text=text1,
        spans=(
            {"label": "PERSON", "start": 0, "end": 5, "text": "Maria"},
            {"label": "SKILL", "start": 11, "end": 23, "text": "housekeeping"},
        ),
    )
    text2 = "Maria Dela Cruz"
    case2 = _case(
        "app_0002",
        text=text2,
        spans=({"label": "PERSON", "start": 0, "end": 15, "text": "Maria Dela Cruz"},),
    )
    result = evaluate_sop4_model([case1, case2], model_path)
    assert result["available"] is True
    assert set(result["model_labels"]) == {"PERSON", "SKILL"}
    person = result["per_label"]["PERSON"]
    # case1 exact PERSON+SKILL; case2 PERSON predicted shorter span (overlap only)
    assert person["exact"]["tp"] == 1
    assert person["token_overlap"]["tp"] == 2
    assert result["per_label"]["SKILL"]["exact"]["tp"] == 1


def test_model_person_zero_precision_with_empty_spans_is_genuine(tmp_path):
    # Demo fixture had spans=[] recorded, so every predicted PERSON span is
    # genuinely a false positive (precision 0) — not a comparison bug. With
    # the recorded span present at the same offsets, precision is 1.
    model_path = _fixture_model(tmp_path)
    text = "Maria does housekeeping daily"
    empty_spans = _case("app_0001", text=text, spans=())
    result = evaluate_sop4_model([empty_spans], model_path)
    assert result["per_label"]["PERSON"]["exact"]["fp"] == 1
    assert result["per_label"]["PERSON"]["exact"]["precision"] == 0.0

    with_span = _case(
        "app_0001",
        text=text,
        spans=({"label": "PERSON", "start": 0, "end": 5, "text": "Maria"},),
    )
    result = evaluate_sop4_model([with_span], model_path)
    assert result["per_label"]["PERSON"]["exact"]["tp"] == 1
    assert result["per_label"]["PERSON"]["exact"]["precision"] == 1.0


def test_missing_model_returns_available_false(tmp_path):
    result = evaluate_sop4_model([_case()], tmp_path / "nope")
    assert result["available"] is False
    assert result["reason"]


def test_model_eval_never_uses_offsets_from_the_service_response():
    parameters = list(inspect.signature(evaluate_sop4_model).parameters)
    assert parameters == ["cases", "model_path"]
