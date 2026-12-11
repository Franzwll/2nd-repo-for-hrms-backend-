"""Parsing of LLM replies into sections, and flattening back to text."""
from __future__ import annotations

import json
import re
from collections.abc import Sequence


class ReplyFormatError(ValueError):
    """A reply that is not JSON, or JSON with the wrong shape."""


_FENCE_RE = re.compile(r"```[A-Za-z0-9_+-]*")


def _is_truncated(body: str) -> bool:
    """True when `body` starts JSON but ends inside an object or string."""
    depth = 0
    in_string = False
    escaped = False
    opened = False
    for char in body:
        if in_string:
            if escaped:
                escaped = False
            elif char == "\\":
                escaped = True
            elif char == '"':
                in_string = False
            continue
        if char == '"':
            in_string = True
        elif char in "{[":
            depth += 1
            opened = True
        elif char in "}]":
            depth = max(0, depth - 1)
            if opened and depth == 0:
                return False
    return opened and (in_string or depth > 0)


def parse_reply(raw: str) -> list[dict]:
    """Parse a reply into validated sections, tolerating fences and chatter."""
    text = _FENCE_RE.sub("", raw)
    start = text.find("{")
    if start < 0:
        raise ReplyFormatError("not_json")
    body = text[start:]
    if _is_truncated(body):
        raise ReplyFormatError("truncated")
    end = text.rfind("}")
    if end < start:
        raise ReplyFormatError("not_json")
    try:
        payload = json.loads(text[start : end + 1])
    except ValueError:
        raise ReplyFormatError("not_json") from None

    if not isinstance(payload, dict):
        raise ReplyFormatError("bad_shape")
    sections = payload.get("sections")
    if not isinstance(sections, list) or not sections:
        raise ReplyFormatError("bad_shape")

    result: list[dict] = []
    has_line = False
    for section in sections:
        if not isinstance(section, dict):
            raise ReplyFormatError("bad_shape")
        heading = section.get("heading")
        lines = section.get("lines")
        if not isinstance(heading, str):
            raise ReplyFormatError("bad_shape")
        if not isinstance(lines, list):
            raise ReplyFormatError("bad_shape")
        for line in lines:
            if not isinstance(line, str):
                raise ReplyFormatError("bad_shape")
            if line.strip():
                has_line = True
        result.append({"heading": heading, "lines": lines})

    if not has_line:
        raise ReplyFormatError("bad_shape")
    return result


def flatten(sections: Sequence[dict]) -> str:
    """Join each heading and its lines with newlines, sections with a blank line."""
    blocks = ["\n".join([section["heading"], *section["lines"]]) for section in sections]
    return "\n\n".join(blocks)
