"""Tests for pure evaluation metric functions (hand-computed expectations)."""
from __future__ import annotations

import math

import numpy as np
import pytest

from training.synthetic.evaluation.metrics import (
    auc_binary,
    binary_report,
    bootstrap_ci,
    classification_report,
    confusion_matrix,
    fuzzy_match,
    macro_over_labels,
    normalize_value,
    set_prf,
    spearman,
)


def test_three_class_confusion_and_report():
    y_true = ["A", "A", "A", "B", "B", "C"]
    y_pred = ["A", "A", "B", "B", "C", "C"]
    labels = ["A", "B", "C"]
    matrix = confusion_matrix(y_true, y_pred, labels)
    assert matrix == {
        "A": {"A": 2, "B": 1, "C": 0},
        "B": {"A": 0, "B": 1, "C": 1},
        "C": {"A": 0, "B": 0, "C": 1},
    }
    report = classification_report(y_true, y_pred, labels)
    assert report["accuracy"] == pytest.approx(4 / 6)
    per = report["per_label"]
    assert per["A"]["precision"] == pytest.approx(1.0)
    assert per["A"]["recall"] == pytest.approx(2 / 3)
    assert per["A"]["f1"] == pytest.approx(0.8)
    assert per["A"]["support"] == 3
    assert per["B"]["precision"] == pytest.approx(0.5)
    assert per["B"]["recall"] == pytest.approx(0.5)
    assert per["B"]["f1"] == pytest.approx(0.5)
    assert per["C"]["precision"] == pytest.approx(0.5)
    assert per["C"]["recall"] == pytest.approx(1.0)
    assert per["C"]["f1"] == pytest.approx(2 / 3)
    assert report["macro_f1"] == pytest.approx((0.8 + 0.5 + 2 / 3) / 3)
    assert report["weighted_f1"] == pytest.approx((0.8 * 3 + 0.5 * 2 + (2 / 3) * 1) / 6)


def test_binary_report_known_counts():
    report = binary_report(
        [True, True, False, False, True], [True, False, False, True, False]
    )
    assert (report["tp"], report["fp"], report["tn"], report["fn"]) == (1, 1, 1, 2)
    assert report["accuracy"] == pytest.approx(0.4)
    assert report["precision"] == pytest.approx(0.5)
    assert report["recall"] == pytest.approx(1 / 3)
    assert report["f1"] == pytest.approx(0.4)


def test_binary_no_positives_returns_none_not_nan():
    report = binary_report([False, False], [False, False])
    assert report["precision"] is None
    assert report["recall"] is None
    assert report["f1"] is None
    assert report["accuracy"] == 1.0


def test_set_prf_micro_counts():
    result = set_prf([{"a", "b"}, {"c"}], [{"a"}, {"c", "d"}])
    assert result["precision"] == pytest.approx(2 / 3)
    assert result["recall"] == pytest.approx(2 / 3)
    assert result["f1"] == pytest.approx(2 / 3)


def test_set_prf_with_fuzzy_matcher():
    result = set_prf([{"Housekeeping"}], [{"housekeeping"}], match=fuzzy_match)
    assert result["precision"] == 1.0
    assert result["recall"] == 1.0
    assert result["f1"] == 1.0


def test_spearman_with_ties_and_constant_input():
    value = spearman([1, 2, 2, 4], [1, 2, 3, 4])
    assert value == pytest.approx(4.5 / math.sqrt(22.5))
    assert spearman([1, 1, 1], [1, 2, 3]) is None
    assert spearman([1], [2]) is None


def test_auc_binary_with_ties_and_single_class():
    assert auc_binary([0.1, 0.4, 0.35, 0.8], [0, 0, 1, 1]) == pytest.approx(0.75)
    assert auc_binary([0.5, 0.5, 0.5], [0, 1, 1]) == pytest.approx(0.5)
    assert auc_binary([0.1, 0.9], [1, 1]) is None


def test_bootstrap_ci_deterministic_and_narrows():
    values10 = np.array([1, 1, 0] * 3 + [1])
    values1000 = np.tile(np.array([1, 1, 0]), 334)[:1000]

    def make_metric(values):
        return lambda idx: float(np.mean(values[idx]))

    point1, low1, high1 = bootstrap_ci(make_metric(values10), 10, n_boot=200, seed=7)
    again = bootstrap_ci(make_metric(values10), 10, n_boot=200, seed=7)
    assert (point1, low1, high1) == again
    assert low1 <= point1 <= high1
    point2, low2, high2 = bootstrap_ci(make_metric(values1000), 1000, n_boot=200, seed=7)
    assert (high2 - low2) < (high1 - low1)


def test_normalize_value_and_fuzzy_match():
    assert normalize_value("  MARÍA   Dela Cruz. ") == "maría dela cruz"
    assert normalize_value("Hello,  WORLD!") == "hello, world"
    assert fuzzy_match("Housekeeping", "housekeeping")
    assert fuzzy_match("Houskeeping", "Housekeeping")
    assert not fuzzy_match("Cooking", "Housekeeping")


def test_macro_over_labels_skips_none_and_counts_them():
    mean, missing = macro_over_labels(
        {"A": {"f1": 0.8}, "B": {"f1": None}, "C": {"f1": 0.4}}
    )
    assert mean == pytest.approx(0.6)
    assert missing == 1
    mean_none, missing_none = macro_over_labels({"A": {"f1": None}})
    assert mean_none is None
    assert missing_none == 1
