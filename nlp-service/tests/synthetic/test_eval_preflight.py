"""Tests for the evaluate preflight checks (fakes injected per check)."""
from __future__ import annotations

import collections
import sys
from pathlib import Path

import pytest

from tests.synthetic.test_eval_runner import _cli_fixture
from training.synthetic.evaluation.runner import run_preflight

Usage = collections.namedtuple("Usage", ["total", "used", "free"])


class FakeHealthClient:
    def __init__(self, fail=False):
        self.fail = fail

    def health(self):
        if self.fail:
            raise RuntimeError("connection refused")
        return {"status": "ok"}


def _run(tmp_path, **overrides):
    data_dir = _cli_fixture(tmp_path)
    kwargs = {
        "client": FakeHealthClient(),
        "tesseract_exe": Path(sys.executable),
        "model_loader": lambda: ["PERSON", "SKILL"],
        "current_fingerprint": "fp123",
        "disk_usage_fn": lambda path: Usage(10**12, 0, 5_000_000_000),
    }
    kwargs.update(overrides)
    return run_preflight("http://testserver", data_dir, **kwargs)


def test_preflight_all_checks_pass(tmp_path):
    lines, ok = _run(tmp_path)
    assert ok is True
    assert all(line.startswith("PASS") for line in lines)
    assert any("Python" in line for line in lines if "tesseract" in line)


def test_preflight_health_failure_is_fail_line(tmp_path):
    lines, ok = _run(tmp_path, client=FakeHealthClient(fail=True))
    assert ok is False
    assert any(line.startswith("FAIL health") for line in lines)


def test_preflight_missing_tesseract_is_fail_line(tmp_path):
    lines, ok = _run(tmp_path, tesseract_exe=Path("/nonexistent/tesseract"))
    assert ok is False
    assert any(line.startswith("FAIL tesseract") for line in lines)


def test_preflight_model_failure_is_fail_line(tmp_path):
    def boom():
        raise RuntimeError("no model")

    lines, ok = _run(tmp_path, model_loader=boom)
    assert ok is False
    assert any(line.startswith("FAIL model") for line in lines)


def test_preflight_fingerprint_mismatch_is_fail_line(tmp_path):
    lines, ok = _run(tmp_path, current_fingerprint="different")
    assert ok is False
    assert any(line.startswith("FAIL dictionary") for line in lines)


def test_preflight_low_disk_is_fail_line(tmp_path):
    lines, ok = _run(
        tmp_path, disk_usage_fn=lambda path: Usage(10**12, 0, 1_000_000_000)
    )
    assert ok is False
    assert any(line.startswith("FAIL disk") for line in lines)
