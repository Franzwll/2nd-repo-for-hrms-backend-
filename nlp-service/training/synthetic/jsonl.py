"""UTF-8 Unix-newline JSONL read and write helpers."""
from __future__ import annotations

import json
from collections.abc import Iterable
from pathlib import Path


def write_jsonl(path: Path, rows: Iterable[dict]) -> int:
    """Write dict rows to a UTF-8 JSONL file with Unix newlines and return count."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    count = 0
    with path.open("w", encoding="utf-8", newline="\n") as fh:
        for row in rows:
            fh.write(json.dumps(row, ensure_ascii=False))
            fh.write("\n")
            count += 1
    return count


def read_jsonl(path: Path) -> list[dict]:
    """Read a UTF-8 JSONL file into a list of dicts."""
    path = Path(path)
    with path.open("r", encoding="utf-8") as fh:
        return [json.loads(line) for line in fh if line.strip()]


def append_jsonl(path: Path, row: dict) -> None:
    """Append a single JSON row to a UTF-8 JSONL file with Unix newline and flush."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8", newline="\n") as fh:
        fh.write(json.dumps(row, ensure_ascii=False))
        fh.write("\n")
        fh.flush()


def read_jsonl_tolerant(path: Path) -> list[dict]:
    """Read a UTF-8 JSONL file, skipping an unparsable final line if present."""
    path = Path(path)
    if not path.exists():
        return []
    with path.open("r", encoding="utf-8") as fh:
        lines = [line for line in fh if line.strip()]
    rows: list[dict] = []
    for idx, line in enumerate(lines):
        try:
            rows.append(json.loads(line))
        except json.JSONDecodeError:
            if idx == len(lines) - 1:
                break
            raise
    return rows
