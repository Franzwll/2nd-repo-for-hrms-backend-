"""Tests for character-span location of profile facts."""
from conftest import clean_sections, make_profile

from training.synthetic.reply import flatten
from training.synthetic.spans import LABELS, locate_spans
from training.synthetic.verify import VerifyResult, verify_resume


def test_every_occurrence_is_labeled():
    profile = make_profile()
    name = profile["person"]["full_name"]
    text = f"{name} wrote this. Signed, {name}."
    spans = locate_spans(text, profile)
    person_spans = [span for span in spans if span["label"] == "PERSON"]
    assert len(person_spans) == 2
    assert all(span["text"] == name for span in person_spans)


def test_spans_slice_back_to_their_text():
    profile = make_profile()
    text = flatten(clean_sections(profile))
    spans = locate_spans(text, profile)
    assert spans
    for span in spans:
        assert text[span["start"] : span["end"]] == span["text"]
        assert span["label"] in LABELS


def test_longer_span_wins_overlap():
    profile = make_profile()
    profile["experience"][0]["title"] = "Front Desk Agent"
    profile["skills"][0]["written_as"] = "Front Desk"
    text = "Worked as a Front Desk Agent."
    spans = locate_spans(text, profile)
    matching = [span for span in spans if span["start"] < 24 and span["end"] > 13]
    assert [(span["label"], span["text"]) for span in matching] == [
        ("JOB_TITLE", "Front Desk Agent")
    ]
    for before, after in zip(spans, spans[1:]):
        assert before["end"] <= after["start"]


def test_spans_are_sorted_by_start():
    profile = make_profile()
    text = flatten(clean_sections(profile))
    spans = locate_spans(text, profile)
    assert [span["start"] for span in spans] == sorted(span["start"] for span in spans)


def test_verify_ok_returns_spans():
    profile = make_profile()
    sections = clean_sections(profile)
    result = verify_resume(profile, sections)
    assert isinstance(result, VerifyResult)
    assert result.ok is True
    assert result.reasons == []
    assert result.spans
    assert result.text == flatten(sections)


def test_verify_failure_returns_reasons_and_no_spans():
    profile = make_profile()
    sections = clean_sections(profile)
    employer = profile["experience"][0]["employer"]
    for section in sections:
        section["lines"] = [line for line in section["lines"] if line != employer]
    result = verify_resume(profile, sections)
    assert result.ok is False
    assert result.reasons == [f"missing_fact:{employer}"]
    assert result.spans == []
    assert result.text == flatten(sections)


def test_locate_spans_matches_nfd_accents_and_nbsp():
    profile = make_profile()
    profile["person"]["full_name"] = "Niño Maria D. Villanueva"
    text = "Applicant: Nin\u0303o\u00a0Maria  D. Villanueva applied here."
    spans = locate_spans(text, profile)
    person_spans = [span for span in spans if span["label"] == "PERSON"]
    assert len(person_spans) == 1
    span = person_spans[0]
    assert span["text"] == "Nin\u0303o\u00a0Maria  D. Villanueva"
    assert text[span["start"] : span["end"]] == span["text"]
