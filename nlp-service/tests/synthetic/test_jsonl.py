"""Tests for JSONL I/O utilities."""
from training.synthetic.jsonl import read_jsonl, write_jsonl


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
