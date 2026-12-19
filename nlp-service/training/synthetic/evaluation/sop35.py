"""SOP 3, SOP 5, and document-verdict evaluators."""
from __future__ import annotations

from collections import Counter
import json

from training.synthetic.evaluation.cases import EvalCase, EvalDocument
from training.synthetic.evaluation.contract import DECISION_TO_GT
from training.synthetic.evaluation.metrics import (
    auc_binary,
    bootstrap_ci,
    classification_report,
    confusion_matrix,
    spearman,
)

GT_LABELS: tuple[str, ...] = (
    "PERFECT",
    "FIT_FOR_OTHER_JOB",
    "NOT_FITTED",
    "INVALID_CREDENTIAL",
)
_MALFORMED = frozenset({"malformed_email", "malformed_phone"})
_WEAK_STRENGTHS = frozenset({"name_gate_conflict", "scorer_unchecked_field"})
_REMOVAL_REASONS = ("malformed_only", "weak_documents_only", "scorer_ambiguous_only")


def _normalize(text: object) -> str:
    return " ".join(str(text).casefold().split())


def scorer_ambiguous(doc: EvalDocument) -> bool:
    """True for an issuer discrepancy whose cert name contains the resume issuer."""
    if doc.group != "discrepancy" or doc.mutation_tag != "credential_issuer_different":
        return False
    issuer = _normalize((doc.resume_facts or {}).get("ISSUER", ""))
    certification = _normalize((doc.facts or {}).get("CERTIFICATION", ""))
    return bool(issuer) and issuer in certification


def unable_reason_category(body: dict | None) -> str:
    """Classify an UNABLE_TO_VERIFY body by its real service reason strings."""
    if not isinstance(body, dict):
        return "other"
    for event in body.get("stage_events") or []:
        if (
            isinstance(event, dict)
            and event.get("stage") == "extract"
            and event.get("status") == "failed"
        ):
            return "extraction_or_ocr"
    text = f"{body.get('summary') or ''} {body.get('error') or ''}".casefold()
    if "name appears nowhere" in text or "recipient" in text:
        return "name_gate"
    if "could not be read" in text or "no readable text" in text or "extraction" in text:
        return "extraction_or_ocr"
    if "could not be compared" in text:
        return "fields_not_comparable"
    if "no resume screening profile" in text:
        return "no_profile"
    if "cannot be mapped" in text:
        return "unsupported_type"
    return "other"


def _malformed_only(case: EvalCase) -> bool:
    defects = set(case.gt_defects)
    return bool(defects) and defects <= _MALFORMED


def _is_fair_discrepancy(doc: EvalDocument) -> bool:
    return (
        doc.group == "discrepancy"
        and doc.strength == "firm"
        and not scorer_ambiguous(doc)
    )


def _is_weak_discrepancy(doc: EvalDocument) -> bool:
    return doc.group == "discrepancy" and (
        doc.strength in _WEAK_STRENGTHS or scorer_ambiguous(doc)
    )


def fair_view_cases(cases, stage: str) -> tuple[list[EvalCase], dict[str, str]]:
    """Return (kept cases, removed applicant_id -> reason) for the fair view."""
    kept: list[EvalCase] = []
    removed: dict[str, str] = {}
    for case in cases:
        if stage == "pre_documents":
            if case.gt_outcome_resume_only == "INVALID_CREDENTIAL" and _malformed_only(case):
                removed[case.applicant_id] = "malformed_only"
                continue
        else:
            if case.gt_outcome_with_documents == "INVALID_CREDENTIAL":
                if any(_is_fair_discrepancy(doc) for doc in case.documents):
                    pass  # a fair discrepancy document keeps the expectation
                elif _malformed_only(case):
                    removed[case.applicant_id] = "malformed_only"
                    continue
                elif any(scorer_ambiguous(doc) for doc in case.documents):
                    removed[case.applicant_id] = "scorer_ambiguous_only"
                    continue
                elif any(_is_weak_discrepancy(doc) for doc in case.documents):
                    removed[case.applicant_id] = "weak_documents_only"
                    continue
        kept.append(case)
    return kept, removed


def fair_removal_counts(cases) -> dict:
    """Removed counts per split and reason, for each stage."""
    result: dict[str, dict] = {}
    for stage, label in (("pre_documents", "pre"), ("post_documents", "post")):
        _kept, removed = fair_view_cases(cases, stage)
        by_split: dict[str, dict[str, int]] = {}
        for case in cases:
            bucket = by_split.setdefault(
                case.split, {reason: 0 for reason in _REMOVAL_REASONS}
            )
            reason = removed.get(case.applicant_id)
            if reason:
                bucket[reason] += 1
        result[label] = by_split
    return result


def _rows_by_applicant(responses) -> dict[str, dict]:
    rows: dict[str, dict] = {}
    for row in responses or []:
        if isinstance(row, dict) and row.get("applicant_id"):
            rows[str(row["applicant_id"])] = row
    return rows


def _mapped(value: object) -> str | None:
    if not isinstance(value, str) or not value:
        return None
    return DECISION_TO_GT.get(value, value)


def _stage_body(row: dict | None, stage: str) -> dict | None:
    if not isinstance(row, dict):
        return None
    if stage == "pre_documents":
        record = row.get("score") or {}
        body = record.get("body") if isinstance(record, dict) else None
    else:
        record = row.get("reclassify") or {}
        body = record.get("body") if isinstance(record, dict) else None
    return body if isinstance(body, dict) else None


def _stage_table(cases, rows_by_id, stage: str) -> dict:
    y_true: list[str] = []
    y_pred: list[str] = []
    for case in cases:
        ground = (
            case.gt_outcome_resume_only
            if stage == "pre_documents"
            else case.gt_outcome_with_documents
        )
        y_true.append(_mapped(ground) or ground)
        body = _stage_body(rows_by_id.get(case.applicant_id), stage)
        decision = _mapped((body or {}).get("screening_status"))
        y_pred.append(decision if decision in GT_LABELS else "NO_RESULT")

    labels = [*GT_LABELS, "NO_RESULT"]
    report = classification_report(y_true, y_pred, labels)
    per_label: dict[str, dict] = {}
    predicted_counts = Counter(y_pred)
    for label in GT_LABELS:
        entry = dict(report["per_label"][label])
        entry["predicted"] = predicted_counts.get(label, 0)
        entry["low_support"] = entry["support"] < 10
        entry["warning"] = (
            "low support: interpret with caution" if entry["low_support"] else None
        )
        per_label[label] = entry

    def baseline(predicted: str) -> dict:
        baseline_report = classification_report(y_true, [predicted] * len(y_true), GT_LABELS)
        return {
            "class": predicted,
            "accuracy": baseline_report["accuracy"],
            "macro_f1": baseline_report["macro_f1"],
        }

    counts = Counter(y_true)
    most_common = max(GT_LABELS, key=lambda label: (counts.get(label, 0), -GT_LABELS.index(label)))
    baselines = {"always_most_common": baseline(most_common)}
    if most_common != "INVALID_CREDENTIAL":
        baselines["always_INVALID_CREDENTIAL"] = baseline("INVALID_CREDENTIAL")

    def accuracy_at(indices) -> float:
        correct = sum(1 for i in indices if y_true[i] == y_pred[i])
        return correct / len(indices) if len(indices) else 0.0

    _point, low, high = bootstrap_ci(accuracy_at, len(y_true)) if y_true else (None, None, None)
    return {
        "n": len(y_true),
        "no_result": sum(1 for pred in y_pred if pred == "NO_RESULT"),
        "accuracy": report["accuracy"],
        "accuracy_ci": [low, high],
        "confusion": confusion_matrix(y_true, y_pred, labels),
        "per_label": per_label,
        "macro_f1": report["macro_f1"],
        "weighted_f1": report["weighted_f1"],
        "supports": {label: per_label[label]["support"] for label in GT_LABELS},
        "baselines": baselines,
    }


def evaluate_sop3(cases, responses) -> dict:
    """SOP 3 at both stages, in as-constructed and fair views side by side."""
    rows_by_id = _rows_by_applicant(responses)
    removals = fair_removal_counts(cases)
    result: dict = {"as_constructed": {}, "fair": {}}
    for stage in ("pre_documents", "post_documents"):
        result["as_constructed"][stage] = _stage_table(list(cases), rows_by_id, stage)
        kept, _removed = fair_view_cases(list(cases), stage)
        result["fair"][stage] = _stage_table(kept, rows_by_id, stage)
    result["fair"]["removed"] = removals["pre"]
    result["fair"]["removed_post"] = removals["post"]
    return result


def _score_values(cases, rows_by_id, stage: str) -> list[float]:
    values: list[float] = []
    for case in cases:
        body = _stage_body(rows_by_id.get(case.applicant_id), stage) or {}
        score_body = _stage_body(rows_by_id.get(case.applicant_id), "pre_documents") or {}
        if stage == "pre_documents":
            value = body.get("resume_match_score", body.get("match_score"))
        else:
            value = body.get("match_score", score_body.get("match_score"))
        values.append(float(value) if isinstance(value, (int, float)) else 0.0)
    return values


def evaluate_sop5(cases, responses) -> dict:
    """SOP 5: service scores against the constructed qualification level."""
    rows_by_id = _rows_by_applicant(responses)
    levels = [int(case.gt_qualification_level) for case in cases]
    level_counts = {str(level): levels.count(level) for level in (0, 1, 2, 3)}

    stages: dict[str, dict] = {}
    for stage in ("pre_documents", "post_documents"):
        scores = _score_values(cases, rows_by_id, stage)
        spearman_value = spearman(scores, levels)

        def spearman_at(indices, _scores=scores, _levels=levels):
            return spearman([_scores[i] for i in indices], [_levels[i] for i in indices])

        _point, low, high = (
            bootstrap_ci(spearman_at, len(scores)) if scores else (None, None, None)
        )
        calibration = []
        for band_low, band_high in ((0, 25), (25, 50), (50, 75), (75, 100)):
            members = [
                index
                for index, score in enumerate(scores)
                if band_low <= score < band_high or (band_high == 100 and score == 100)
            ]
            perfect_share = (
                sum(1 for i in members if levels[i] == 3) / len(members)
                if members
                else None
            )
            calibration.append(
                {
                    "band": f"{band_low}-{band_high}",
                    "n": len(members),
                    "perfect_share": perfect_share,
                }
            )
        stages[stage] = {
            "spearman": {"value": spearman_value, "ci": [low, high]},
            "auc_perfect_vs_rest": auc_binary(scores, [1 if level == 3 else 0 for level in levels]),
            "calibration": calibration,
        }

    pre_scores = _score_values(cases, rows_by_id, "pre_documents")
    post_scores = _score_values(cases, rows_by_id, "post_documents")
    per_level: dict[str, dict] = {}
    for level in (0, 1, 2, 3):
        pre = [score for score, actual in zip(pre_scores, levels, strict=True) if actual == level]
        post = [score for score, actual in zip(post_scores, levels, strict=True) if actual == level]

        def mean(values):
            return sum(values) / len(values) if values else None

        def median(values):
            if not values:
                return None
            ordered = sorted(values)
            middle = len(ordered) // 2
            if len(ordered) % 2:
                return ordered[middle]
            return (ordered[middle - 1] + ordered[middle]) / 2

        per_level[str(level)] = {
            "n": len(pre),
            "mean_pre_score": mean(pre),
            "median_pre_score": median(pre),
            "mean_post_score": mean(post),
            "median_post_score": median(post),
        }

    return {
        "levels_in_use": sorted(set(levels)),
        "level_counts": level_counts,
        "pre_documents": stages["pre_documents"],
        "post_documents": stages["post_documents"],
        "per_level": per_level,
    }


def _doc_group(doc: EvalDocument) -> str:
    if scorer_ambiguous(doc):
        return "scorer_ambiguous"
    return doc.strength or "firm"


def evaluate_documents(cases, responses, profile_source: str = "service") -> dict:
    """Document verdicts by group; headline accuracy counts firm group only."""
    if profile_source not in ("service", "oracle"):
        raise ValueError(f"profile_source must be 'service' or 'oracle', got {profile_source!r}")
    rows_by_id = _rows_by_applicant(responses)
    verdict_labels = ["VERIFIED", "DISCREPANCY_FOUND", "UNABLE_TO_VERIFY"]
    groups: dict[str, dict] = {}
    unscored_unclaimed = 0
    unable_reasons: Counter = Counter()
    name_gate_false_rejections = 0

    for case in cases:
        row = rows_by_id.get(case.applicant_id) or {}
        verifications = {
            entry.get("doc_id"): entry
            for entry in row.get("verifications") or []
            if isinstance(entry, dict)
        }
        for doc in case.documents:
            if doc.expected_verdict is None:
                unscored_unclaimed += 1
                continue
            group_name = _doc_group(doc)
            group = groups.setdefault(
                group_name,
                {
                    "n": 0,
                    "correct": 0,
                    "accuracy": None,
                    "confusion": {
                        true_label: {pred_label: 0 for pred_label in verdict_labels}
                        for true_label in verdict_labels
                    },
                },
            )
            entry = verifications.get(doc.doc_id) or {}
            body = entry.get("body") if isinstance(entry.get("body"), dict) else {}
            actual = body.get("verification_status") or "NO_RESULT"
            group["n"] += 1
            if actual == doc.expected_verdict:
                group["correct"] += 1
            if doc.expected_verdict in group["confusion"] and actual in verdict_labels:
                group["confusion"][doc.expected_verdict][actual] += 1
            if actual == "UNABLE_TO_VERIFY":
                unable_reasons[unable_reason_category(body)] += 1
                if doc.group in ("matched", "benign") and doc.expected_verdict == "VERIFIED":
                    name_gate_false_rejections += 1

    for group in groups.values():
        group["accuracy"] = group["correct"] / group["n"] if group["n"] else None

    firm = groups.get("firm") or {"n": 0, "correct": 0, "accuracy": None}
    return {
        "profile_source": profile_source,
        "headline_accuracy": firm["accuracy"],
        "headline_n": firm["n"],
        "groups": groups,
        "unscored_unclaimed": unscored_unclaimed,
        "unable_reasons": {
            category: unable_reasons.get(category, 0)
            for category in (
                "name_gate",
                "extraction_or_ocr",
                "fields_not_comparable",
                "no_profile",
                "unsupported_type",
                "other",
            )
        },
        "name_gate_false_rejections": name_gate_false_rejections,
    }
