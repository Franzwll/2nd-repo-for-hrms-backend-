"""Tests for the AI wording builder (fake pool, no network)."""
import json

import pytest

from training.synthetic import build_doc_wording as builder
from training.synthetic.documents.wording import SCRIPT_TEMPLATES, WordingTemplate, load_library
from training.synthetic.documents.wording_ai import (
    build_library,
    build_prompt,
    parse_templates,
)
from training.synthetic.failover import Completion
from training.synthetic.providers import ProviderError

COE_CELL = ("coe", "english", "formal")


def _script(kind: str) -> WordingTemplate:
    return next(template for template in SCRIPT_TEMPLATES if template.kind == kind)


def _reply(paragraphs, closing="Thank you for your time."):
    return json.dumps({"templates": [{"paragraphs": list(paragraphs), "closing": closing}]})


class FakePool:
    def __init__(self, replies):
        self.replies = list(replies)
        self.calls = []

    def complete(self, system, user):
        self.calls.append((system, user))
        item = self.replies.pop(0)
        if isinstance(item, Exception):
            raise item
        return Completion(provider="fakeprov", model="fake-model", text=item)


def test_prompt_contains_placeholders_and_no_fact_values():
    system, user = build_prompt("coe", "english", "formal", 4)
    combined = system + "\n" + user
    for placeholder in (
        "{NAME}",
        "{EMPLOYER}",
        "{TITLE}",
        "{START}",
        "{END}",
        "{ISSUE_DATE}",
        "{SIGNATORY}",
        "{SIGNATORY_TITLE}",
    ):
        assert placeholder in combined
    assert "coe" in combined
    assert "formal" in combined
    assert "english" in combined
    assert "Maria" not in combined
    assert "Azure Palm" not in combined
    assert "personal data" in combined.lower()


def test_parse_accepts_fenced_json_and_rejects_prose():
    payload = _reply(_script("coe").paragraphs)
    fenced = f"```json\n{payload}\n```"
    parsed = parse_templates(fenced)
    assert parsed[0]["paragraphs"] == list(_script("coe").paragraphs)
    assert parse_templates(payload)[0]["closing"] == "Thank you for your time."
    with pytest.raises(ValueError):
        parse_templates("Here are your templates, enjoy!")


def test_invalid_templates_are_dropped_with_reasons_and_valid_ones_are_appended_with_source(tmp_path):
    library_path = tmp_path / "doc_wording.jsonl"
    script = _script("coe")
    invalid = tuple(p.replace("{END}", "the stated end") for p in script.paragraphs)
    valid_reply = _reply(script.paragraphs, script.closing)
    reply = json.dumps(
        {
            "templates": [
                {"paragraphs": list(invalid), "closing": script.closing},
                {"paragraphs": list(script.paragraphs), "closing": script.closing},
            ]
        }
    )
    lines: list[str] = []
    summary = build_library(
        FakePool([reply]),
        library_path,
        target_per_cell=1,
        per_call=4,
        out=lines.append,
        cells=[COE_CELL],
    )
    assert summary.accepted == 1
    assert summary.rejected == 1
    assert any("rejected" in line and "missing_placeholder:END" in line for line in lines)
    loaded = load_library(library_path)
    assert len(loaded) == 1
    assert loaded[0].source == "ai:fakeprov/fake-model"
    assert loaded[0].paragraphs == script.paragraphs


def test_resume_skips_cells_at_target(tmp_path):
    library_path = tmp_path / "doc_wording.jsonl"
    script = _script("coe")
    existing = WordingTemplate(
        id="ai-existing",
        kind="coe",
        language_mix="english",
        tone="formal",
        paragraphs=script.paragraphs,
        closing=script.closing,
        source="ai:provA/model-a",
    )
    builder.append_template(library_path, existing)
    pool = FakePool([])
    summary = build_library(pool, library_path, target_per_cell=1, cells=[COE_CELL])
    assert summary.accepted == 0
    assert pool.calls == []


def test_cell_gives_up_after_three_rounds(tmp_path):
    script = _script("coe")
    invalid = tuple(p.replace("{END}", "the stated end") for p in script.paragraphs)
    pool = FakePool([_reply(invalid, script.closing)] * 3)
    summary = build_library(
        pool,
        tmp_path / "doc_wording.jsonl",
        target_per_cell=3,
        per_call=4,
        out=lambda message: None,
        cells=[COE_CELL],
    )
    assert summary.accepted == 0
    assert summary.rejected == 3
    assert len(pool.calls) == 3


def test_provider_errors_do_not_count_as_rejections_and_five_in_a_row_stop_the_run(tmp_path):
    script = _script("coe")
    valid_reply = _reply(script.paragraphs, script.closing)
    pool = FakePool([ProviderError("boom"), ProviderError("boom"), valid_reply])
    summary = build_library(
        pool,
        tmp_path / "mixed.jsonl",
        target_per_cell=1,
        out=lambda message: None,
        cells=[COE_CELL],
    )
    assert summary.errors == 2
    assert summary.rejected == 0
    assert summary.accepted == 1
    assert summary.stopped_early is False

    failing = FakePool([ProviderError("boom")] * 5)
    stopped = build_library(
        failing,
        tmp_path / "failing.jsonl",
        target_per_cell=1,
        out=lambda message: None,
        cells=[COE_CELL],
    )
    assert stopped.errors == 5
    assert stopped.rejected == 0
    assert stopped.stopped_early is True
    assert len(failing.calls) == 5


def test_no_ai_writes_only_script_templates_and_needs_no_providers(tmp_path, monkeypatch):
    def forbidden(*args, **kwargs):
        raise AssertionError("providers must not be loaded in --no-ai mode")

    monkeypatch.setattr(builder, "load_providers", forbidden)
    monkeypatch.setattr(builder, "ProviderPool", forbidden)
    library_path = tmp_path / "doc_wording.jsonl"
    assert builder.main(["--no-ai", "--library", str(library_path)]) == 0
    loaded = load_library(library_path)
    assert len(loaded) == len(SCRIPT_TEMPLATES)
    assert all(template.source == "script" for template in loaded)
    assert {template.kind for template in loaded} == {"coe", "diploma", "tor", "credential"}


def test_prompt_language_and_greeting_rules():
    fil_system, fil_user = build_prompt("diploma", "filipino_english", "formal", 4)
    fil_text = (fil_system + "\n" + fil_user).lower()
    assert "at least four" in fil_text
    assert "tagalog function words" in fil_text
    assert "ang liham na ito ay nagpapatunay ng trabaho sa opisina" in fil_text
    assert "never start with a greeting" in fil_text

    eng_system, eng_user = build_prompt("tor", "english", "formal", 4)
    eng_text = (eng_system + "\n" + eng_user).lower()
    assert "plain english only" in eng_text
    assert "never start with a greeting" in eng_text

    cred_system, cred_user = build_prompt("credential", "english", "warm", 4)
    assert "never start with a greeting" in (cred_system + cred_user).lower()


def test_build_library_counts_only_currently_valid_templates_toward_target(tmp_path):
    from training.synthetic.documents.wording import append_template

    library_path = tmp_path / "doc_wording.jsonl"
    script = _script("diploma")
    bad = WordingTemplate(
        id="ai-bad-existing",
        kind="diploma",
        language_mix="english",
        tone="formal",
        paragraphs=(f"Dear {{NAME}}, {script.paragraphs[0]}", script.paragraphs[1]),
        closing=script.closing,
        source="ai:other/model",
    )
    append_template(library_path, bad)
    valid = next(t for t in SCRIPT_TEMPLATES if t.id == "script-diploma-07")
    pool = FakePool([_reply(valid.paragraphs, valid.closing)])
    summary = build_library(
        pool,
        library_path,
        target_per_cell=1,
        out=lambda message: None,
        cells=[("diploma", "english", "formal")],
    )
    assert summary.accepted == 1
    assert len(pool.calls) == 1


def test_never_reads_or_writes_provider_state_when_no_ai(tmp_path, monkeypatch):
    def forbidden(*args, **kwargs):
        raise AssertionError("provider pool must not be built in --no-ai mode")

    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr(builder, "ProviderPool", forbidden)
    monkeypatch.setattr(builder, "load_providers", forbidden)
    library_path = tmp_path / "doc_wording.jsonl"
    assert builder.main(["--no-ai", "--library", str(library_path)]) == 0
    assert not (tmp_path / "data" / "synthetic" / "provider_state.json").exists()
