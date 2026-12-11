"""Tests for LLM reply parsing and flattening."""
import pytest

from training.synthetic.reply import ReplyFormatError, flatten, parse_reply


def test_fenced_json_parses():
    raw = '```json\n{"sections": [{"heading": "Skills", "lines": ["A"]}]}\n```'
    assert parse_reply(raw) == [{"heading": "Skills", "lines": ["A"]}]


def test_chatter_before_and_after_json_parses():
    raw = (
        "Sure! Here is the resume:\n"
        '{"sections": [{"heading": "Skills", "lines": ["A", "B"]}]}\n'
        "Let me know if you need changes."
    )
    assert parse_reply(raw) == [{"heading": "Skills", "lines": ["A", "B"]}]


def test_invalid_json_raises_not_json():
    with pytest.raises(ReplyFormatError) as exc:
        parse_reply("no json here at all")
    assert str(exc.value) == "not_json"


def test_unclosed_string_raises_truncated():
    with pytest.raises(ReplyFormatError) as exc:
        parse_reply('{"sections": [{"heading": "Skills", "lines": ["trunca')
    assert str(exc.value) == "truncated"


def test_unclosed_brace_raises_truncated():
    with pytest.raises(ReplyFormatError) as exc:
        parse_reply('{"sections": [{"heading": "Skills", "lines": ["A"]}')
    assert str(exc.value) == "truncated"


def test_complete_json_with_trailing_chatter_still_parses():
    raw = '{"sections": [{"heading": "Skills", "lines": ["A"]}]} the end "quoted"'
    assert parse_reply(raw) == [{"heading": "Skills", "lines": ["A"]}]


def test_missing_sections_key_raises_bad_shape():
    with pytest.raises(ReplyFormatError) as exc:
        parse_reply('{"other": []}')
    assert str(exc.value) == "bad_shape"


def test_non_string_line_raises_bad_shape():
    with pytest.raises(ReplyFormatError) as exc:
        parse_reply('{"sections": [{"heading": "Skills", "lines": [1]}]}')
    assert str(exc.value) == "bad_shape"


def test_all_empty_lines_raise_bad_shape():
    with pytest.raises(ReplyFormatError) as exc:
        parse_reply('{"sections": [{"heading": "Skills", "lines": ["", ""]}]}')
    assert str(exc.value) == "bad_shape"

    with pytest.raises(ReplyFormatError) as exc:
        parse_reply('{"sections": []}')
    assert str(exc.value) == "bad_shape"


def test_flatten_exact():
    sections = [
        {"heading": "Skills", "lines": ["A", "B"]},
        {"heading": "Education", "lines": ["C"]},
    ]
    assert flatten(sections) == "Skills\nA\nB\n\nEducation\nC"
