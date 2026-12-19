"""SOP 1 (parse behaviour) and SOP 2 (validation flags) evaluators."""
from __future__ import annotations

from collections import Counter
from dataclasses import dataclass
import json
from pathlib import Path
import re

from training.synthetic.catalog import DEV_LAYOUTS, TEST_LAYOUTS, TRAIN_LAYOUTS
from training.synthetic.evaluation.cases import EvalCase
from training.synthetic.evaluation.metrics import (
    binary_report,
    bootstrap_ci,
    set_prf,
)

_ALL_LAYOUTS = tuple(sorted({*TRAIN_LAYOUTS, *DEV_LAYOUTS, *TEST_LAYOUTS}))


@dataclass(frozen=True)
class MissingVariant:
    """One missing-information variant file and its expected missing fields."""

    variant_id: str
    source_applicant_id: str
    split: str
    kind: str
    expected_missing: tuple[str, ...]
    path: Path
    layout: str
    file_format: str
    quality_level: str

SOP2_LABELS: tuple[str, ...] = (
    "MISSING",
    "INVALID_FORMAT",
    "UNRECOGNIZED",
    "INVALID_CREDENTIAL",
    "MANUAL_VERIFICATION",
)

TAG_LABELS: dict[str, set[str]] = {
    "malformed_email": {"INVALID_FORMAT"},
    "malformed_phone": {"INVALID_FORMAT"},
    "overlapping_jobs": {"MANUAL_VERIFICATION"},
    "future_dated_entry": {"MANUAL_VERIFICATION"},
    "award_with_date": set(),
    "certificate_like_duty": set(),
    "alias_skill_wording": set(),
    "nondictionary_skill_wording": set(),
    "missing_required_cert": {"REQUIREMENT_GAP"},
    "no_experience_heading": set(),
    "include_personal_details=false": {"MISSING"},
}

_FLAG_TRAPS = frozenset(
    {"malformed_email", "malformed_phone", "overlapping_jobs", "future_dated_entry"}
)


def _normalize(text: str) -> str:
    return " ".join(str(text).casefold().split())


def _personal_missing(case: EvalCase) -> bool:
    """True when a core personal field value is absent from the resume text."""
    text = _normalize(case.text or "")
    values = [
        case.facts.get("name") or case.applicant_name,
        case.facts.get("email"),
        case.facts.get("phone"),
    ]
    for value in values:
        if value and _normalize(str(value)) not in text:
            return True
    return False


def expected_labels(case: EvalCase) -> set[str]:
    """SOP 2 labels the answer key implies for one applicant."""
    labels: set[str] = set()
    for tag in (*case.gt_defects, *case.gt_trap_tags):
        labels.update(set(TAG_LABELS.get(tag, set())) & set(SOP2_LABELS))
    if any(not skill.get("in_dictionary_now") for skill in case.skills):
        labels.add("UNRECOGNIZED")
    if _personal_missing(case):
        labels.add("MISSING")
    return labels


def _score_body(row: dict | None) -> dict | None:
    if not isinstance(row, dict):
        return None
    score = row.get("score") or {}
    body = score.get("body") if isinstance(score, dict) else None
    return body if isinstance(body, dict) else None


def _rows_by_applicant(responses) -> dict[str, dict]:
    rows: dict[str, dict] = {}
    for row in responses or []:
        if isinstance(row, dict) and row.get("applicant_id"):
            rows[str(row["applicant_id"])] = row
    return rows


def _predicted_labels(body: dict | None) -> set[str]:
    if not body:
        return set()
    validation = body.get("validation") or {}
    labels: set[str] = set()
    if validation.get("missing_information"):
        labels.add("MISSING")
    if validation.get("invalid_format"):
        labels.add("INVALID_FORMAT")
    skill_analysis = validation.get("skill_analysis") or {}
    job_role_analysis = validation.get("job_role_analysis") or {}
    if skill_analysis.get("unrecognized") or job_role_analysis.get("unrecognized"):
        labels.add("UNRECOGNIZED")
    if _manual_escalation(body) != "none":
        labels.add("MANUAL_VERIFICATION")
    if body.get("screening_status") == "INVALID_CREDENTIAL":
        labels.add("INVALID_CREDENTIAL")
    return labels


def _manual_escalation(body: dict | None) -> str:
    if not body:
        return "none"
    if body.get("screening_status") == "INVALID_CREDENTIAL":
        return "invalid_credential"
    validation = body.get("validation") or {}
    credential = validation.get("credential_verification") or {}
    flags = credential.get("flags") or []
    if credential.get("warning_count", 0) or any(
        isinstance(flag, dict) and flag.get("severity") == "WARNING" for flag in flags
    ):
        return "credential_warning"
    if validation.get("review_flags"):
        return "review_flag"
    return "none"


def _rate_block(values: list[bool]) -> dict:
    n = len(values)
    if n == 0:
        return {"rate": None, "ci_low": None, "ci_high": None, "n": 0}
    flags = [1.0 if value else 0.0 for value in values]
    point, low, high = bootstrap_ci(
        lambda indices: sum(flags[i] for i in indices) / len(indices), n
    )
    return {"rate": point, "ci_low": low, "ci_high": high, "n": n}


def _parse_success(row: dict | None) -> bool:
    if row is None:
        return False
    score = row.get("score") or {}
    body = _score_body(row)
    if not score.get("ok") or not body or body.get("success") is not True:
        return False
    if body.get("processing_status") == "FAILED":
        return False
    profile = body.get("profile") or {}
    personal = profile.get("personal_information") or {}
    name = personal.get("name") or profile.get("name")
    has_content = any(
        profile.get(key)
        for key in ("education", "experience", "work_history", "skills")
    )
    return bool(name and has_content)


def _core_fields_correct(case: EvalCase, body: dict | None, *, fuzzy: bool) -> bool:
    """All of name/email/phone correct; absent counts correct only if expected absent."""
    if not body:
        return False
    from training.synthetic.evaluation.metrics import fuzzy_match

    profile = body.get("profile") or {}
    personal = profile.get("personal_information") or {}
    text = _normalize(case.text or "")
    fields = (
        (case.facts.get("name") or case.applicant_name, personal.get("name") or profile.get("name")),
        (case.facts.get("email"), personal.get("email")),
        (case.facts.get("phone"), personal.get("phone")),
    )
    for expected, actual in fields:
        expected_text = str(expected or "")
        expected_absent = not expected_text or _normalize(expected_text) not in text
        if expected_absent:
            if actual:
                return False
            continue
        if not actual:
            return False
        if fuzzy:
            if not fuzzy_match(expected_text, str(actual)):
                return False
        elif _normalize(expected_text) != _normalize(str(actual)):
            return False
    return True


def _partial_reasons(body: dict | None) -> set[str]:
    if not body:
        return {"other"}
    validation = body.get("validation") or {}
    reasons: set[str] = set()
    if (body.get("text_extraction") or {}).get("warnings"):
        reasons.add("extraction_or_ocr")
    if validation.get("missing_information"):
        reasons.add("missing_information")
    if validation.get("invalid_format"):
        reasons.add("invalid_format")
    skill_analysis = validation.get("skill_analysis") or {}
    job_role_analysis = validation.get("job_role_analysis") or {}
    if skill_analysis.get("unrecognized") or job_role_analysis.get("unrecognized"):
        reasons.add("unrecognized")
    credential = validation.get("credential_verification") or {}
    flags = credential.get("flags") or []
    if credential.get("warning_count", 0) or any(
        isinstance(flag, dict) and flag.get("severity") == "WARNING" for flag in flags
    ):
        reasons.add("credential_warning")
    return reasons


def evaluate_sop1(cases, responses) -> dict:
    """SOP 1: parse success, no-intervention, and correct-flag rates."""
    rows_by_id = _rows_by_applicant(responses)
    per_case: dict[str, dict] = {}
    for case in cases:
        row = rows_by_id.get(case.applicant_id)
        body = _score_body(row)
        expected = expected_labels(case)
        expected_processing = "PARTIALLY_PROCESSED" if expected else "PROCESSED"
        eligible_no_intervention = (
            not case.gt_defects
            and not (set(case.gt_trap_tags) & _FLAG_TRAPS)
            and all(skill.get("in_dictionary_now") for skill in case.skills)
            and not _personal_missing(case)
        )
        per_case[case.applicant_id] = {
            "parse": _parse_success(row),
            "no_intervention_eligible": eligible_no_intervention,
            "no_intervention_success": (
                eligible_no_intervention
                and body is not None
                and body.get("processing_status") == "PROCESSED"
            ),
            "correct_flag": (
                body is not None
                and body.get("processing_status") == expected_processing
            ),
            "core_exact": _core_fields_correct(case, body, fuzzy=False),
            "core_fuzzy": _core_fields_correct(case, body, fuzzy=True),
        }

    def block(selected) -> dict:
        return {
            "parse_success_rate": _rate_block([per_case[c.applicant_id]["parse"] for c in selected]),
            "no_intervention_rate": _rate_block(
                [
                    per_case[c.applicant_id]["no_intervention_success"]
                    for c in selected
                    if per_case[c.applicant_id]["no_intervention_eligible"]
                ]
            ),
            "correct_flag_rate": _rate_block(
                [per_case[c.applicant_id]["correct_flag"] for c in selected]
            ),
            "core_fields_correct_rate": _rate_block(
                [per_case[c.applicant_id]["core_exact"] for c in selected]
            ),
            "core_fields_correct_fuzzy_rate": _rate_block(
                [per_case[c.applicant_id]["core_fuzzy"] for c in selected]
            ),
        }

    dimensions = {
        "split": lambda case: case.split,
        "resume_format": lambda case: case.resume_format,
        "resume_quality": lambda case: case.resume_quality,
        "resume_layout": lambda case: case.resume_layout,
    }
    universes = {
        "split": ("train", "dev", "test"),
        "resume_format": ("native_pdf", "scanned_pdf", "phone_photo", "docx"),
        "resume_quality": ("clean", "mild", "medium", "heavy"),
        "resume_layout": _ALL_LAYOUTS,
    }
    result: dict = {"overall": block(list(cases))}
    for dimension, keyfn in dimensions.items():
        groups: dict[str, list] = {name: [] for name in universes[dimension]}
        for case in cases:
            groups.setdefault(keyfn(case), []).append(case)
        result[dimension] = {name: block(groups[name]) for name in sorted(groups)}

    why: Counter = Counter()
    for case in cases:
        if expected_labels(case):
            continue
        reasons = _partial_reasons(_score_body(rows_by_id.get(case.applicant_id)))
        if not reasons:
            why["none"] += 1
        elif reasons == {"extraction_or_ocr"}:
            why["extraction_or_ocr_only"] += 1
        elif len(reasons) == 1:
            why[next(iter(reasons))] += 1
        else:
            why["multiple"] += 1
    result["why_partially_processed"] = {
        category: why.get(category, 0)
        for category in (
            "none",
            "extraction_or_ocr_only",
            "missing_information",
            "invalid_format",
            "unrecognized",
            "credential_warning",
            "multiple",
            "other",
        )
    }
    return result


def evaluate_sop2(cases, responses) -> dict:
    """SOP 2: per-label applicant metrics, skill items, requirement gaps."""
    rows_by_id = _rows_by_applicant(responses)
    pairs = [(case, rows_by_id.get(case.applicant_id)) for case in cases]

    applicant_level: dict[str, dict] = {}
    for label in SOP2_LABELS:
        y_true = [label in expected_labels(case) for case, _row in pairs]
        y_pred = [label in _predicted_labels(_score_body(row)) for _case, row in pairs]
        applicant_level[label] = binary_report(y_true, y_pred)

    true_recognized, pred_recognized = [], []
    true_unrecognized, pred_unrecognized = [], []
    for case, row in pairs:
        true_recognized.append(
            {s["canonical"] for s in case.skills if s.get("in_dictionary_now")}
        )
        true_unrecognized.append(
            {s["canonical"] for s in case.skills if not s.get("in_dictionary_now")}
        )
        validation = (_score_body(row) or {}).get("validation") or {}
        skill_analysis = validation.get("skill_analysis") or {}
        pred_recognized.append(set(skill_analysis.get("recognized") or []))
        pred_unrecognized.append(set(skill_analysis.get("unrecognized") or []))

    gap_cases = [case for case, _row in pairs if "missing_required_cert" in case.gt_trap_tags]
    perfect_despite_gap = 0
    gap_in_validation = 0
    gap_in_score_breakdown = 0
    for case in gap_cases:
        body = _score_body(rows_by_id.get(case.applicant_id)) or {}
        if body.get("screening_status") == "PERFECT_FOR_THE_JOB":
            perfect_despite_gap += 1
        required = [
            str(value).casefold()
            for value in (case.requirements.get("required_certifications") or [])
        ]
        validation_text = _normalize(json.dumps(body.get("validation") or {}))
        breakdown_text = _normalize(json.dumps(body.get("score_breakdown") or {}))
        if any(name in validation_text for name in required):
            gap_in_validation += 1
        if any(name in breakdown_text for name in required):
            gap_in_score_breakdown += 1

    unrecognized_only_rejected = 0
    escalation_counts: Counter = Counter()
    for case, row in pairs:
        body = _score_body(row)
        predicted = _predicted_labels(body)
        if predicted == {"UNRECOGNIZED"} and (body or {}).get("screening_status") in {
            "NOT_FITTED_TO_JOB",
            "INVALID_CREDENTIAL",
        }:
            unrecognized_only_rejected += 1
        if "MANUAL_VERIFICATION" in expected_labels(case):
            escalation_counts[_manual_escalation(body)] += 1

    # Written-as view: same wording string the answer key recorded, fuzzy 0.85.
    from training.synthetic.evaluation.metrics import fuzzy_match as _fuzzy

    written_table = {
        "true": {"extracted_recognized": 0, "extracted_unrecognized": 0, "not_extracted": 0, "total": 0},
        "false": {"extracted_recognized": 0, "extracted_unrecognized": 0, "not_extracted": 0, "total": 0},
    }
    extracted_correct = extracted_total = 0
    for case, row in pairs:
        validation = (_score_body(row) or {}).get("validation") or {}
        skill_analysis = validation.get("skill_analysis") or {}
        recognized = [str(x) for x in skill_analysis.get("recognized") or []]
        unrecognized = [str(x) for x in skill_analysis.get("unrecognized") or []]
        for skill in case.skills:
            written = str(skill.get("written_as") or "")
            key_class = "true" if skill.get("in_dictionary_now") else "false"
            if any(_fuzzy(written, item) for item in recognized):
                outcome = "extracted_recognized"
            elif any(_fuzzy(written, item) for item in unrecognized):
                outcome = "extracted_unrecognized"
            else:
                outcome = "not_extracted"
            written_table[key_class][outcome] += 1
            written_table[key_class]["total"] += 1
            if outcome != "not_extracted":
                extracted_total += 1
                if (key_class == "true" and outcome == "extracted_recognized") or (
                    key_class == "false" and outcome == "extracted_unrecognized"
                ):
                    extracted_correct += 1
    extraction_recall = {
        key_class: (
            (table["extracted_recognized"] + table["extracted_unrecognized"]) / table["total"]
            if table["total"]
            else None
        )
        for key_class, table in written_table.items()
    }
    skill_items_by_written_as = {
        "table": written_table,
        "extraction_recall": extraction_recall,
        "classification_accuracy_extracted": (
            extracted_correct / extracted_total if extracted_total else None
        ),
        "extracted": extracted_total,
        "extracted_correct": extracted_correct,
    }

    return {
        "applicant_level": applicant_level,
        "skill_items": {
            "recognized": set_prf(true_recognized, pred_recognized),
            "unrecognized": set_prf(true_unrecognized, pred_unrecognized),
        },
        "skill_items_by_written_as": skill_items_by_written_as,
        "requirement_gap": {
            "applicants": len(gap_cases),
            "perfect_despite_gap": perfect_despite_gap,
            "gap_in_validation": gap_in_validation,
            "gap_in_score_breakdown": gap_in_score_breakdown,
        },
        "unrecognized_only_rejected": unrecognized_only_rejected,
        "manual_escalation": dict(escalation_counts),
    }


def expected_counts(cases) -> dict:
    """Answer-key-only counts per SOP 2 label, requirement gap, level, split."""
    per_label: dict[str, dict] = {}
    for label in SOP2_LABELS:
        applicants = sum(1 for case in cases if label in expected_labels(case))
        if label == "UNRECOGNIZED":
            items = sum(
                1
                for case in cases
                for skill in case.skills
                if not skill.get("in_dictionary_now")
            )
        else:
            items = applicants
        per_label[label] = {"applicants": applicants, "items": items}

    levels = Counter(str(case.gt_qualification_level) for case in cases)
    outcomes = (
        "PERFECT_FOR_THE_JOB",
        "FIT_FOR_OTHER_JOB",
        "NOT_FITTED_TO_JOB",
        "INVALID_CREDENTIAL",
    )
    outcomes_per_split: dict[str, dict] = {}
    for split_name in sorted({case.split for case in cases}):
        subset = [case for case in cases if case.split == split_name]
        outcomes_per_split[split_name] = {
            "resume_only": {
                outcome: sum(1 for case in subset if case.gt_outcome_resume_only == outcome)
                for outcome in outcomes
            },
            "with_documents": {
                outcome: sum(
                    1 for case in subset if case.gt_outcome_with_documents == outcome
                )
                for outcome in outcomes
            },
        }
    post_invalid = sum(
        1
        for case in cases
        if case.gt_outcome_with_documents == "INVALID_CREDENTIAL"
        and any(doc.group == "discrepancy" for doc in case.documents)
    )
    return {
        "per_label": per_label,
        "missing_applicants": per_label["MISSING"]["applicants"],
        "requirement_gap_applicants": sum(
            1 for case in cases if "missing_required_cert" in case.gt_trap_tags
        ),
        "per_qualification_level": {str(level): levels.get(str(level), 0) for level in (0, 1, 2, 3)},
        "cases_per_split": dict(sorted(Counter(case.split for case in cases).items())),
        "outcomes_per_split": outcomes_per_split,
        "post_invalid_credential_applicants": post_invalid,
        "documents_per_group": dict(
            sorted(
                Counter(
                    doc.group for case in cases for doc in case.documents
                ).items()
            )
        ),
        "documents_per_strength": dict(
            sorted(
                Counter(
                    doc.strength for case in cases for doc in case.documents
                ).items()
            )
        ),
    }


def load_missing_variants(variants_dir: Path) -> tuple[list[MissingVariant], list[str]]:
    """Load missing-information variants, reporting files that are absent."""
    variants_dir = Path(variants_dir)
    problems: list[str] = []
    variants: list[MissingVariant] = []
    answer_path = variants_dir / "missing_variants.jsonl"
    if not answer_path.exists():
        return [], [f"{variants_dir}: missing_variants.jsonl not found"]
    for line in answer_path.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if not isinstance(row, dict) or not row.get("variant_id"):
            continue
        variant_id = str(row["variant_id"])
        extension = str(row.get("file_extension", "")).lstrip(".")
        path = variants_dir / "files" / f"{variant_id}.{extension}"
        if not path.is_file():
            problems.append(f"{variant_id}: variant file missing ({path.name})")
            continue
        variants.append(
            MissingVariant(
                variant_id=variant_id,
                source_applicant_id=str(row.get("source_applicant_id", "")),
                split=str(row.get("split", "")),
                kind=str(row.get("kind", "")),
                expected_missing=tuple(row.get("expected_missing") or ()),
                path=path,
                layout=str(row.get("layout", "")),
                file_format=str(row.get("file_format", "")),
                quality_level=str(row.get("quality_level", "")),
            )
        )
    variants.sort(key=lambda variant: variant.variant_id)
    return variants, problems


_PERSONAL_FIELDS = ("name", "email", "phone")


def _predicted_missing_fields(body: dict | None) -> set[str]:
    if not isinstance(body, dict):
        return set()
    validation = body.get("validation") or {}
    fields: set[str] = set()
    for entry in validation.get("missing_information") or []:
        if isinstance(entry, dict):
            candidate = entry.get("field") or entry.get("key") or entry.get("name") or ""
        else:
            candidate = entry
        normalized = re.sub(r"[^a-z]+", "_", str(candidate).casefold()).strip("_")
        if normalized in _PERSONAL_FIELDS:
            fields.add(normalized)
    return fields


def evaluate_missing_variants(variants, responses, base_cases=(), base_responses=()) -> dict:
    """SOP 2 MISSING recall on variants, plus false alarms on base cases."""
    rows_by_variant: dict[str, dict] = {}
    for row in responses or []:
        if isinstance(row, dict) and row.get("variant_id"):
            rows_by_variant[str(row["variant_id"])] = row

    per_kind: dict[str, dict] = {}
    detected = 0
    wrong_extra_variants = 0
    for variant in variants:
        row = rows_by_variant.get(variant.variant_id) or {}
        body = _score_body(row)
        predicted = _predicted_missing_fields(body)
        expected = set(variant.expected_missing)
        is_detected = expected <= predicted
        detected += int(is_detected)
        if predicted - expected:
            wrong_extra_variants += 1
        bucket = per_kind.setdefault(
            variant.kind, {"variants": 0, "detected": 0, "missing_recall": None}
        )
        bucket["variants"] += 1
        bucket["detected"] += int(is_detected)
    for bucket in per_kind.values():
        bucket["missing_recall"] = (
            bucket["detected"] / bucket["variants"] if bucket["variants"] else None
        )

    base_rows = _rows_by_applicant(base_responses)
    false_alarms = 0
    for case in base_cases:
        if _personal_missing(case):
            continue
        if _predicted_missing_fields(_score_body(base_rows.get(case.applicant_id))):
            false_alarms += 1

    return {
        "variants": len(variants),
        "detected": detected,
        "missing_recall": detected / len(variants) if variants else None,
        "wrong_extra_variants": wrong_extra_variants,
        "false_alarms": false_alarms,
        "per_kind": per_kind,
    }
