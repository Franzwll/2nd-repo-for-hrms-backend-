"""Tests for the supporting-document wording library."""
import hashlib
from pathlib import Path

import pytest

from training.synthetic.documents.wording import (
    FORBIDDEN_PHRASES,
    PLACEHOLDERS,
    SCRIPT_TEMPLATES,
    NoTemplate,
    WordingTemplate,
    append_template,
    choose_held_out_writer,
    eligible,
    eligible_with_level,
    fill,
    load_library,
    template_split,
    validate_template,
)

EXAMPLE_FACTS = {
    "NAME": "Maria Santos Dela Cruz",
    "EMPLOYER": "Azure Palm Suites",
    "TITLE": "Front Desk Receptionist",
    "START": "Mar 2022",
    "END": "May 2024",
    "DEGREE": "BS in Hospitality Management",
    "SCHOOL": "Bayview Institute of Hospitality",
    "START_YEAR": "2018",
    "END_YEAR": "2022",
    "CERTIFICATION": "Housekeeping NC II",
    "ISSUER": "Laguna Facilities Skills Center",
    "YEAR": "2021",
    "ISSUE_DATE": "2024-06-01",
    "SIGNATORY": "Dahlia Escaño",
    "SIGNATORY_TITLE": "Human Resources Manager",
}


def _script(kind: str) -> WordingTemplate:
    return next(template for template in SCRIPT_TEMPLATES if template.kind == kind)


def test_valid_template_passes_for_each_kind():
    for kind in PLACEHOLDERS:
        template = _script(kind)
        assert validate_template(kind, template.paragraphs, template.closing) == []


def test_missing_required_placeholder_reason():
    template = _script("coe")
    paragraphs = tuple(
        paragraph.replace("{END}", "the stated end")
        for paragraph in template.paragraphs
    )
    reasons = validate_template("coe", paragraphs, template.closing)
    assert "missing_placeholder:END" in reasons


def test_unknown_placeholder_reason():
    template = _script("coe")
    paragraphs = (f"{template.paragraphs[0]} Also {{UNKNOWN}}.",) + template.paragraphs[1:]
    reasons = validate_template("coe", paragraphs, template.closing)
    assert "unknown_placeholder:UNKNOWN" in reasons


def test_placeholder_used_three_times_reason():
    template = _script("coe")
    paragraphs = (f"{{NAME}} and {{NAME}} and {{NAME}} for this record.",) + template.paragraphs[1:]
    reasons = validate_template("coe", paragraphs, template.closing)
    assert "placeholder_too_many:NAME" in reasons


def test_digit_reason():
    template = _script("coe")
    paragraphs = (f"Record 42 for {template.paragraphs[0]}",) + template.paragraphs[1:]
    reasons = validate_template("coe", paragraphs, template.closing)
    assert "digit_outside_placeholder" in reasons


def test_capitalized_name_reason():
    template = _script("coe")
    paragraphs = (f"This note names Maria clearly. {template.paragraphs[0]}",) + template.paragraphs[1:]
    reasons = validate_template("coe", paragraphs, template.closing)
    assert "capitalized_word:Maria" in reasons


def test_email_reason():
    template = _script("coe")
    paragraphs = (f"Contact maria@example.com after reading. {template.paragraphs[0]}",) + template.paragraphs[1:]
    reasons = validate_template("coe", paragraphs, template.closing)
    assert "email_or_url" in reasons


def test_forbidden_phrase_reason():
    template = _script("diploma")
    paragraphs = ("Republic of the Philippines honors this record. ",) + template.paragraphs
    reasons = validate_template("diploma", paragraphs, template.closing)
    assert "forbidden_phrase:republic of the philippines" in reasons


def test_gendered_pronoun_reason():
    template = _script("coe")
    paragraphs = (f"She handled the stated duties well. {template.paragraphs[0]}",) + template.paragraphs[1:]
    reasons = validate_template("coe", paragraphs, template.closing)
    assert "gendered_pronoun:she" in reasons


def test_too_short_reason():
    reasons = validate_template("coe", ("Too short.",), "")
    assert "paragraphs_too_short" in reasons


def test_too_long_reason():
    long_paragraph = "This record statement " + ("fills space for the named holder. " * 40) + "{NAME} {EMPLOYER} {TITLE} {START} {END}"
    reasons = validate_template("coe", (long_paragraph,), "")
    assert "paragraphs_too_long" in reasons


def test_near_duplicate_reason():
    template = _script("coe")
    paragraphs = tuple(paragraph.replace("worked", "served") for paragraph in template.paragraphs)
    reasons = validate_template("coe", paragraphs, template.closing)
    assert any(reason.startswith("near_duplicate:") for reason in reasons)


def test_all_script_templates_validate_and_cover_all_tones_and_mixes_for_each_kind():
    assert len(SCRIPT_TEMPLATES) >= 32
    for kind in PLACEHOLDERS:
        templates = [template for template in SCRIPT_TEMPLATES if template.kind == kind]
        assert len(templates) >= 8
        assert {template.tone for template in templates} == {"formal", "warm", "terse"}
        assert {template.language_mix for template in templates} == {
            "english",
            "filipino_english",
        }
        for template in templates:
            assert template.source == "script"
            assert validate_template(kind, template.paragraphs, template.closing) == []


def test_fill_replaces_every_placeholder_and_leaves_no_braces():
    for kind in ("coe", "diploma", "tor", "credential"):
        filled_paragraphs, closing = fill(_script(kind), EXAMPLE_FACTS)
        assert all("{" not in paragraph and "}" not in paragraph for paragraph in filled_paragraphs)
        assert "{" not in closing and "}" not in closing


def test_fill_does_not_interpret_braces_inside_facts():
    template = _script("coe")
    facts = EXAMPLE_FACTS | {"EMPLOYER": "A {B} Inc."}
    filled_paragraphs, _ = fill(template, facts)
    assert any("A {B} Inc." in paragraph for paragraph in filled_paragraphs)


def _template(
    template_id: str,
    source: str,
    tone: str = "formal",
    kind: str = "coe",
    language_mix: str = "english",
) -> WordingTemplate:
    return WordingTemplate(
        id=template_id,
        kind=kind,
        language_mix=language_mix,
        tone=tone,
        paragraphs=("This letter confirms the record.",),
        closing="",
        source=source,
    )


def _id_for_split(split: str, prefix: str) -> str:
    for index in range(10000):
        candidate = f"{prefix}-{index}"
        bucket = int(hashlib.sha1(candidate.encode("utf-8")).hexdigest(), 16) % 10
        assigned = "train" if bucket <= 6 else "dev" if bucket == 7 else "test"
        if assigned == split:
            return candidate
    raise AssertionError(split)


def _at_split(split: str, tag: str, source: str = "script", **kwargs) -> WordingTemplate:
    return _template(_id_for_split(split, tag), source, **kwargs)


def test_template_split_matches_sha1_buckets():
    for template_id in ("script-coe-01", "ai-tor-022", "anything-else"):
        bucket = int(hashlib.sha1(template_id.encode("utf-8")).hexdigest(), 16) % 10
        expected = "train" if bucket <= 6 else "dev" if bucket == 7 else "test"
        assert template_split(template_id) == expected


def test_test_split_never_shares_ids_with_train_or_dev():
    library = [
        _at_split("train", "share-train"),
        _at_split("dev", "share-dev"),
        _at_split("test", "share-test"),
    ]
    train_ids = {t.id for t in eligible(library, "coe", "english", "formal", "train", None)}
    dev_ids = {t.id for t in eligible(library, "coe", "english", "formal", "dev", None)}
    test_ids = {t.id for t in eligible(library, "coe", "english", "formal", "test", None)}
    assert test_ids.isdisjoint(train_ids)
    assert test_ids.isdisjoint(dev_ids)


def test_template_split_assignment_unchanged_when_template_appended():
    original = _at_split("train", "stable-a")
    before = template_split(original.id)
    library = [original, _at_split("train", "stable-b")]
    assert template_split(original.id) == before
    assert [t.id for t in library if template_split(t.id) == "train"] == [
        t.id for t in library
    ]


def test_eligible_fallback_levels():
    exact = [_at_split("train", "level-exact")]
    templates, level = eligible_with_level(exact, "coe", "english", "formal", "train", None)
    assert (templates, level) == (exact, "exact")

    any_tone = [_at_split("train", "level-tone", tone="warm")]
    templates, level = eligible_with_level(any_tone, "coe", "english", "formal", "train", None)
    assert (templates, level) == (any_tone, "any_tone")

    any_mix = [
        _at_split("train", "level-mix", tone="warm", language_mix="filipino_english")
    ]
    templates, level = eligible_with_level(any_mix, "coe", "english", "formal", "train", None)
    assert (templates, level) == (any_mix, "any_mix")


def test_dev_borrows_train_only_when_dev_pool_empty():
    train_exact = _at_split("train", "borrow-train")
    templates, level = eligible_with_level(
        [train_exact], "coe", "english", "formal", "dev", None
    )
    assert (templates, level) == ([train_exact], "exact")

    dev_any_mix = _at_split(
        "dev", "borrow-dev", tone="warm", language_mix="filipino_english"
    )
    templates, level = eligible_with_level(
        [train_exact, dev_any_mix], "coe", "english", "formal", "dev", None
    )
    assert (templates, level) == ([dev_any_mix], "any_mix")


def test_test_pool_empty_at_every_level_raises_no_template():
    library = [_at_split("train", "only-train")]
    with pytest.raises(NoTemplate):
        eligible_with_level(library, "coe", "english", "formal", "test", None)
    with pytest.raises(NoTemplate):
        eligible(library, "coe", "english", "formal", "test", None)


def test_eligible_applies_writer_holdout_within_template_splits():
    library = [
        _at_split("train", "writer-script-train"),
        _at_split("test", "writer-script-test"),
        _at_split("train", "writer-held-train", source="ai:provA/model-a"),
        _at_split("test", "writer-held-test", source="ai:provA/model-a"),
        _at_split("train", "writer-other-train", source="ai:provB/model-b"),
        _at_split("test", "writer-other-test", source="ai:provB/model-b"),
    ]
    train = eligible(library, "coe", "english", "formal", "train", "provA/model-a")
    assert all(t.source != "ai:provA/model-a" for t in train)
    assert any(t.source == "script" for t in train)
    assert any(t.source == "ai:provB/model-b" for t in train)

    test = eligible(library, "coe", "english", "formal", "test", "provA/model-a")
    assert all(
        t.source == "script" or t.source == "ai:provA/model-a" for t in test
    )
    assert any(t.source == "ai:provA/model-a" for t in test)


def _ai_templates(kind: str, writer: str, count: int, prefix: str) -> list[WordingTemplate]:
    return [
        _template(f"{prefix}-{index}", f"ai:{writer}", kind=kind)
        for index in range(count)
    ]


def test_choose_held_out_writer_is_per_kind_with_qualified_writers():
    library = (
        _ai_templates("coe", "provA/model-a", 8, "held-a")
        + _ai_templates("coe", "provB/model-b", 7, "held-b")
        + _ai_templates("tor", "provA/model-a", 20, "held-tor")
    )
    assert choose_held_out_writer(library, "coe") == "provA/model-a"
    assert choose_held_out_writer(library, "tor") is None
    assert choose_held_out_writer(library, "diploma") is None
    assert choose_held_out_writer([], "coe") is None


def test_choose_held_out_writer_boundary_six_does_not_qualify():
    # Ruling: a second writer with exactly 6 templates for a kind does not
    # qualify, so the current library (tor: groq 12, gemini 6) returns None.
    library = _ai_templates("tor", "groq/openai/gpt-oss-120b", 12, "boundary-g") + _ai_templates(
        "tor", "gemini/gemini-3.8-flash", 6, "boundary-m"
    )
    assert choose_held_out_writer(library, "tor") is None


def test_library_file_roundtrip_skips_a_corrupt_last_line(tmp_path):
    path = tmp_path / "doc_wording.jsonl"
    template = _script("coe")
    append_template(path, template)
    with path.open("a", encoding="utf-8") as handle:
        handle.write("{corrupt json\n")

    assert load_library(path) == [template]
    assert load_library(tmp_path / "missing.jsonl") == []


def test_forbidden_phrases_include_official_authentic_genuine_and_certified_true_copy():
    for phrase in ("official", "authentic", "genuine", "certified true copy"):
        assert phrase in FORBIDDEN_PHRASES


def test_script_templates_pass_language_check_for_their_label():
    for template in SCRIPT_TEMPLATES:
        reasons = validate_template(
            template.kind,
            template.paragraphs,
            template.closing,
            language_mix=template.language_mix,
        )
        assert reasons == [], template.id


def test_english_template_with_tagalog_markers_rejected():
    template = _script("coe")
    paragraphs = template.paragraphs + ("Ang tala na ito ay kumpleto.",)
    reasons = validate_template("coe", paragraphs, template.closing, language_mix="english")
    assert "language_mismatch:english_has_tagalog" in reasons


def test_filipino_template_with_too_little_tagalog_rejected():
    template = _script("coe")
    reasons = validate_template(
        "coe", template.paragraphs, template.closing, language_mix="filipino_english"
    )
    assert "language_mismatch:too_little_tagalog" in reasons


@pytest.mark.parametrize("kind", ["diploma", "tor", "credential"])
def test_chatty_opener_rejected_for_non_coe_kinds(kind):
    template = _script(kind)
    paragraphs = (f"Dear {{NAME}}, {template.paragraphs[0]}",) + template.paragraphs[1:]
    reasons = validate_template(kind, paragraphs, template.closing)
    assert "chatty_opener" in reasons


def test_chatty_opener_exempt_for_coe():
    template = _script("coe")
    paragraphs = (f"Dear {{NAME}}, {template.paragraphs[0]}",) + template.paragraphs[1:]
    reasons = validate_template("coe", paragraphs, template.closing)
    assert "chatty_opener" not in reasons


def test_script_closings_fit_each_kind_and_are_unique_within_kind():
    themes = {
        "coe": ("upon request", "kahilingan"),
        "tor": ("upon request of the student", "kahilingan ng mag-aaral"),
        "credential": ("proof of completion", "patunay ng pagkumpleto"),
    }
    for kind, templates in (
        (kind, [t for t in SCRIPT_TEMPLATES if t.kind == kind]) for kind in PLACEHOLDERS
    ):
        closings = [template.closing for template in templates]
        assert "Thank you for your time." not in closings
        assert len(set(closings)) == len(closings)
        for template in templates:
            closing = template.closing.lower()
            if kind == "diploma":
                assert "{issue_date}" in closing
                assert "pagkilala" in closing or "in recognition" in closing or "given on {issue_date}" in closing
            else:
                assert any(phrase in closing for phrase in themes[kind]), template.closing
