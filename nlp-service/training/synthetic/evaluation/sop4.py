"""SOP 4 evaluators: service entity values and the custom NER model."""
from __future__ import annotations

from collections import Counter
from pathlib import Path
import re

from training.synthetic.evaluation.cases import EvalCase
from training.synthetic.evaluation.metrics import _prf, fuzzy_match, macro_over_labels, normalize_value

VALUE_LABELS: tuple[str, ...] = ("PERSON", "EDUCATION", "JOB_TITLE", "SKILL", "CERTIFICATION")


def _true_values(case: EvalCase, label: str) -> list[str]:
    facts = case.facts or {}
    if label == "PERSON":
        return [case.applicant_name] if case.applicant_name else []
    if label == "EDUCATION":
        values = []
        for entry in facts.get("education") or []:
            if isinstance(entry, dict):
                degree = str(entry.get("degree") or "").strip()
                school = str(entry.get("school") or "").strip()
                combined = ", ".join(part for part in (degree, school) if part)
                if combined:
                    values.append(combined)
            elif entry:
                values.append(str(entry))
        return values
    if label == "JOB_TITLE":
        return [str(title) for title in facts.get("job_titles") or [] if title]
    if label == "SKILL":
        values = []
        for skill in facts.get("skills") or []:
            if isinstance(skill, dict):
                values.append(str(skill.get("written_as") or skill.get("name") or ""))
            elif skill:
                values.append(str(skill))
        return [value for value in values if value]
    if label == "CERTIFICATION":
        values = []
        for cert in facts.get("certifications") or []:
            if isinstance(cert, dict):
                values.append(str(cert.get("name") or ""))
            elif cert:
                values.append(str(cert))
        return [value for value in values if value]
    return []


def _match_counts(true_values: list[str], pred_values: list[str]) -> dict:
    """Exact matches first, then fuzzy-only matches on the remainder."""
    remaining_true = list(true_values)
    exact_tp = 0
    fuzzy_candidates: list[str] = []
    normalized_true = [(value, normalize_value(value)) for value in remaining_true]
    for pred in pred_values:
        normalized_pred = normalize_value(pred)
        hit = next(
            (i for i, (_value, norm) in enumerate(normalized_true) if norm == normalized_pred),
            None,
        )
        if hit is not None:
            exact_tp += 1
            normalized_true.pop(hit)
        else:
            fuzzy_candidates.append(pred)
    fuzzy_pairs = 0
    for pred in fuzzy_candidates:
        hit = next(
            (
                i
                for i, (value, _norm) in enumerate(normalized_true)
                if fuzzy_match(value, pred)
            ),
            None,
        )
        if hit is not None:
            fuzzy_pairs += 1
            normalized_true.pop(hit)
    return {
        "exact_tp": exact_tp,
        "fuzzy_only_tp": fuzzy_pairs,
        "remaining_true": normalized_true,
        "remaining_after_exact": len(true_values) - exact_tp,
    }


def _person_tokens(text: str) -> set[str]:
    import unicodedata as _ud

    folded = "".join(
        ch for ch in _ud.normalize("NFKD", str(text)) if not _ud.combining(ch)
    )
    tokens = re.findall(r"[a-z0-9]+", folded.casefold())
    return {token for token in tokens if len(token) > 1 and token not in {"full", "name"}}


def _lenient_match(label: str, true_value: str, pred_value: str) -> bool:
    """Lenient comparison: token-order-free PERSON; either-part EDUCATION."""
    if label == "PERSON":
        return bool(_person_tokens(true_value)) and (
            _person_tokens(true_value) == _person_tokens(pred_value)
        )
    if label == "EDUCATION":
        parts = [part.strip() for part in str(true_value).split(", ") if part.strip()]
        return any(fuzzy_match(part, pred_value) for part in parts) or fuzzy_match(
            true_value, pred_value
        )
    return fuzzy_match(true_value, pred_value)


_PERSON_CATEGORIES = ("exact_clean", "label_prefixed", "partial_or_garbled", "wrong_span", "empty")


def _strip_leading_label(text: str) -> tuple[str, bool]:
    stripped = str(text).strip()
    if ":" in stripped:
        prefix, rest = stripped.split(":", 1)
        if prefix and len(prefix.split()) <= 4 and rest.strip():
            return rest.strip(), True
    match = re.match(r"(?i)full\s+name\b\s*:?\s*", stripped)
    if match and stripped[match.end() :]:
        return stripped[match.end() :].strip(), True
    return stripped, False


def _contains_field_label(text: str) -> bool:
    _stripped, has_label = _strip_leading_label(text)
    return has_label


def _person_category(true_name: str, service_name: str) -> str:
    if not str(service_name or "").strip():
        return "empty"
    stripped, has_label = _strip_leading_label(service_name)
    true_tokens = _person_tokens(true_name)
    if true_tokens and true_tokens == _person_tokens(stripped):
        return "label_prefixed" if has_label else "exact_clean"
    # Status/label words ("Married", "Single") are not name tokens; fuzzy-matching
    # them ("married"~"maria") would misclassify wrong spans as partial.
    _non_name = {"married", "single", "widowed", "separated", "civil", "status", "marital"}
    pred_tokens = {tok for tok in _person_tokens(stripped) if tok not in _non_name}
    if any(fuzzy_match(tok, pred_tok, threshold=0.6) for tok in true_tokens for pred_tok in pred_tokens):
        return "partial_or_garbled"
    return "wrong_span"


def _person_breakdown(cases, rows_by_id) -> dict:
    per_applicant = []
    overall = {category: 0 for category in _PERSON_CATEGORIES}
    by_layout: dict[str, dict] = {}
    by_format: dict[str, dict] = {}
    with_label = 0
    nonempty = 0
    for case in cases:
        body = _score_body(rows_by_id.get(case.applicant_id))
        profile = body.get("profile") or {}
        service_name = ((profile.get("personal_information") or {}).get("name") or profile.get("name") or "")
        if not str(service_name).strip():
            entities = [e.get("value") for e in body.get("entities") or [] if isinstance(e, dict) and e.get("label") == "PERSON" and e.get("value")]
            service_name = str(entities[0]) if entities else ""
        true_name = case.facts.get("name") or case.applicant_name or ""
        category = _person_category(str(true_name), str(service_name))
        overall[category] += 1
        by_layout.setdefault(case.resume_layout, {c: 0 for c in _PERSON_CATEGORIES})[category] += 1
        by_format.setdefault(case.resume_format, {c: 0 for c in _PERSON_CATEGORIES})[category] += 1
        if str(service_name).strip():
            nonempty += 1
            if _contains_field_label(str(service_name)):
                with_label += 1
        per_applicant.append(
            {
                "applicant_id": case.applicant_id,
                "category": category,
                "true_name": str(true_name),
                "service_name": str(service_name),
                "resume_layout": case.resume_layout,
                "resume_format": case.resume_format,
            }
        )
    return {
        "overall": overall,
        "by_resume_layout": by_layout,
        "by_resume_format": by_format,
        "label_rate": {
            "with_label": with_label,
            "nonempty": nonempty,
            "total": len(cases),
            "rate": with_label / nonempty if nonempty else None,
        },
        "per_applicant": per_applicant,
    }


def _education_parts(cases, rows_by_id) -> dict:
    def part_block(entries):
        # entries: list of (degree_match_strict, degree_match_fuzzy, school_strict, school_fuzzy, has_deg, has_sch)
        def make(mask_idx, require_both=False, either=False):
            strict_total = fuzzy_total = strict_hit = fuzzy_hit = 0
            for entry in entries:
                if either:
                    has = entry[4] or entry[5]
                elif require_both:
                    has = entry[4] and entry[5]
                else:
                    has = entry[mask_idx]
                if not has:
                    continue
                strict_total += 1
                fuzzy_total += 1
                if either:
                    if entry[0] or entry[2]:
                        strict_hit += 1
                    if entry[1] or entry[3]:
                        fuzzy_hit += 1
                elif require_both:
                    if entry[0] and entry[2]:
                        strict_hit += 1
                    if entry[1] and entry[3]:
                        fuzzy_hit += 1
                else:
                    if entry[mask_idx]:
                        strict_hit += 1
                    if entry[mask_idx + 1]:
                        fuzzy_hit += 1
            return {
                "strict": {"matched": strict_hit, "total": strict_total, "rate": strict_hit / strict_total if strict_total else None},
                "fuzzy": {"matched": fuzzy_hit, "total": fuzzy_total, "rate": fuzzy_hit / fuzzy_total if fuzzy_total else None},
            }

        return {
            "degree": make(0),
            "school": make(2),
            "both": make(0, require_both=True),
            "either": make(0, either=True),
        }

    entries = []
    for case in cases:
        body = _score_body(rows_by_id.get(case.applicant_id))
        pred_by_label, _extra = _pred_values_by_label(body.get("entities") or [])
        preds = pred_by_label.get("EDUCATION", [])
        for entry in case.facts.get("education") or []:
            if isinstance(entry, dict):
                degree = str(entry.get("degree") or "").strip()
                school = str(entry.get("school") or "").strip()
            elif entry:
                degree, school = str(entry), ""
            else:
                continue

            def hit(part, fuzzy):
                if not part:
                    return False
                if fuzzy:
                    return any(fuzzy_match(part, pred) for pred in preds)
                return any(normalize_value(part) == normalize_value(pred) for pred in preds)

            entries.append((hit(degree, False), hit(degree, True), hit(school, False), hit(school, True), bool(degree), bool(school)))
    result = part_block(entries)
    result["n"] = len(entries)
    return result


def _metrics_block(tp: int, fp: int, fn: int) -> dict:
    precision, recall, f1 = _prf(tp, fp, fn)
    return {"precision": precision, "recall": recall, "f1": f1, "tp": tp, "fp": fp, "fn": fn}


def _label_counts(pairs) -> dict:
    """pairs: list of (true_values_by_label, pred_values_by_label)."""
    result: dict[str, dict] = {}
    totals = {"exact": [0, 0, 0], "fuzzy": [0, 0, 0], "lenient": [0, 0, 0]}  # tp, fp, fn
    for label in VALUE_LABELS:
        exact_tp = fuzzy_tp = fp = exact_fn = fuzzy_fn = lenient_tp = lenient_fn = 0
        extra_labels: Counter = Counter()
        for true_values, pred_values in pairs:
            counts = _match_counts(true_values.get(label, []), pred_values.get(label, []))
            exact_tp += counts["exact_tp"]
            fuzzy_tp += counts["exact_tp"] + counts["fuzzy_only_tp"]
            exact_fn += counts["remaining_after_exact"]
            fuzzy_fn += len(counts["remaining_true"])
            remaining_lenient = list(true_values.get(label, []))
            for pred in pred_values.get(label, []):
                hit = next(
                    (
                        i
                        for i, true_value in enumerate(remaining_lenient)
                        if _lenient_match(label, true_value, pred)
                    ),
                    None,
                )
                if hit is not None:
                    lenient_tp += 1
                    remaining_lenient.pop(hit)
            lenient_fn += len(remaining_lenient)
        for _true_values, pred_values in pairs:
            fp += len(pred_values.get(label, []))
        exact_fp = fp - exact_tp
        fuzzy_fp = fp - fuzzy_tp
        lenient_fp = fp - lenient_tp
        result[label] = {
            "exact": _metrics_block(exact_tp, exact_fp, exact_fn),
            "fuzzy": _metrics_block(fuzzy_tp, fuzzy_fp, fuzzy_fn),
            "lenient": _metrics_block(lenient_tp, lenient_fp, lenient_fn),
        }
        totals["exact"][0] += exact_tp
        totals["exact"][1] += exact_fp
        totals["exact"][2] += exact_fn
        totals["fuzzy"][0] += fuzzy_tp
        totals["fuzzy"][1] += fuzzy_fp
        totals["fuzzy"][2] += fuzzy_fn
        totals["lenient"][0] += lenient_tp
        totals["lenient"][1] += lenient_fp
        totals["lenient"][2] += lenient_fn
    macro_exact, _ = macro_over_labels(
        {label: {"f1": result[label]["exact"]["f1"]} for label in VALUE_LABELS}
    )
    macro_fuzzy, _ = macro_over_labels(
        {label: {"f1": result[label]["fuzzy"]["f1"]} for label in VALUE_LABELS}
    )
    macro_lenient, _ = macro_over_labels(
        {label: {"f1": result[label]["lenient"]["f1"]} for label in VALUE_LABELS}
    )
    return {
        "per_label": result,
        "overall": {
            "exact": _metrics_block(*totals["exact"]),
            "fuzzy": _metrics_block(*totals["fuzzy"]),
            "lenient": _metrics_block(*totals["lenient"]),
        },
        "macro": {
            "exact": {"f1": macro_exact},
            "fuzzy": {"f1": macro_fuzzy},
            "lenient": {"f1": macro_lenient},
        },
    }


def _pred_values_by_label(entities) -> tuple[dict[str, list[str]], Counter]:
    by_label: dict[str, list[str]] = {label: [] for label in VALUE_LABELS}
    extra: Counter = Counter()
    for entity in entities or []:
        if not isinstance(entity, dict):
            continue
        label = str(entity.get("label") or "")
        value = str(entity.get("value") or "")
        if label in by_label:
            by_label[label].append(value)
        elif label:
            extra[label] += 1
    return by_label, extra


def _score_body(row: dict | None) -> dict:
    if not isinstance(row, dict):
        return {}
    score = row.get("score") or {}
    body = score.get("body") if isinstance(score, dict) else None
    return body if isinstance(body, dict) else {}


def evaluate_sop4_values(cases, responses) -> dict:
    """Value-level entity evaluation from score responses (never offsets)."""
    rows_by_id = {
        str(row["applicant_id"]): row
        for row in responses or []
        if isinstance(row, dict) and row.get("applicant_id")
    }
    pairs = []
    extra_labels: Counter = Counter()
    for case in cases:
        body = _score_body(rows_by_id.get(case.applicant_id))
        pred_by_label, extra = _pred_values_by_label(body.get("entities") or [])
        extra_labels.update(extra)
        true_by_label = {label: _true_values(case, label) for label in VALUE_LABELS}
        pairs.append((true_by_label, pred_by_label))

    def subset_block(selected_cases) -> dict:
        selected_pairs = [
            pair
            for pair, case in zip(pairs, cases, strict=True)
            if case in selected_cases
        ]
        return _label_counts(selected_pairs)

    result = _label_counts(pairs)
    by_format: dict[str, dict] = {}
    for fmt in sorted({case.resume_format for case in cases}):
        by_format[fmt] = subset_block([c for c in cases if c.resume_format == fmt])
    by_quality: dict[str, dict] = {}
    for quality in sorted({case.resume_quality for case in cases}):
        by_quality[quality] = subset_block(
            [c for c in cases if c.resume_quality == quality]
        )

    # Trap metrics (SOP 4 extraction traps from the method document).
    def spurious(case, label) -> int:
        body = _score_body(rows_by_id.get(case.applicant_id))
        pred_by_label, _extra = _pred_values_by_label(body.get("entities") or [])
        counts = _match_counts(_true_values(case, label), pred_by_label.get(label, []))
        return len(pred_by_label.get(label, [])) - (counts["exact_tp"] + counts["fuzzy_only_tp"])

    certlike = [c for c in cases if "certificate_like_duty" in c.gt_trap_tags]
    award = [c for c in cases if "award_with_date" in c.gt_trap_tags]
    no_heading = [c for c in cases if "no_experience_heading" in c.gt_trap_tags]
    heading_others = [c for c in cases if "no_experience_heading" not in c.gt_trap_tags]

    def job_title_recall(subset) -> float | None:
        tp = fn = 0
        for case in subset:
            body = _score_body(rows_by_id.get(case.applicant_id))
            pred_by_label, _extra = _pred_values_by_label(body.get("entities") or [])
            counts = _match_counts(
                _true_values(case, "JOB_TITLE"), pred_by_label.get("JOB_TITLE", [])
            )
            tp += counts["exact_tp"] + counts["fuzzy_only_tp"]
            fn += len(counts["remaining_true"])
        return tp / (tp + fn) if (tp + fn) else None

    result["by_resume_format"] = by_format
    result["by_resume_quality"] = by_quality
    result["education_parts"] = _education_parts(cases, rows_by_id)
    result["person_breakdown"] = _person_breakdown(cases, rows_by_id)
    result["extra_labels"] = dict(extra_labels)
    result["traps"] = {
        "certificate_like_duty": {
            "applicants": len(certlike),
            "spurious_certification_entities": sum(
                spurious(case, "CERTIFICATION") for case in certlike
            ),
            "applicants_with_spurious": sum(
                1 for case in certlike if spurious(case, "CERTIFICATION") > 0
            ),
        },
        "award_with_date": {
            "applicants": len(award),
            "spurious_job_title_entities": sum(
                spurious(case, "JOB_TITLE") for case in award
            ),
            "applicants_with_spurious": sum(
                1 for case in award if spurious(case, "JOB_TITLE") > 0
            ),
            "total_experience_checked": 0,
        },
        "no_experience_heading": {
            "applicants": len(no_heading),
            "job_title_recall_with_heading": job_title_recall(heading_others),
            "job_title_recall_without_heading": job_title_recall(no_heading),
        },
    }
    return result


def evaluate_sop4_model(cases, model_path: Path | None) -> dict:
    """Run the custom spaCy model on recorded text; compare exact/overlap spans."""
    if model_path is None:
        from app import config

        path = Path(config.CUSTOM_NER_MODEL_DIR)
    else:
        path = Path(model_path)
    if not path.exists():
        return {
            "available": False,
            "reason": f"model not found at {path}",
            "model_path": str(path),
            "model_labels": [],
            "produced_labels": [],
            "per_label": {},
        }
    try:
        import spacy

        nlp = spacy.load(str(path))
    except Exception as exc:  # noqa: BLE001 - reported, never raised
        return {
            "available": False,
            "reason": str(exc),
            "model_path": str(path),
            "model_labels": [],
            "produced_labels": [],
            "per_label": {},
        }

    pipe_labels: list[str] = []
    for pipe_name in ("ner", "entityruler"):
        if pipe_name in nlp.pipe_names:
            pipe_labels = list(nlp.get_pipe(pipe_name).labels)
            break

    # counts[label] = [exact_tp, overlap_tp, pred_total, true_total]
    counts: dict[str, list[int]] = {label: [0, 0, 0, 0] for label in VALUE_LABELS}
    produced: set[str] = set()
    for case in cases:
        doc = nlp(case.text or "")
        true_spans = [
            span
            for span in case.spans
            if isinstance(span, dict) and span.get("label") in VALUE_LABELS
        ]
        pred_spans = [ent for ent in doc.ents if ent.label_ in VALUE_LABELS]
        produced.update(ent.label_ for ent in pred_spans)
        for label in VALUE_LABELS:
            trues = [s for s in true_spans if s.get("label") == label]
            preds = [ent for ent in pred_spans if ent.label_ == label]
            counts[label][3] += len(trues)
            counts[label][2] += len(preds)
            remaining = list(trues)
            exact_tp = 0
            for pred in preds:
                hit = next(
                    (
                        i
                        for i, true in enumerate(remaining)
                        if true.get("start") == pred.start_char
                        and true.get("end") == pred.end_char
                    ),
                    None,
                )
                if hit is not None:
                    exact_tp += 1
                    remaining.pop(hit)
            counts[label][0] += exact_tp
            # Token-overlap: greedy char-overlap matching on all true spans.
            remaining = list(trues)
            overlap_tp = 0
            for pred in preds:
                hit = next(
                    (
                        i
                        for i, true in enumerate(remaining)
                        if pred.start_char < int(true.get("end", 0))
                        and int(true.get("start", 0)) < pred.end_char
                    ),
                    None,
                )
                if hit is not None:
                    overlap_tp += 1
                    remaining.pop(hit)
            counts[label][1] += overlap_tp

    per_label: dict[str, dict] = {}
    for label in VALUE_LABELS:
        exact_tp, overlap_tp, pred_total, true_total = counts[label]
        per_label[label] = {
            "exact": _metrics_block(exact_tp, pred_total - exact_tp, true_total - exact_tp),
            "token_overlap": _metrics_block(
                overlap_tp, pred_total - overlap_tp, true_total - overlap_tp
            ),
        }
    return {
        "available": True,
        "model_path": str(path),
        "model_labels": pipe_labels,
        "produced_labels": sorted(produced),
        "per_label": per_label,
    }
