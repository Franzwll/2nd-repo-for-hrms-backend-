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


def _scan_valid_jsonl_prefix(path: Path) -> tuple[list[dict], int]:
    """Parse UTF-8 JSONL lines, tolerating a truncated or invalid final non-empty line."""
    if not path.exists():
        return [], 0
    raw = path.read_bytes()
    lines = raw.splitlines(keepends=True)
    last_non_empty = max((i for i, b in enumerate(lines) if b.strip()), default=-1)
    if last_non_empty < 0:
        return [], 0

    rows: list[dict] = []
    valid_end = 0
    for idx, line_bytes in enumerate(lines[: last_non_empty + 1]):
        if not line_bytes.strip():
            valid_end += len(line_bytes)
            continue
        try:
            row = json.loads(line_bytes.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            if idx == last_non_empty:
                return rows, valid_end
            raise
        rows.append(row)
        valid_end += len(line_bytes)
    return rows, len(raw)


def read_jsonl_tolerant(path: Path) -> list[dict]:
    """Read a UTF-8 JSONL file, skipping an unparsable final line if present."""
    rows, _ = _scan_valid_jsonl_prefix(Path(path))
    return rows


def truncate_broken_tail(path: Path) -> bool:
    """Remove an unparsable trailing partial line so future appends stay valid JSONL."""
    path = Path(path)
    if not path.exists():
        return False
    raw_len = path.stat().st_size
    _, valid_end = _scan_valid_jsonl_prefix(path)
    changed = valid_end < raw_len
    if not changed and valid_end == 0:
        return False
    with path.open("r+b") as fh:
        if changed:
            fh.truncate(valid_end)
        if valid_end > 0:
            fh.seek(valid_end - 1)
            if fh.read(1) != b"\n":
                fh.write(b"\n")
    return changed
