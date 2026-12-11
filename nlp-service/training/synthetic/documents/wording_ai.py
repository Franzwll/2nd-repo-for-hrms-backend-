"""Build AI wording templates through the shared provider pool (no personal data)."""
from __future__ import annotations

from collections.abc import Callable, Sequence
from dataclasses import dataclass
import json
from pathlib import Path

from training.synthetic.documents.doc_catalog import DOC_KINDS, LANGUAGE_MIXES, TONES
from training.synthetic.documents.wording import (
    PLACEHOLDERS,
    SCRIPT_TEMPLATES,
    WordingTemplate,
    append_template,
    load_library,
    validate_template,
)
from training.synthetic.failover import AllProvidersExhausted
from training.synthetic.providers import ProviderError

MAX_CONSECUTIVE_ERRORS = 5
MAX_CELL_ROUNDS = 3

_PLACEHOLDER_MEANINGS: dict[str, str] = {
    "NAME": "recipient full name",
    "EMPLOYER": "employing organization",
    "TITLE": "job title",
    "START": "employment start month",
    "END": "employment end month",
    "DEGREE": "degree or program name",
    "SCHOOL": "school name",
    "START_YEAR": "first year of study",
    "END_YEAR": "graduation year",
    "CERTIFICATION": "training or certificate name",
    "ISSUER": "issuing organization",
    "YEAR": "completion year",
    "ISSUE_DATE": "date the document is issued",
    "SIGNATORY": "name of the signer",
    "SIGNATORY_TITLE": "title of the signer",
}

_ALL_CELLS: tuple[tuple[str, str, str], ...] = tuple(
    (kind, language_mix, tone)
    for kind in DOC_KINDS
    for language_mix in LANGUAGE_MIXES
    for tone in TONES
)


@dataclass(frozen=True)
class BuildSummary:
    """Counts from one wording-library build run."""

    accepted: int
    rejected: int
    errors: int
    stopped_early: bool


def build_prompt(kind: str, language_mix: str, tone: str, count: int) -> tuple[str, str]:
    """Return system/user prompts asking for sentence templates only, no facts."""
    required = PLACEHOLDERS[kind]["required"]
    allowed = PLACEHOLDERS[kind]["allowed"]
    system = (
        "You write reusable sentence templates for supporting documents. "
        "No personal data is included in this request, and you must not invent any facts, names, or dates. "
        'Return only JSON of the form {"templates": [{"paragraphs": ["..."], "closing": "..."}]} with no other text. '
        "Use placeholders in uppercase braces exactly as given. "
        "Use each required placeholder at least once and at most twice. "
        "Write no digits, names, dates, emails, phone numbers, or urls in the template text. "
        "Capitalize only the first word of each sentence, except the words I and Filipino. "
        "Use no he or she or other gendered pronouns. "
        "Mention no agency, seal, logo, or public body. "
        "Keep each template to 1 to 4 paragraphs totaling under 600 characters, with a closing under 160 characters."
    )
    if language_mix == "filipino_english":
        system += (
            " Filipino-English means natural Taglish with at least four Tagalog function words. "
            "Example (no facts): Ang liham na ito ay nagpapatunay ng trabaho sa opisina."
        )
    elif language_mix == "english":
        system += " English means plain English only, with no Tagalog words."
    if kind in ("diploma", "tor", "credential"):
        system += (
            " Never start with a greeting; do not begin with Dear, Hello, Hi, Hey, "
            "or Congratulations."
        )
    placeholder_lines = "\n".join(
        f"{{{name}}}: {_PLACEHOLDER_MEANINGS[name]}" for name in allowed
    )
    user = (
        f"Write {count} sentence templates for a {kind} document.\n"
        f"Tone: {tone}. Language mix: {language_mix}.\n"
        f"Required placeholders: {', '.join('{' + name + '}' for name in required)}.\n"
        f"Allowed placeholders and meanings:\n{placeholder_lines}\n"
        "Return only the JSON object described in the system message."
    )
    return system, user


def parse_templates(reply_text: str) -> list[dict]:
    """Parse a provider reply into template dicts, accepting a fenced JSON block."""
    text = reply_text.strip()
    if text.startswith("```"):
        lines = text.splitlines()
        if lines and lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip().startswith("```"):
            lines = lines[:-1]
        text = "\n".join(lines).strip()
    try:
        payload = json.loads(text)
    except ValueError as exc:
        raise ValueError("reply is not JSON") from exc
    if not isinstance(payload, dict) or not isinstance(payload.get("templates"), list):
        raise ValueError("reply must be an object with a templates list")
    parsed: list[dict] = []
    for item in payload["templates"]:
        if not isinstance(item, dict):
            raise ValueError("each template must be an object")
        paragraphs = item.get("paragraphs")
        closing = item.get("closing")
        if (
            not isinstance(paragraphs, list)
            or any(not isinstance(paragraph, str) for paragraph in paragraphs)
            or not isinstance(closing, str)
        ):
            raise ValueError("each template needs paragraphs (list of strings) and closing (string)")
        parsed.append({"paragraphs": list(paragraphs), "closing": closing})
    return parsed


def _next_ai_id(kind: str, existing_ids: set[str], sequence: int) -> tuple[str, int]:
    while True:
        candidate = f"ai-{kind}-{sequence:03d}"
        sequence += 1
        if candidate not in existing_ids:
            return candidate, sequence


def build_library(
    pool,
    library_path: Path,
    target_per_cell: int = 3,
    per_call: int = 4,
    out: Callable[[str], None] = print,
    cells: Sequence[tuple[str, str, str]] | None = None,
    no_ai: bool = False,
) -> BuildSummary:
    """Append AI templates per cell to the library, or only script templates when no_ai."""
    library_path = Path(library_path)
    library = load_library(library_path)

    if no_ai or pool is None:
        known_ids = {template.id for template in library}
        accepted = 0
        for template in SCRIPT_TEMPLATES:
            if template.id not in known_ids:
                append_template(library_path, template)
                library.append(template)
                known_ids.add(template.id)
                accepted += 1
        return BuildSummary(accepted=accepted, rejected=0, errors=0, stopped_early=False)

    accepted = 0
    rejected = 0
    errors = 0
    stopped_early = False
    consecutive_errors = 0
    existing_ids = {template.id for template in library}
    ai_sequence = sum(1 for template in library if template.source.startswith("ai:")) + 1

    def ai_count(cell: tuple[str, str, str]) -> int:
        # Only templates passing the current validator count toward the target,
        # so templates accepted under older rules are topped up on a rerun.
        kind, language_mix, tone = cell
        count = 0
        for template in library:
            if not (
                template.source.startswith("ai:")
                and template.kind == kind
                and template.language_mix == language_mix
                and template.tone == tone
            ):
                continue
            if (
                validate_template(
                    template.kind,
                    template.paragraphs,
                    template.closing,
                    existing=library,
                    language_mix=template.language_mix,
                )
                == []
            ):
                count += 1
        return count

    for cell in cells or _ALL_CELLS:
        if stopped_early:
            break
        kind, language_mix, tone = cell
        if ai_count(cell) >= target_per_cell:
            out(f"skip {cell}: already at target")
            continue
        rounds = 0
        while ai_count(cell) < target_per_cell and rounds < MAX_CELL_ROUNDS:
            if stopped_early:
                break
            system, user = build_prompt(kind, language_mix, tone, per_call)
            try:
                completion = pool.complete(system, user)
            except (AllProvidersExhausted, ProviderError) as exc:
                errors += 1
                consecutive_errors += 1
                out(f"provider error for {cell}: {exc}")
                if consecutive_errors >= MAX_CONSECUTIVE_ERRORS:
                    stopped_early = True
                    out(f"Stopping: {consecutive_errors} provider errors in a row.")
                continue
            consecutive_errors = 0
            rounds += 1
            try:
                parsed = parse_templates(completion.text)
            except ValueError as exc:
                rejected += 1
                out(f"rejected parse for {cell}: {exc}")
                continue
            for item in parsed:
                if ai_count(cell) >= target_per_cell:
                    break
                reasons = validate_template(
                    kind,
                    item["paragraphs"],
                    item["closing"],
                    existing=library,
                    language_mix=language_mix,
                )
                if reasons:
                    rejected += 1
                    out(f"rejected template for {cell}: {', '.join(reasons)}")
                    continue
                template_id, ai_sequence = _next_ai_id(kind, existing_ids, ai_sequence)
                template = WordingTemplate(
                    id=template_id,
                    kind=kind,
                    language_mix=language_mix,
                    tone=tone,
                    paragraphs=tuple(item["paragraphs"]),
                    closing=item["closing"],
                    source=f"ai:{completion.provider}/{completion.model}",
                )
                append_template(library_path, template)
                library.append(template)
                existing_ids.add(template_id)
                accepted += 1
                out(f"accepted {template_id} for {cell} from {template.source}")

    return BuildSummary(
        accepted=accepted,
        rejected=rejected,
        errors=errors,
        stopped_early=stopped_early,
    )
