"""Check clean supporting-document renders against the plan answer key."""
from __future__ import annotations

import re
import unicodedata

from training.synthetic.render.pdf_backend import extract_pdf_text

_TOKEN_RE = re.compile(r"[^\W\d_]+", re.UNICODE)


def normalize(text: str) -> str:
    """Unicode NFC, casefold, and whitespace runs collapsed to one space."""
    return " ".join(unicodedata.normalize("NFC", str(text)).casefold().split())


def _tokens(text: str) -> list[str]:
    return _TOKEN_RE.findall(normalize(text))


def _name_parts(resume_name: str) -> tuple[str | None, str | None, str | None]:
    """Return (first-name token, last-name token, last-name phrase)."""
    if "," in resume_name:
        surname_part, given_part = resume_name.split(",", 1)
        surname_tokens = _tokens(surname_part)
        given_tokens = _tokens(given_part)
        first = given_tokens[0] if given_tokens else None
        last_token = surname_tokens[-1] if surname_tokens else None
        last_phrase = " ".join(surname_tokens) if surname_tokens else None
        return first, last_token, last_phrase
    tokens = [token for token in _tokens(resume_name) if len(token) > 1]
    if not tokens:
        return None, None, None
    return tokens[0], tokens[-1], tokens[-1]


def missing_facts(extracted: str, row: dict) -> list[str]:
    """Return printed facts (and matched/benign name tokens) not found in text."""
    normalized = normalize(extracted)
    missing: list[str] = []
    for value in (row.get("facts") or {}).values():
        text = str(value)
        if text and normalize(text) not in normalized:
            missing.append(text)

    group = (row.get("mutation") or {}).get("group")
    if group in ("matched", "benign"):
        resume_name = str((row.get("resume_facts") or {}).get("NAME", ""))
        first, last_token, _last_phrase = _name_parts(resume_name)
        present = set(_tokens(extracted))
        for token in (first, last_token):
            if token and token not in present and token not in missing:
                # Report the token as it appears in the resume name.
                for word in resume_name.replace(",", " ").split():
                    if word.casefold().strip(".") == token:
                        missing.append(word.strip(",."))
                        break
                else:
                    missing.append(token)
    return missing


def absent_violations(extracted: str, row: dict) -> list[str]:
    """Return resume values that must not appear in the extracted text."""
    mutation = row.get("mutation") or {}
    group = mutation.get("group")
    if group not in ("discrepancy", "unable"):
        return []

    normalized = normalize(extracted)
    present_tokens = set(_tokens(extracted))
    resume_facts = row.get("resume_facts") or {}
    violations: list[str] = []
    for field in mutation.get("fields") or []:
        if field == "NAME":
            resume_name = str(resume_facts.get("NAME", ""))
            first, last_token, last_phrase = _name_parts(resume_name)
            if mutation.get("tag") == "name_nickname_only":
                if first and first in present_tokens:
                    violations.append(first)
            elif last_phrase and " " in last_phrase:
                if normalize(last_phrase) in normalized:
                    violations.append(last_phrase)
            elif last_token and last_token in present_tokens:
                violations.append(last_token)
            continue
        value = resume_facts.get(field)
        if value is None:
            continue
        text = str(value)
        if text and normalize(text) in normalized:
            violations.append(text)
    return violations


def check_clean_render(pdf: bytes, row: dict) -> dict:
    """Extract text from a clean PDF and report missing facts and violations."""
    extracted = extract_pdf_text(pdf)
    return {
        "missing": missing_facts(extracted, row),
        "violations": absent_violations(extracted, row),
    }
