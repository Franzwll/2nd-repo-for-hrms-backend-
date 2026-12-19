"""Tests for JSONL I/O utilities."""
import pytest

from training.synthetic.jsonl import (
    append_jsonl,
    read_jsonl,
    read_jsonl_tolerant,
    write_jsonl,
)


def test_roundtrip_keeps_non_ascii_names(tmp_path):
    p = tmp_path / "a.jsonl"
    assert write_jsonl(p, [{"name": "Niño Peña"}]) == 1
    assert read_jsonl(p) == [{"name": "Niño Peña"}]
    assert "Niño".encode("utf-8") in p.read_bytes()


def test_uses_unix_newlines(tmp_path):
    p = tmp_path / "a.jsonl"
    write_jsonl(p, [{"a": 1}, {"a": 2}])
    assert b"\r\n" not in p.read_bytes()


def test_empty_rows_write_an_empty_file(tmp_path):
    p = tmp_path / "x" / "a.jsonl"
    assert write_jsonl(p, []) == 0 and p.read_bytes() == b""


def test_read_jsonl_tolerant_skips_only_a_broken_final_line(tmp_path):
    p = tmp_path / "r.jsonl"
    assert read_jsonl_tolerant(p) == []

    append_jsonl(p, {"id": "app_0001", "status": "verified"})
    append_jsonl(p, {"id": "app_0002", "status": "rejected"})
    with p.open("a", encoding="utf-8", newline="\n") as fh:
        fh.write('{"id": "app_0003", "trunc')

    assert read_jsonl_tolerant(p) == [
        {"id": "app_0001", "status": "verified"},
        {"id": "app_0002", "status": "rejected"},
    ]

    mid_corrupt = tmp_path / "mid.jsonl"
    mid_corrupt.write_text(
        '{"id": "1"}\n{broken\n{"id": "3"}\n',
        encoding="utf-8",
    )
    with pytest.raises(ValueError):
        read_jsonl_tolerant(mid_corrupt)


def test_read_jsonl_tolerant_handles_broken_utf8_final_line(tmp_path):
    p = tmp_path / "utf8.jsonl"
    append_jsonl(p, {"id": "app_0001", "status": "verified"})
    # Simulate process kill mid-multi-byte UTF-8 sequence ("ñ" -> \xc3\xb1)
    with p.open("ab") as fh:
        fh.write(b'{"id": "app_0002", "name": "Ni\xc3')
    assert read_jsonl_tolerant(p) == [{"id": "app_0001", "status": "verified"}]
