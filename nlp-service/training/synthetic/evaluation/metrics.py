"""Pure metric functions for the evaluation harness (NumPy only)."""
from __future__ import annotations

from collections.abc import Callable, Sequence
from difflib import SequenceMatcher
import re
import string
import unicodedata

import numpy as np


def confusion_matrix(y_true, y_pred, labels) -> dict:
    """Return counts[true][pred] over the given labels."""
    labels = list(labels)
    counts = {true_label: {pred_label: 0 for pred_label in labels} for true_label in labels}
    for true_value, pred_value in zip(y_true, y_pred, strict=True):
        if true_value in counts and pred_value in counts[true_value]:
            counts[true_value][pred_value] += 1
    return counts


def _prf(tp: int, fp: int, fn: int) -> tuple[float | None, float | None, float | None]:
    precision = tp / (tp + fp) if (tp + fp) > 0 else None
    recall = tp / (tp + fn) if (tp + fn) > 0 else None
    if precision is None or recall is None or (precision + recall) == 0:
        f1 = None
    else:
        f1 = 2 * precision * recall / (precision + recall)
    return precision, recall, f1


def classification_report(y_true, y_pred, labels) -> dict:
    """Accuracy and per-label precision/recall/F1/support with macro/weighted F1."""
    labels = list(labels)
    y_true = list(y_true)
    y_pred = list(y_pred)
    matrix = confusion_matrix(y_true, y_pred, labels)
    correct = sum(matrix[label][label] for label in labels)
    accuracy = correct / len(y_true) if y_true else None

    per_label: dict = {}
    for label in labels:
        tp = matrix[label][label]
        fp = sum(matrix[other][label] for other in labels if other != label)
        fn = sum(matrix[label][other] for other in labels if other != label)
        precision, recall, f1 = _prf(tp, fp, fn)
        per_label[label] = {
            "precision": precision,
            "recall": recall,
            "f1": f1,
            "support": sum(matrix[label].values()),
        }

    macro_f1, _missing = macro_over_labels(per_label)
    weighted_total = sum(
        entry["support"] for entry in per_label.values() if entry["f1"] is not None
    )
    weighted_f1 = (
        sum(entry["f1"] * entry["support"] for entry in per_label.values() if entry["f1"] is not None)
        / weighted_total
        if weighted_total
        else None
    )
    return {
        "accuracy": accuracy,
        "per_label": per_label,
        "macro_f1": macro_f1,
        "weighted_f1": weighted_f1,
    }


def macro_over_labels(per_label: dict) -> tuple[float | None, int]:
    """Unweighted mean of non-None F1 values, plus the count of None labels."""
    values: list[float] = []
    missing = 0
    for entry in per_label.values():
        f1 = entry.get("f1") if isinstance(entry, dict) else entry
        if f1 is None:
            missing += 1
        else:
            values.append(float(f1))
    return (sum(values) / len(values) if values else None, missing)


def binary_report(y_true: Sequence[bool], y_pred: Sequence[bool]) -> dict:
    """Accuracy/precision/recall/F1 and tp/fp/tn/fn for boolean labels."""
    tp = fp = tn = fn = 0
    total = 0
    for true_value, pred_value in zip(y_true, y_pred, strict=True):
        total += 1
        if true_value and pred_value:
            tp += 1
        elif not true_value and pred_value:
            fp += 1
        elif not true_value and not pred_value:
            tn += 1
        else:
            fn += 1
    precision, recall, f1 = _prf(tp, fp, fn)
    return {
        "accuracy": (tp + tn) / total if total else None,
        "precision": precision,
        "recall": recall,
        "f1": f1,
        "tp": tp,
        "fp": fp,
        "tn": tn,
        "fn": fn,
    }


def set_prf(true_sets, pred_sets, match=None) -> dict:
    """Micro precision/recall/F1 over per-applicant item sets."""
    matcher = match if match is not None else (lambda a, b: a == b)
    tp = fp = fn = 0
    for true_set, pred_set in zip(true_sets, pred_sets, strict=True):
        true_items = sorted((str(item) for item in true_set), key=str)
        pred_items = sorted((str(item) for item in pred_set), key=str)
        remaining = list(true_items)
        matched = 0
        for pred_item in pred_items:
            for index, true_item in enumerate(remaining):
                if matcher(true_item, pred_item):
                    remaining.pop(index)
                    matched += 1
                    break
        tp += matched
        fp += len(pred_items) - matched
        fn += len(remaining)
    precision, recall, f1 = _prf(tp, fp, fn)
    return {"precision": precision, "recall": recall, "f1": f1, "tp": tp, "fp": fp, "fn": fn}


def _average_ranks(values: Sequence[float]) -> np.ndarray:
    values = np.asarray(values, dtype=float)
    order = np.argsort(values, kind="mergesort")
    ranks = np.empty(len(values), dtype=float)
    index = 0
    while index < len(order):
        end = index
        while end + 1 < len(order) and values[order[end + 1]] == values[order[index]]:
            end += 1
        average = (index + end) / 2.0 + 1.0
        ranks[order[index : end + 1]] = average
        index = end + 1
    return ranks


def spearman(x, y) -> float | None:
    """Tie-aware Spearman correlation, or None for constant/short input."""
    x_values = np.asarray(list(x), dtype=float)
    y_values = np.asarray(list(y), dtype=float)
    if len(x_values) != len(y_values) or len(x_values) < 2:
        return None
    if np.all(x_values == x_values[0]) or np.all(y_values == y_values[0]):
        return None
    x_ranks = _average_ranks(x_values)
    y_ranks = _average_ranks(y_values)
    x_centered = x_ranks - x_ranks.mean()
    y_centered = y_ranks - y_ranks.mean()
    denominator = float(np.sqrt(np.sum(x_centered**2) * np.sum(y_centered**2)))
    if denominator == 0:
        return None
    return float(np.sum(x_centered * y_centered) / denominator)


def auc_binary(scores, labels) -> float | None:
    """Mann-Whitney AUC with tie-aware average ranks."""
    scores = np.asarray(list(scores), dtype=float)
    labels = np.asarray(list(labels))
    positive = labels.astype(bool)
    n_pos = int(np.sum(positive))
    n_neg = int(len(labels) - n_pos)
    if n_pos == 0 or n_neg == 0:
        return None
    ranks = _average_ranks(scores)
    rank_sum_pos = float(np.sum(ranks[positive]))
    return (rank_sum_pos - n_pos * (n_pos + 1) / 2.0) / (n_pos * n_neg)


def bootstrap_ci(
    metric_fn: Callable[[np.ndarray], float | None],
    n_items: int,
    n_boot: int = 1000,
    seed: int = 20261201,
    alpha: float = 0.05,
) -> tuple[float | None, float | None, float | None]:
    """Applicant-level bootstrap CI: (point, low, high) percentile interval."""
    if n_items <= 0:
        return (None, None, None)
    indices = np.arange(n_items)
    point = metric_fn(indices)
    rng = np.random.default_rng(seed)
    values: list[float] = []
    for _ in range(n_boot):
        resampled = rng.integers(0, n_items, size=n_items)
        value = metric_fn(resampled)
        if value is not None and not (isinstance(value, float) and np.isnan(value)):
            values.append(float(value))
    if not values:
        return (point, None, None)
    low, high = np.percentile(
        values, [100 * alpha / 2, 100 * (1 - alpha / 2)]
    )
    return (point, float(low), float(high))


def normalize_value(text: str) -> str:
    """NFC, casefold, collapse whitespace, strip punctuation at the ends."""
    normalized = unicodedata.normalize("NFC", str(text)).casefold()
    normalized = re.sub(r"\s+", " ", normalized).strip()
    normalized = normalized.strip(string.punctuation)
    return unicodedata.normalize("NFC", normalized).strip()


def fuzzy_match(a: str, b: str, threshold: float = 0.85) -> bool:
    """True when normalized values have SequenceMatcher ratio >= threshold."""
    return (
        SequenceMatcher(None, normalize_value(a), normalize_value(b)).ratio()
        >= threshold
    )
