"""Generate report.md, metrics.json, and per-SOP error CSVs for one run."""
from __future__ import annotations

from collections import Counter
import csv
from dataclasses import replace
import json
from pathlib import Path

from training.synthetic.evaluation.cases import load_eval_cases
from training.synthetic.evaluation.metrics import bootstrap_ci
from training.synthetic.evaluation.sop12 import (
    _predicted_labels,
    _score_body,
    evaluate_missing_variants,
    evaluate_sop1,
    evaluate_sop2,
    expected_labels,
    load_missing_variants,
)
from training.synthetic.evaluation.sop35 import evaluate_documents, evaluate_sop3, evaluate_sop5
from training.synthetic.evaluation.sop4 import evaluate_sop4_model, evaluate_sop4_values

_CSV_FIELDS = ("id", "expected", "got", "file_format", "quality", "layout", "reason")


def _fmt(value) -> str:
    if value is None:
        return "n/a"
    if isinstance(value, float):
        return f"{value:.3f}"
    return str(value).replace("|", "\\|")


def _table(headers: list[str], rows: list[list[object]]) -> str:
    lines = [
        "| " + " | ".join(headers) + " |",
        "|" + "|".join("---" for _ in headers) + "|",
    ]
    for row in rows:
        lines.append("| " + " | ".join(_fmt(value) for value in row) + " |")
    return "\n".join(lines)


def _rate_text(block: dict) -> str:
    rate = block.get("rate")
    if rate is None:
        return "n/a"
    low, high = block.get("ci_low"), block.get("ci_high")
    ci = f"[{_fmt(low)}, {_fmt(high)}]"
    return f"{rate:.3f} 95% CI {ci} (n={block.get('n', 0)})"


def _read_rows(path: Path) -> list[dict]:
    rows: list[dict] = []
    if not Path(path).exists():
        return rows
    for line in Path(path).read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if isinstance(row, dict):
            rows.append(row)
    return rows


def _accuracy_ci(correct: list[bool]) -> tuple[float | None, float | None]:
    if not correct:
        return (None, None)
    values = [1.0 if ok else 0.0 for ok in correct]
    _point, low, high = bootstrap_ci(
        lambda indices: sum(values[i] for i in indices) / len(indices), len(values)
    )
    return (low, high)


def _check_mixed(rows: list[dict], header: dict) -> None:
    sources = {
        str(row["profile_source"]) for row in rows if row.get("profile_source")
    }
    if len(sources) > 1:
        raise ValueError(
            f"Refusing to merge oracle and service runs: profile sources {sorted(sources)}"
        )
    for field in ("service_fingerprint", "dictionary_fingerprint"):
        values = {str(row[field]) for row in rows if row.get(field) is not None}
        if len(values) > 1:
            raise ValueError(
                f"Refusing to merge runs with different {field} values: {sorted(values)}"
            )


def _percentile(values, pct):
    if not values:
        return None
    ordered = sorted(values)
    import math as _math

    rank = max(1, _math.ceil(pct / 100 * len(ordered)))
    return ordered[min(rank, len(ordered)) - 1]


def _stage_duration_text(body) -> str:
    events = (body or {}).get("stage_events") or []
    parts = []
    for event in events:
        if isinstance(event, dict) and event.get("stage"):
            duration = event.get("duration_ms")
            parts.append(f"{event['stage']}={duration}ms" if isinstance(duration, (int, float)) else str(event["stage"]))
    return ", ".join(parts) if parts else "n/a"


def _latency_stats(cases, rows) -> dict:
    import statistics as _stats

    cases_by_id = {case.applicant_id: case for case in cases}
    docs_by_id = {}
    for case in cases:
        for doc in case.documents:
            docs_by_id[doc.doc_id] = (case, doc)
    calls = []
    for row in rows or []:
        if not isinstance(row, dict) or not row.get("applicant_id"):
            continue
        case = cases_by_id.get(str(row["applicant_id"]))
        score = row.get("score") if isinstance(row.get("score"), dict) else None
        if score and isinstance(score.get("latency_s"), (int, float)):
            calls.append(
                {
                    "id": str(row["applicant_id"]),
                    "call": "score",
                    "format": case.resume_format if case else "",
                    "quality": case.resume_quality if case else "",
                    "latency_s": float(score["latency_s"]),
                    "stage_durations": _stage_duration_text(score.get("body") or {}),
                }
            )
        for entry in row.get("verifications") or []:
            if not isinstance(entry, dict) or not isinstance(entry.get("latency_s"), (int, float)):
                continue
            doc_case, doc = docs_by_id.get(str(entry.get("doc_id")), (case, None))
            calls.append(
                {
                    "id": str(entry.get("doc_id") or row["applicant_id"]),
                    "call": "verify",
                    "format": (doc.file_format if doc else "") or "",
                    "quality": (doc.quality_applied if doc else (doc_case.resume_quality if doc_case else "")) or "",
                    "latency_s": float(entry["latency_s"]),
                    "stage_durations": _stage_duration_text(entry.get("body") or {}),
                }
            )
    grouped: dict[str, dict[str, list[float]]] = {}
    for call in calls:
        grouped.setdefault(call["call"], {}).setdefault(call["format"], []).append(call["latency_s"])
    by_call_format: dict[str, dict] = {}
    for call_name, formats in grouped.items():
        by_call_format[call_name] = {}
        for fmt, values in formats.items():
            over = sum(1 for value in values if value > 120)
            by_call_format[call_name][fmt] = {
                "count": len(values),
                "mean": _stats.mean(values) if values else None,
                "median": _stats.median(values) if values else None,
                "p90": _percentile(values, 90),
                "max": max(values) if values else None,
                "over_120": over,
                "share_over_120": over / len(values) if values else None,
            }
    slowest = sorted(calls, key=lambda call: call["latency_s"], reverse=True)[:10]
    return {"by_call_format": by_call_format, "slowest": slowest, "calls": calls}


def _write_csv(path: Path, rows: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(_CSV_FIELDS))
        writer.writeheader()
        for row in rows:
            writer.writerow({field: row.get(field, "") for field in _CSV_FIELDS})


def build_report(
    run_dir: Path,
    data_dir: Path,
    model_path: Path | None = None,
    model_split: str | None = None,
) -> Path:
    """Build report.md, metrics.json, and errors/*.csv for one finished run."""
    run_dir = Path(run_dir)
    data_dir = Path(data_dir)
    rows = _read_rows(run_dir / "responses.jsonl")
    header = next((row for row in rows if row.get("record") == "header"), None)
    if header is None:
        raise ValueError(f"No run header found in {run_dir / 'responses.jsonl'}")
    _check_mixed(rows, header)

    cases, _problems = load_eval_cases(data_dir)
    header_splits = [str(s) for s in header.get("splits") or []]
    if header_splits:
        cases = [case for case in cases if case.split in header_splits]
    rows_by_id = {
        str(row["applicant_id"]): row for row in rows if row.get("applicant_id")
    }
    variant_rows = [row for row in rows if row.get("variant_id")]

    ocr_unavailable = header.get("tesseract_found") is False
    headline_cases = cases
    excluded_resumes: Counter = Counter()
    excluded_documents: Counter = Counter()
    if ocr_unavailable:
        headline_cases = [case for case in cases if case.resume_format == "native_pdf"]
        excluded_resumes = Counter(
            case.resume_format for case in cases if case.resume_format != "native_pdf"
        )
        excluded_documents = Counter(
            doc.file_format
            for case in cases
            for doc in case.documents
            if doc.file_format != "native_pdf"
        )

    sop1 = evaluate_sop1(headline_cases, rows)
    sop2 = evaluate_sop2(headline_cases, rows)
    sop3 = evaluate_sop3(headline_cases, rows)
    sop4_values = evaluate_sop4_values(headline_cases, rows)

    chosen_split = model_split
    if chosen_split is None:
        if any(case.split == "dev" for case in headline_cases):
            chosen_split = "dev"
        elif header.get("splits"):
            chosen_split = str(header["splits"][0])
    model_cases = [case for case in headline_cases if case.split == chosen_split]
    sop4_model = evaluate_sop4_model(model_cases, model_path)

    sop5 = evaluate_sop5(headline_cases, rows)

    profile_source = header.get("profile_source")
    if profile_source not in ("service", "oracle"):
        profile_source = "service"
    if ocr_unavailable:
        doc_cases = [
            replace(
                case,
                documents=tuple(
                    doc for doc in case.documents if doc.file_format == "native_pdf"
                ),
            )
            for case in headline_cases
        ]
    else:
        doc_cases = headline_cases
    documents = evaluate_documents(doc_cases, rows, profile_source=profile_source)
    firm_correct: list[float] = []
    for case in doc_cases:
        row = rows_by_id.get(case.applicant_id) or {}
        verifications = {
            entry.get("doc_id"): entry
            for entry in row.get("verifications") or []
            if isinstance(entry, dict)
        }
        for doc in case.documents:
            if doc.expected_verdict is None or doc.strength != "firm":
                continue
            from training.synthetic.evaluation.sop35 import scorer_ambiguous

            if scorer_ambiguous(doc):
                continue
            entry = verifications.get(doc.doc_id) or {}
            body = entry.get("body") if isinstance(entry.get("body"), dict) else {}
            firm_correct.append(
                1.0 if body.get("verification_status") == doc.expected_verdict else 0.0
            )
    if firm_correct:
        _p, _lo, _hi = bootstrap_ci(
            lambda indices: sum(firm_correct[i] for i in indices) / len(indices),
            len(firm_correct),
        )
        documents["headline_ci"] = [_lo, _hi]
    else:
        documents["headline_ci"] = [None, None]

    variants_result = None
    variants_dir = data_dir / "missing_variants"
    if variants_dir.exists():
        variants, _variant_problems = load_missing_variants(variants_dir)
        if variant_rows:
            variants_result = evaluate_missing_variants(
                variants,
                variant_rows,
                base_cases=cases,
                base_responses=rows,
            )

    metrics = {
        "header": header,
        "sop1": sop1,
        "sop2": sop2,
        "sop3": sop3,
        "sop4_values": sop4_values,
        "sop4_model": sop4_model,
        "sop5": sop5,
        "documents": documents,
        "latency": _latency_stats(headline_cases, rows),
        "missing_variants": variants_result,
        "ocr_excluded": {
            "resumes_by_format": dict(excluded_resumes),
            "documents_by_format": dict(excluded_documents),
        },
    }

    errors_dir = run_dir / "errors"
    _write_errors(errors_dir, headline_cases, rows_by_id, sop1, sop2, sop3, sop4_values, documents)
    (run_dir / "metrics.json").write_text(
        json.dumps(metrics, indent=2, ensure_ascii=False, default=str), encoding="utf-8"
    )
    report_path = run_dir / "report.md"
    report_path.write_text(
        _render_markdown(
            header=header,
            cases=cases,
            headline_cases=headline_cases,
            sop1=sop1,
            sop2=sop2,
            sop3=sop3,
            sop4_values=sop4_values,
            sop4_model=sop4_model,
            model_split=chosen_split,
            sop5=sop5,
            documents=documents,
            variants_result=variants_result,
            ocr_unavailable=ocr_unavailable,
            excluded_resumes=excluded_resumes,
            excluded_documents=excluded_documents,
            rows=rows,
        ),
        encoding="utf-8",
    )
    return report_path


def _error_row(case, expected, got, reason="") -> dict:
    return {
        "id": case.applicant_id if case else "",
        "expected": expected,
        "got": got,
        "file_format": case.resume_format if case else "",
        "quality": case.resume_quality if case else "",
        "layout": case.resume_layout if case else "",
        "reason": reason,
    }


def _write_errors(errors_dir, cases, rows_by_id, sop1, sop2, sop3, sop4_values, documents) -> None:
    cases_by_id = {case.applicant_id: case for case in cases}

    sop1_rows = []
    for case in cases:
        body = _score_body(rows_by_id.get(case.applicant_id))
        expected_labels_set = expected_labels(case)
        expected_processing = (
            "PARTIALLY_PROCESSED" if expected_labels_set else "PROCESSED"
        )
        got_processing = (body or {}).get("processing_status") or "NO_RESULT"
        parse_ok = bool(body and body.get("success") is True and got_processing != "FAILED")
        if not parse_ok or got_processing != expected_processing:
            sop1_rows.append(
                _error_row(
                    case,
                    expected_processing,
                    got_processing,
                    "parse failed" if not parse_ok else "processing status mismatch",
                )
            )

    sop2_rows = []
    for case in cases:
        body = _score_body(rows_by_id.get(case.applicant_id))
        expected = expected_labels(case)
        predicted = _predicted_labels(body)
        for label in sorted(expected | predicted):
            if (label in expected) != (label in predicted):
                sop2_rows.append(
                    _error_row(
                        case,
                        label in expected,
                        label in predicted,
                        f"label {label}",
                    )
                )

    sop3_rows = []
    for stage in ("pre_documents", "post_documents"):
        for case in cases:
            row = rows_by_id.get(case.applicant_id) or {}
            record = row.get("score" if stage == "pre_documents" else "reclassify") or {}
            body = record.get("body") if isinstance(record, dict) else None
            got = (body or {}).get("screening_status") or "NO_RESULT"
            expected = (
                case.gt_outcome_resume_only
                if stage == "pre_documents"
                else case.gt_outcome_with_documents
            )
            if got != expected:
                sop3_rows.append(
                    _error_row(case, expected, got, f"stage {stage} (as constructed)")
                )

    sop4_rows = []
    for case in cases:
        body = _score_body(rows_by_id.get(case.applicant_id))
        # Reuse the values result's per-label blocks at case level via entities:
        # a row is emitted when the case has any fp/fn for a label (recomputed
        # cheaply from the aggregate helper in sop4 through its public result
        # is not per-case, so use entity presence heuristics per label).
        sop4_rows.extend(_sop4_case_errors(case, body))

    sop5_rows = []
    for case in cases:
        row = rows_by_id.get(case.applicant_id) or {}
        body = _score_body(row) or {}
        post = ((row.get("reclassify") or {}).get("body") or {}).get("match_score")
        score = post if isinstance(post, (int, float)) else body.get("match_score")
        level = case.gt_qualification_level
        if isinstance(score, (int, float)) and (
            (level == 3 and score < 75) or (level != 3 and score >= 75)
        ):
            sop5_rows.append(
                _error_row(case, f"level {level}", score, "score band vs qualification level")
            )

    document_rows = []
    for case in cases:
        row = rows_by_id.get(case.applicant_id) or {}
        verifications = {
            entry.get("doc_id"): entry
            for entry in row.get("verifications") or []
            if isinstance(entry, dict)
        }
        for doc in case.documents:
            if doc.expected_verdict is None:
                continue
            entry = verifications.get(doc.doc_id) or {}
            body = entry.get("body") if isinstance(entry.get("body"), dict) else {}
            got = body.get("verification_status") or "NO_RESULT"
            if got != doc.expected_verdict:
                document_rows.append(
                    {
                        "id": doc.doc_id,
                        "expected": doc.expected_verdict,
                        "got": got,
                        "file_format": doc.file_format,
                        "quality": doc.quality_applied,
                        "layout": doc.path.name,
                        "reason": body.get("summary") or "",
                    }
                )

    _write_csv(errors_dir / "sop1.csv", sop1_rows)
    _write_csv(errors_dir / "sop2.csv", sop2_rows)
    _write_csv(errors_dir / "sop3.csv", sop3_rows)
    _write_csv(errors_dir / "sop4.csv", sop4_rows)
    _write_csv(errors_dir / "sop5.csv", sop5_rows)
    _write_csv(errors_dir / "documents.csv", document_rows)


def _sop4_case_errors(case, body) -> list[dict]:
    from training.synthetic.evaluation.sop4 import _match_counts, _true_values

    entities = (body or {}).get("entities") or []
    rows = []
    for label in ("PERSON", "EDUCATION", "JOB_TITLE", "SKILL", "CERTIFICATION"):
        preds = [
            str(entity.get("value"))
            for entity in entities
            if isinstance(entity, dict) and entity.get("label") == label
        ]
        counts = _match_counts(_true_values(case, label), preds)
        fuzzy_tp = counts["exact_tp"] + counts["fuzzy_only_tp"]
        if preds or _true_values(case, label):
            if fuzzy_tp < max(len(preds), len(_true_values(case, label))):
                rows.append(
                    _error_row(
                        case,
                        len(_true_values(case, label)),
                        len(preds),
                        f"label {label} tp={fuzzy_tp}",
                    )
                )
    return rows


def _sop4_overall_ci(cases, rows_by_id) -> tuple[str, str]:
    """Bootstrap CIs for overall micro F1 (exact and fuzzy) over cases."""
    from training.synthetic.evaluation.sop4 import (
        _match_counts,
        _pred_values_by_label,
        _true_values,
    )
    from training.synthetic.evaluation.sop12 import _score_body as _sop12_score_body

    per_case: list[tuple[int, int, int, int, int]] = []
    for case in cases:
        body = _sop12_score_body(rows_by_id.get(case.applicant_id)) or {}
        pred_by_label, _extra = _pred_values_by_label(body.get("entities") or [])
        exact_tp = fuzzy_tp = pred_total = true_total = 0
        for label in ("PERSON", "EDUCATION", "JOB_TITLE", "SKILL", "CERTIFICATION"):
            counts = _match_counts(_true_values(case, label), pred_by_label.get(label, []))
            exact_tp += counts["exact_tp"]
            fuzzy_tp += counts["exact_tp"] + counts["fuzzy_only_tp"]
            pred_total += len(pred_by_label.get(label, []))
            true_total += len(_true_values(case, label))
        per_case.append((exact_tp, fuzzy_tp, pred_total, true_total, len(pred_by_label.get("PERSON", []))))

    def _f1(tp_values, pred_offset):
        def metric(indices):
            tp = sum(tp_values[i] for i in indices)
            pred = sum(per_case[i][2] for i in indices)
            true = sum(per_case[i][3] for i in indices)
            precision = tp / pred if pred else None
            recall = tp / true if true else None
            if precision is None or recall is None or (precision + recall) == 0:
                return None
            return 2 * precision * recall / (precision + recall)

        return metric

    def fmt_ci(metric) -> str:
        _point, low, high = bootstrap_ci(metric, len(per_case), n_boot=200)
        return f"[{_fmt(low)}, {_fmt(high)}]"

    exact_metric = _f1([row[0] for row in per_case], 2)
    fuzzy_metric = _f1([row[1] for row in per_case], 2)
    return fmt_ci(exact_metric), fmt_ci(fuzzy_metric)


def _render_markdown(**kwargs) -> str:
    header = kwargs["header"]
    cases = kwargs["cases"]
    headline_cases = kwargs["headline_cases"]
    sop1 = kwargs["sop1"]
    sop2 = kwargs["sop2"]
    sop3 = kwargs["sop3"]
    sop4_values = kwargs["sop4_values"]
    sop4_model = kwargs["sop4_model"]
    sop5 = kwargs["sop5"]
    documents = kwargs["documents"]
    variants_result = kwargs["variants_result"]
    ocr_unavailable = kwargs["ocr_unavailable"]
    rows = kwargs["rows"]
    rows_by_id = {
        str(row["applicant_id"]): row for row in rows if isinstance(row, dict) and row.get("applicant_id")
    }

    failed_calls: Counter = Counter()
    for row in rows:
        records = []
        if isinstance(row.get("score"), dict):
            records.append(row["score"])
        records.extend(row.get("verifications") or [])
        if isinstance(row.get("reclassify"), dict):
            records.append(row["reclassify"])
        for record in records:
            if isinstance(record, dict) and record.get("error_kind"):
                failed_calls[str(record["error_kind"])] += 1

    per_split = Counter(case.split for case in cases)
    lines: list[str] = ["# Synthetic evaluation report", ""]
    if ocr_unavailable:
        lines.append(
            "> WARNING: OCR was unavailable; scanned and photo results are invalid"
        )
        lines.append("")
    lines += [
        "## Run information",
        "",
        _table(
            ["Field", "Value"],
            [
                ["run_id", header.get("run_id")],
                ["service_url", header.get("service_url")],
                ["transport", header.get("transport")],
                ["service_commit", header.get("service_commit")],
                ["service_fingerprint", header.get("service_fingerprint")],
                ["service_file_count", header.get("service_file_count")],
                ["service_dirty", header.get("service_dirty")],
                ["dictionary_fingerprint", header.get("dictionary_fingerprint")],
                ["profile_source", header.get("profile_source")],
                ["tesseract_found", header.get("tesseract_found")],
                ["tesseract_version", header.get("tesseract_version")],
                ["splits", ", ".join(str(s) for s in header.get("splits") or [])],
                ["started_at", header.get("started_at")],
                [
                    "applicants per split",
                    ", ".join(f"{name}={per_split[name]}" for name in sorted(per_split)),
                ],
                [
                    "failed calls by error_kind",
                    ", ".join(f"{k}={v}" for k, v in sorted(failed_calls.items())) or "none",
                ],
                ["library_versions", json.dumps(header.get("library_versions") or {})],
            ],
        ),
        "",
    ]
    if ocr_unavailable:
        lines += [
            f"OCR unavailable: excluded from headline numbers — resumes by format "
            f"{dict(kwargs['excluded_resumes'])}, documents by format "
            f"{dict(kwargs['excluded_documents'])}.",
            "",
        ]

    # Latency
    latency = _latency_stats(headline_cases, rows)
    lines += ["## Latency", ""]
    latency_rows = []
    for call_name in sorted(latency["by_call_format"]):
        for fmt, block in sorted(latency["by_call_format"][call_name].items()):
            latency_rows.append(
                [
                    call_name,
                    fmt,
                    block["count"],
                    _fmt(block["mean"]),
                    _fmt(block["median"]),
                    _fmt(block["p90"]),
                    _fmt(block["max"]),
                    block["over_120"],
                    _fmt(block["share_over_120"]),
                ]
            )
    lines.append(_table(["Call", "Format", "Count", "Mean (s)", "Median (s)", "p90 (s)", "Max (s)", ">120s", "Share >120s"], latency_rows))
    lines.append("")
    lines.append("The in-process transport has no timeout, so calls over 120 seconds would be failures in a real Laravel install (Laravel timeout for the service).")
    lines.append("")
    lines.append("### Slowest calls")
    lines.append("")
    lines.append(_table(["Id", "Call", "Format", "Quality", "Latency (s)", "Stage durations"], [[c["id"], c["call"], c["format"], c["quality"], _fmt(c["latency_s"]), c["stage_durations"]] for c in latency["slowest"]]))
    lines.append("")

    # SOP 1
    lines += ["## SOP 1 — parse behaviour", ""]
    overall_rows = [
        [name, _rate_text(block)]
        for name, block in sop1["overall"].items()
    ]
    lines.append(_table(["Metric", "Rate (95% CI)"], overall_rows))
    lines.append("")
    for dimension in ("split", "resume_format", "resume_quality", "resume_layout"):
        lines.append(f"### by {dimension}")
        dim_rows = []
        for group_name, blocks in sorted(sop1[dimension].items()):
            for metric, block in blocks.items():
                dim_rows.append([group_name, metric, _rate_text(block)])
        lines.append(_table(["Group", "Metric", "Rate (95% CI)"], dim_rows))
        lines.append("")
    why = sop1.get("why_partially_processed") or {}
    if why:
        lines.append("### Why PARTIALLY_PROCESSED (no expected flags)")
        lines.append(
            _table(
                ["Reason", "Applicants"],
                [[category, count] for category, count in why.items()],
            )
        )
        lines.append("")
    for split_name in sorted({case.split for case in cases}):
        layouts_in_split = sorted({case.resume_layout for case in cases if case.split == split_name})
        if len(layouts_in_split) == 1:
            lines.append(
                f"This run contains only the layout {layouts_in_split[0]}; findings cannot be generalized to other layouts."
            )
            lines.append("")
    lines += [
        "> How to read this: parse success means the service returned a usable profile; no-intervention is measured only on applicants with no expected flags; correct-flag compares PROCESSED vs PARTIALLY_PROCESSED with the answer key (see method document).",
        "",
    ]

    # SOP 2
    lines += ["## SOP 2 — validation flags", ""]
    lines.append("Base resumes only (false alarms for MISSING):")
    lines.append("")
    sop2_rows = []
    for label, block in sop2["applicant_level"].items():
        correct = [
            (label in _expected_label_set(case)) == (label in _predicted_label_set(case, rows_by_id))
            for case in headline_cases
        ]
        low, high = _accuracy_ci(correct)
        sop2_rows.append(
            [
                label,
                _fmt(block["precision"]),
                _fmt(block["recall"]),
                _fmt(block["f1"]),
                f"tp={block['tp']} fp={block['fp']} tn={block['tn']} fn={block['fn']}",
                f"[{_fmt(low)}, {_fmt(high)}]",
            ]
        )
    lines.append(
        _table(
            ["Label", "Precision", "Recall", "F1", "Counts", "Accuracy 95% CI"],
            sop2_rows,
        )
    )
    lines.append("")
    lines.append(
        "The MISSING row above can only show false alarms because the base "
        "resumes contain all three fields (name, email, phone); true MISSING "
        "recall is measured on the variants below."
    )
    lines.append("")
    lines.append("### Skill wordings by written_as (item level)")
    by_written = sop2.get("skill_items_by_written_as") or {}
    if by_written:
        lines.append(
            _table(
                ["Key in_dictionary_now", "Extracted recognized", "Extracted unrecognized", "Not extracted", "Total"],
                [
                    [
                        key_class,
                        by_written["table"][key_class]["extracted_recognized"],
                        by_written["table"][key_class]["extracted_unrecognized"],
                        by_written["table"][key_class]["not_extracted"],
                        by_written["table"][key_class]["total"],
                    ]
                    for key_class in ("true", "false")
                ],
            )
        )
        lines.append("")
        lines.append(
            f"Extraction recall by key class: true={_fmt(by_written['extraction_recall'].get('true'))}, "
            f"false={_fmt(by_written['extraction_recall'].get('false'))}; "
            f"classification accuracy among extracted: {_fmt(by_written.get('classification_accuracy_extracted'))}."
        )
        lines.append("")
    lines.append("### Skill items (canonical-name view, item level)")
    lines.append(
        _table(
            ["Class", "Precision", "Recall", "F1", "tp", "fp", "fn"],
            [
                [
                    name,
                    _fmt(block["precision"]),
                    _fmt(block["recall"]),
                    _fmt(block["f1"]),
                    block["tp"],
                    block["fp"],
                    block["fn"],
                ]
                for name, block in sop2["skill_items"].items()
            ],
        )
    )
    lines.append("")
    gap = sop2["requirement_gap"]
    lines += [
        f"Requirement-gap applicants: {gap['applicants']}; "
        f"PERFECT despite gap: {gap['perfect_despite_gap']}; "
        f"gap visible in validation: {gap['gap_in_validation']}; "
        f"gap visible in score breakdown: {gap['gap_in_score_breakdown']}.",
        "",
        f"Unrecognized-only rejected: {sop2['unrecognized_only_rejected']}. "
        f"Manual-verification escalation: {sop2['manual_escalation']}.",
        "",
    ]
    if variants_result is not None:
        lines += [
            "### MISSING variants only",
            "",
            f"Recall: {_fmt(variants_result['missing_recall'])} "
            f"({variants_result['detected']}/{variants_result['variants']}); "
            f"wrong-extra variants: {variants_result['wrong_extra_variants']}; "
            f"false alarms on base cases: {variants_result['false_alarms']}.",
            "",
        ]
    lines += [
        "> How to read this: applicant-level labels are derived from the service validation output; item-level skill truth comes from skill_labels.jsonl, not the older ground-truth flags.",
        "",
    ]

    # SOP 3
    lines += ["## SOP 3 — screening decisions", ""]
    for view in ("as_constructed", "fair"):
        for stage in ("pre_documents", "post_documents"):
            block = sop3[view][stage]
            lines.append(f"### {view} — {stage}")
            classes_with_support = sum(
                1 for entry in block["per_label"].values() if entry["support"] > 0
            )
            low_support_count = sum(
                1 for entry in block["per_label"].values() if entry.get("low_support")
            )
            lines.append(
                f"n={block['n']}, classes with support={classes_with_support}, "
                f"low-support classes={low_support_count}"
            )
            lines.append(
                f"Accuracy {_fmt(block['accuracy'])} 95% CI "
                f"[{_fmt(block['accuracy_ci'][0])}, {_fmt(block['accuracy_ci'][1])}] "
                f"(n={block['n']}, NO_RESULT={block['no_result']})"
            )
            lines.append("")
            lines.append(_table(["Class", "Precision", "Recall", "F1", "Support", "Predicted"], [
                [
                    label,
                    _fmt(entry["precision"]),
                    _fmt(entry["recall"]),
                    _fmt(entry["f1"]),
                    entry["support"],
                    entry.get("predicted", 0),
                ]
                for label, entry in block["per_label"].items()
            ]))
            for label, entry in block["per_label"].items():
                if entry.get("low_support"):
                    lines.append(f"- {label}: low support: interpret with caution")
            base_rows = []
            for kind, values in block["baselines"].items():
                if kind == "always_most_common":
                    baseline_label = f"always the most common class ({values['class']})"
                else:
                    baseline_label = "always INVALID_CREDENTIAL"
                base_rows.append(
                    [
                        baseline_label,
                        _fmt(values["accuracy"]),
                        _fmt(values["macro_f1"]),
                    ]
                )
            lines.append("")
            lines.append(_table(["Baseline", "Accuracy", "Macro F1"], base_rows))
            if len(base_rows) == 1:
                lines.append(
                    "Most common class is INVALID_CREDENTIAL, so the two baselines coincide; one row shown."
                )
            lines.append("")
    lines.append("Fair-view removals (per split, per reason):")
    for stage_key in ("removed", "removed_post"):
        for split_name, reasons in sorted(sop3["fair"][stage_key].items()):
            lines.append(
                f"- {stage_key} {split_name}: "
                + ", ".join(f"{k}={v}" for k, v in reasons.items())
            )
    lines += [
        "",
        "> How to read this: as-constructed uses the answer key exactly as generated; fair removes applicants whose INVALID_CREDENTIAL expectation rests on malformed-format defects or weak/ambiguous documents. Both views are always shown side by side.",
        "",
    ]

    # SOP 4
    lines += ["## SOP 4 — entity extraction", ""]
    lines.append("### Values (service response)")
    lines.append(
        "Strict = exact normalized match, then fuzzy at 0.85. "
        "Lenient = PERSON by order-insensitive tokens ignoring punctuation, case, "
        "accents and middle initials; EDUCATION matched when either the degree "
        "or the school matches; other labels same as fuzzy."
    )
    lines.append("")
    lines.append(
        _table(
            ["Label", "Mode", "Precision", "Recall", "F1", "tp", "fp", "fn"],
            [
                [
                    label,
                    mode,
                    _fmt(block["precision"]),
                    _fmt(block["recall"]),
                    _fmt(block["f1"]),
                    block["tp"],
                    block["fp"],
                    block["fn"],
                ]
                for label, modes in sop4_values["per_label"].items()
                for mode, block in modes.items()
            ],
        )
    )
    lines.append("")
    if headline_cases:
        exact_ci, fuzzy_ci = _sop4_overall_ci(headline_cases, rows_by_id)
        lines.append(
            f"Overall micro F1 95% CI — exact: {exact_ci}; fuzzy (0.85): {fuzzy_ci}"
        )
        lines.append("")
    lines.append("### Education parts")
    education_parts = sop4_values.get("education_parts") or {}
    if education_parts:
        lines.append(
            _table(
                ["Part", "Mode", "Matched", "Total", "Rate"],
                [
                    [part, mode, education_parts[part][mode]["matched"], education_parts[part][mode]["total"], _fmt(education_parts[part][mode]["rate"])]
                    for part in ("degree", "school", "both", "either")
                    for mode in ("strict", "fuzzy")
                    if part in education_parts
                ],
            )
        )
        lines.append("")
    lines.append("### PERSON breakdown")
    person_breakdown = sop4_values.get("person_breakdown") or {}
    if person_breakdown:
        lines.append(
            _table(
                ["Category", "Applicants"],
                [[category, count] for category, count in person_breakdown["overall"].items()],
            )
        )
        lines.append("")
        label_rate = person_breakdown.get("label_rate") or {}
        lines.append(
            f"Service names containing a field label: {label_rate.get('with_label')}/{label_rate.get('nonempty')} "
            f"(rate {_fmt(label_rate.get('rate'))})."
        )
        lines.append("")
        for dimension, label in (("by_resume_layout", "Layout"), ("by_resume_format", "Format")):
            lines.append(_table([label, "Category", "Applicants"], [[group, category, count] for group, cats in sorted(person_breakdown.get(dimension, {}).items()) for category, count in cats.items()]))
            lines.append("")
    lines.append(f"Extra labels (listed, not scored): {sop4_values.get('extra_labels')}")
    lines.append(f"Traps: {json.dumps(sop4_values.get('traps') or {}, ensure_ascii=False)}")
    lines.append("")
    lines.append("### Model (custom spaCy, recorded text)")
    lines.append(f"Model path: {sop4_model.get('model_path')}")
    lines.append(f"Available: {sop4_model.get('available')}")
    if sop4_model.get("reason"):
        lines.append(f"Reason: {sop4_model['reason']}")
    lines.append(f"Model labels: {', '.join(sop4_model.get('model_labels') or []) or 'n/a'}")
    lines.append(f"Produced labels: {', '.join(sop4_model.get('produced_labels') or []) or 'n/a'}")
    lines.append(f"Model split: {kwargs.get('model_split')}")
    model_rows = []
    for label, modes in (sop4_model.get("per_label") or {}).items():
        for mode, block in modes.items():
            model_rows.append(
                [
                    label,
                    mode,
                    _fmt(block["precision"]),
                    _fmt(block["recall"]),
                    _fmt(block["f1"]),
                    block["tp"],
                    block["fp"],
                    block["fn"],
                ]
            )
    if model_rows:
        lines.append("")
        lines.append(
            _table(
                ["Label", "Mode", "Precision", "Recall", "F1", "tp", "fp", "fn"],
                model_rows,
            )
        )
    lines += [
        "",
        "> How to read this: value-level compares service entity strings with case facts (exact first, then fuzzy at 0.85); model-level compares custom-model spans on recorded text with recorded spans (exact-span and token-overlap). Offsets from the service response are never compared.",
        "",
    ]

    # SOP 5
    lines += ["## SOP 5 — score vs qualification level", ""]
    lines.append(
        "Qualification levels in use: "
        + ", ".join(str(level) for level in sop5["levels_in_use"])
        + " (level 2 has no applicants)"
    )
    lines.append("Scores are shown for levels 0, 1 and 3 in the real data.")
    lines.append("")
    for stage in ("pre_documents", "post_documents"):
        block = sop5[stage]
        spearman_block = block["spearman"]
        lines.append(
            f"- {stage}: Spearman {_fmt(spearman_block['value'])} "
            f"95% CI [{_fmt(spearman_block['ci'][0])}, {_fmt(spearman_block['ci'][1])}]; "
            f"AUC PERFECT vs rest {_fmt(block['auc_perfect_vs_rest'])}"
        )
    lines.append("")
    lines.append(
        _table(
            ["Level", "n", "Mean pre", "Median pre", "Mean post", "Median post"],
            [
                [
                    level,
                    entry["n"],
                    _fmt(entry["mean_pre_score"]),
                    _fmt(entry["median_pre_score"]),
                    _fmt(entry["mean_post_score"]),
                    _fmt(entry["median_post_score"]),
                ]
                for level, entry in sop5["per_level"].items()
            ],
        )
    )
    lines.append("")
    lines.append("Calibration (post-document score bands):")
    lines.append(
        _table(
            ["Band", "n", "Share PERFECT (level 3)"],
            [
                [band["band"], band["n"], _fmt(band["perfect_share"])]
                for band in sop5["post_documents"]["calibration"]
            ],
        )
    )
    lines += [
        "",
        "> How to read this: qualification level is built by rule from generator gaps (see method document); it is not scorer output. Level 2 exists in the rule but has no applicants.",
        "",
    ]

    # Documents
    lines += ["## Documents — verification verdicts", ""]
    lines.append(f"Profile source: {documents['profile_source']}")
    lines.append(
        f"Headline accuracy (firm group): {_fmt(documents['headline_accuracy'])} "
        f"95% CI [{_fmt(documents['headline_ci'][0])}, {_fmt(documents['headline_ci'][1])}] "
        f"(n={documents['headline_n']})"
    )
    lines.append("")
    lines.append(
        _table(
            ["Group", "n", "Correct", "Accuracy"],
            [
                [
                    name,
                    group["n"],
                    group["correct"],
                    _fmt(group["accuracy"]),
                ]
                for name, group in sorted(documents["groups"].items())
            ],
        )
    )
    lines.append("")
    lines.append(f"Unscored unclaimed documents: {documents['unscored_unclaimed']}")
    lines.append(f"Unable reasons: {documents['unable_reasons']}")
    lines.append(
        f"Name-gate false rejections (matched/benign returned UNABLE): "
        f"{documents['name_gate_false_rejections']}"
    )
    lines += [
        "",
        "> How to read this: only the firm-strength group counts toward headline document accuracy; ocr_dependent, scorer_unchecked_field, name_gate_conflict and scorer_ambiguous groups are listed with their own counts and never counted as service errors in the headline.",
        "",
    ]

    lines += [
        "## What this does not prove",
        "",
        "- Results come from synthetic, fictional data and are not a substitute for real resumes.",
        "- The test split has few applicants (60 total), so test-split intervals are wide.",
        "- One writer wrote most of the wording library; wording variety is limited.",
        "- The answer key is built by rule from the generator's own profiles, not independent human judgment.",
        "- HEIC and OCR results depend on the installed Tesseract.",
        "",
    ]
    return "\n".join(lines)


def _expected_label_set(case):
    from training.synthetic.evaluation.sop12 import expected_labels

    return expected_labels(case)


def _predicted_label_set(case, rows_by_id) -> set[str]:
    from training.synthetic.evaluation.sop12 import _predicted_labels, _score_body

    return _predicted_labels(_score_body(rows_by_id.get(case.applicant_id)))
