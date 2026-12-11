"""Sentence-template library for supporting documents: schema and validator."""
from __future__ import annotations

from collections import Counter
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
import hashlib
import json
import re
from pathlib import Path

from training.synthetic.documents.doc_catalog import (
    FORBIDDEN_PHRASES as _CATALOG_FORBIDDEN_PHRASES,
)

FORBIDDEN_PHRASES: tuple[str, ...] = _CATALOG_FORBIDDEN_PHRASES

PLACEHOLDERS: dict[str, dict[str, tuple[str, ...]]] = {
    "coe": {
        "required": ("NAME", "EMPLOYER", "TITLE", "START", "END"),
        "allowed": (
            "NAME",
            "EMPLOYER",
            "TITLE",
            "START",
            "END",
            "ISSUE_DATE",
            "SIGNATORY",
            "SIGNATORY_TITLE",
        ),
    },
    "diploma": {
        "required": ("NAME", "DEGREE", "SCHOOL", "END_YEAR"),
        "allowed": ("NAME", "DEGREE", "SCHOOL", "END_YEAR", "ISSUE_DATE"),
    },
    "tor": {
        "required": ("NAME", "DEGREE", "SCHOOL", "START_YEAR", "END_YEAR"),
        "allowed": (
            "NAME",
            "DEGREE",
            "SCHOOL",
            "START_YEAR",
            "END_YEAR",
            "ISSUE_DATE",
        ),
    },
    "credential": {
        "required": ("NAME", "CERTIFICATION", "ISSUER", "YEAR"),
        "allowed": ("NAME", "CERTIFICATION", "ISSUER", "YEAR", "ISSUE_DATE"),
    },
}

_PLACEHOLDER_RE = re.compile(r"\{([A-Za-z0-9_]+)\}")
_PLACEHOLDER_STRIP_RE = re.compile(r"\{[^{}]*\}")
_WORD_RE = re.compile(r"[^\W\d_]+", re.UNICODE)
_EMAIL_RE = re.compile(r"[\w.+-]+@[\w-]+\.[\w.]+")
_URL_RE = re.compile(r"https?://|www\.|\b[\w-]+\.(?:com|org|net|ph)\b", re.IGNORECASE)
_PHONE_RE = re.compile(r"(?:\+?63|0)?[\s().-]*\d[\d\s().-]{6,}\d")
_HONORIFIC_RE = re.compile(r"\b(mr|ms|mrs)\.", re.IGNORECASE)
_GENDERED_PRONOUNS = frozenset({"he", "she", "his", "her", "him", "hers"})
_SENTENCE_END_RE = re.compile(r"[.!?]+\s+")
_TAGALOG_MARKERS = frozenset(
    {
        "ang", "ng", "sa", "na", "ay", "si", "ni", "kay", "mga", "po",
        "noong", "ito", "bilang", "upang", "matapos", "ayon", "dahil",
        "naging", "nagtrabaho", "nagpapatunay", "pinatutunayan",
        "iginagawad", "maraming", "salamat", "para", "kasama", "nang",
    }
)
_CHATTY_OPENERS = frozenset({"dear", "hello", "hi", "hey", "congratulations"})


class NoTemplate(Exception):
    """No eligible wording template exists for the requested cell."""


@dataclass(frozen=True)
class WordingTemplate:
    """One reusable sentence template with fact placeholders."""

    id: str
    kind: str
    language_mix: str
    tone: str
    paragraphs: tuple[str, ...]
    closing: str
    source: str  # "script" or "ai:<provider>/<model>"


def _word_set(paragraphs: Sequence[str], closing: str) -> set[str]:
    text = " ".join(paragraphs) + " " + closing
    return set(_WORD_RE.findall(text.lower()))


def _capitalized_word_reasons(text: str) -> list[str]:
    stripped = _PLACEHOLDER_STRIP_RE.sub("value", text)
    words = list(_WORD_RE.finditer(stripped))
    if not words:
        return []
    starts = {0}
    for match in _SENTENCE_END_RE.finditer(stripped):
        following = _WORD_RE.search(stripped, match.end())
        if following is not None:
            starts.add(following.start())
    reasons: list[str] = []
    for index, match in enumerate(words):
        word = match.group(0)
        if match.start() in starts or index == 0:
            continue
        if word in {"I", "Filipino"}:
            continue
        if word[0].isupper() and f"capitalized_word:{word}" not in reasons:
            reasons.append(f"capitalized_word:{word}")
    return reasons


def validate_template(
    kind: str,
    paragraphs: Sequence[str],
    closing: str,
    existing: Sequence[WordingTemplate] | None = None,
    language_mix: str | None = None,
) -> list[str]:
    """Return validation failure reasons; an empty list means the template is valid."""
    if (
        kind not in PLACEHOLDERS
        or language_mix not in (None, "english", "filipino_english")
        or isinstance(paragraphs, str)
        or not isinstance(paragraphs, Sequence)
        or any(not isinstance(paragraph, str) for paragraph in paragraphs)
        or not isinstance(closing, str)
    ):
        return ["invalid_input"]

    reasons: list[str] = []
    combined = " ".join(paragraphs) + " " + closing

    placeholder_names = _PLACEHOLDER_RE.findall(combined)
    counts = Counter(placeholder_names)
    allowed = set(PLACEHOLDERS[kind]["allowed"])
    for name in PLACEHOLDERS[kind]["required"]:
        if counts[name] == 0:
            reasons.append(f"missing_placeholder:{name}")
    for name in placeholder_names:
        if name not in allowed and f"unknown_placeholder:{name}" not in reasons:
            reasons.append(f"unknown_placeholder:{name}")
        if counts[name] > 2 and f"placeholder_too_many:{name}" not in reasons:
            reasons.append(f"placeholder_too_many:{name}")

    stripped = _PLACEHOLDER_STRIP_RE.sub("value", combined)
    if language_mix is not None:
        marker_count = len(set(_WORD_RE.findall(stripped.lower())) & _TAGALOG_MARKERS)
        if language_mix == "english" and marker_count > 0:
            reasons.append("language_mismatch:english_has_tagalog")
        if language_mix == "filipino_english" and marker_count < 3:
            reasons.append("language_mismatch:too_little_tagalog")
    if kind != "coe" and paragraphs:
        first_word = _WORD_RE.search(paragraphs[0])
        if first_word is not None and first_word.group(0).lower() in _CHATTY_OPENERS:
            reasons.append("chatty_opener")
    if re.search(r"\d", stripped):
        reasons.append("digit_outside_placeholder")
    if _EMAIL_RE.search(stripped) or _URL_RE.search(stripped):
        reasons.append("email_or_url")
    if _PHONE_RE.search(stripped):
        reasons.append("phone_number")

    for text in (*paragraphs, closing):
        reasons.extend(_capitalized_word_reasons(text))

    lowered = combined.lower()
    for phrase in FORBIDDEN_PHRASES:
        if phrase in lowered:
            reasons.append(f"forbidden_phrase:{phrase}")

    for token in _WORD_RE.findall(lowered):
        if token in _GENDERED_PRONOUNS and f"gendered_pronoun:{token}" not in reasons:
            reasons.append(f"gendered_pronoun:{token}")
    for match in _HONORIFIC_RE.finditer(combined):
        reasons.append(f"gendered_pronoun:{match.group(1).lower()}.")

    total_chars = sum(len(paragraph) for paragraph in paragraphs)
    if len(paragraphs) > 4:
        reasons.append("too_many_paragraphs")
    if total_chars < 40:
        reasons.append("paragraphs_too_short")
    if total_chars > 600:
        reasons.append("paragraphs_too_long")
    if len(closing) > 160:
        reasons.append("closing_too_long")

    candidates = SCRIPT_TEMPLATES if existing is None else existing
    words = _word_set(paragraphs, closing)
    for candidate in candidates:
        if candidate.kind != kind:
            continue
        if candidate.paragraphs == tuple(paragraphs) and candidate.closing == closing:
            continue
        other = _word_set(candidate.paragraphs, candidate.closing)
        union = words | other
        if union and len(words & other) / len(union) >= 0.85:
            reasons.append(f"near_duplicate:{candidate.id}")

    seen: set[str] = set()
    unique: list[str] = []
    for reason in reasons:
        if reason not in seen:
            seen.add(reason)
            unique.append(reason)
    return unique


def _s(
    template_id: str,
    kind: str,
    language_mix: str,
    tone: str,
    paragraphs: tuple[str, ...],
    closing: str,
) -> WordingTemplate:
    return WordingTemplate(
        id=template_id,
        kind=kind,
        language_mix=language_mix,
        tone=tone,
        paragraphs=paragraphs,
        closing=closing,
        source="script",
    )


SCRIPT_TEMPLATES: tuple[WordingTemplate, ...] = (
    _s("script-coe-01", "coe", "english", "formal", (
        "This letter confirms that {NAME} worked at {EMPLOYER} as {TITLE}.",
        "The employment period ran from {START} to {END}.",
    ), "Issued upon request on {ISSUE_DATE}, for whatever lawful purpose it may serve."),
    _s("script-coe-02", "coe", "filipino_english", "formal", (
        "Ang liham na ito ay nagpapatunay na si {NAME} ay nagtrabaho sa {EMPLOYER} bilang {TITLE}.",
        "Sakop ng panahon ng trabaho ang {START} hanggang {END}.",
    ), "Ibinigay batay sa kahilingan noong {ISSUE_DATE}, para sa anumang legal na layunin."),
    _s("script-coe-03", "coe", "english", "warm", (
        "We are happy to share that {NAME} was part of our team at {EMPLOYER}.",
        "In the role of {TITLE}, the work span covered {START} through {END}, and the team valued the steady service given during those months.",
    ), "Issued with thanks upon request, for whatever lawful purpose it may serve."),
    _s("script-coe-04", "coe", "filipino_english", "warm", (
        "Masaya naming ibinabahagi na si {NAME} ay naging bahagi ng aming koponan sa {EMPLOYER}.",
        "Bilang {TITLE}, ang panahon ng serbisyo ay mula {START} hanggang {END}, at pinahahalagahan ng koponan ang maayos na trabaho sa buong panahong iyon.",
    ), "Taos-pusong ibinigay batay sa kahilingan, para sa anumang legal na layunin."),
    _s("script-coe-05", "coe", "english", "terse", (
        "{NAME} held the {TITLE} role at {EMPLOYER}.",
        "Employment dates: {START} to {END}.",
    ), "Issued upon request."),
    _s("script-coe-06", "coe", "filipino_english", "terse", (
        "Si {NAME} ay nagsilbing {TITLE} sa {EMPLOYER}.",
        "Panahon ng trabaho: {START} hanggang {END}.",
    ), "Ibinigay batay sa kahilingan."),
    _s("script-coe-07", "coe", "english", "formal", (
        "Please be advised that {NAME} served as {TITLE} with {EMPLOYER}.",
        "Records show service from {START} until {END}, under regular supervision during the stated period.",
    ), "Issued on {ISSUE_DATE} upon request, for whatever lawful purpose it may serve."),
    _s("script-coe-08", "coe", "filipino_english", "warm", (
        "Buong galang naming pinapatunayan ang trabaho ni {NAME} sa {EMPLOYER}.",
        "Ginampanan niya ang tungkuling {TITLE} mula {START} hanggang {END}, kasama ang aming pang-araw-araw na operasyon sa panahong iyon.",
    ), "Maraming salamat po; ibinigay ito batay sa kahilingan para sa anumang legal na layunin."),
    _s("script-diploma-01", "diploma", "english", "formal", (
        "This diploma is awarded to {NAME} for completing the {DEGREE} program at {SCHOOL}.",
        "The award was granted in {END_YEAR} after the usual academic requirements were met.",
    ), "Given on {ISSUE_DATE} in recognition of completed studies."),
    _s("script-diploma-02", "diploma", "filipino_english", "formal", (
        "Ang diplomang ito ay iginagawad kay {NAME} dahil sa pagkumpleto ng programang {DEGREE} sa {SCHOOL}.",
        "Ang pagkilalang ito ay naigawad noong {END_YEAR} matapos matugunan ang mga kinakailangang akademikong rekisito.",
    ), "Iginawad noong {ISSUE_DATE} bilang pagkilala sa natapos na pag-aaral."),
    _s("script-diploma-03", "diploma", "english", "warm", (
        "We proudly present this diploma to {NAME}, who finished the {DEGREE} at {SCHOOL}.",
        "Completion came in {END_YEAR}, marking steady effort through the whole course of study.",
    ), "Given with pride on {ISSUE_DATE}, in recognition of completed studies."),
    _s("script-diploma-04", "diploma", "filipino_english", "warm", (
        "Masaya naming inihahandog ang diplomang ito kay {NAME} na nagtapos ng {DEGREE} sa {SCHOOL}.",
        "Ang pagtatapos ay noong {END_YEAR}, bunga ng masikap at tuloy-tuloy na pag-aaral sa buong kurso.",
    ), "Malugod na iginawad noong {ISSUE_DATE} bilang pagkilala sa natapos na pag-aaral."),
    _s("script-diploma-05", "diploma", "english", "terse", (
        "Awarded to {NAME} for the {DEGREE} from {SCHOOL}.",
        "Year awarded: {END_YEAR}.",
    ), "Given on {ISSUE_DATE}."),
    _s("script-diploma-06", "diploma", "filipino_english", "terse", (
        "Iginawad kay {NAME} ang {DEGREE} ng {SCHOOL}.",
        "Taon ng pagkakagawad: {END_YEAR}.",
    ), "Iginawad bilang pagkilala noong {ISSUE_DATE}."),
    _s("script-diploma-07", "diploma", "english", "formal", (
        "Certificates like this one recognize the achievement of {NAME} in the {DEGREE}.",
        "Study at {SCHOOL} concluded in {END_YEAR}, and this award records that completion for the holder.",
    ), "Awarded on {ISSUE_DATE} in recognition of completed studies."),
    _s("script-diploma-08", "diploma", "filipino_english", "warm", (
        "Isang mainit na pagbati kay {NAME} para sa {DEGREE} mula sa {SCHOOL}.",
        "Natapos ang pag-aaral noong {END_YEAR}, at ang sertipikong ito ay alaala ng tagumpay na iyon.",
    ), "Ang pagkilalang ito ay iginawad noong {ISSUE_DATE} para sa natapos na pag-aaral."),
    _s("script-tor-01", "tor", "english", "formal", (
        "This transcript summarizes the academic record of {NAME} in the {DEGREE} program at {SCHOOL}.",
        "The period covered runs from {START_YEAR} to {END_YEAR}, as listed in the record below.",
    ), "Issued upon request of the student on {ISSUE_DATE}."),
    _s("script-tor-02", "tor", "filipino_english", "formal", (
        "Ibinubuod ng transkript na ito ang akademikong tala ni {NAME} sa programang {DEGREE} ng {SCHOOL}.",
        "Sakop ng tala ang taong {START_YEAR} hanggang {END_YEAR}, ayon sa kasunod na detalye ng kurso.",
    ), "Ibinigay batay sa kahilingan ng mag-aaral noong {ISSUE_DATE}."),
    _s("script-tor-03", "tor", "english", "warm", (
        "We are pleased to share the record of {NAME}, who studied the {DEGREE} at {SCHOOL}.",
        "Classes spanned {START_YEAR} through {END_YEAR}, and the grades that follow reflect the full study period.",
    ), "Issued gladly upon request of the student on {ISSUE_DATE}."),
    _s("script-tor-04", "tor", "filipino_english", "warm", (
        "Ikinagagalak naming ibahagi ang tala ni {NAME} na nag-aral ng {DEGREE} sa {SCHOOL}.",
        "Ang pag-aaral ay nagsimula noong {START_YEAR} at natapos noong {END_YEAR}, ayon sa mga markang kasunod nito.",
    ), "Malugod na ibinigay batay sa kahilingan ng mag-aaral noong {ISSUE_DATE}."),
    _s("script-tor-05", "tor", "english", "terse", (
        "Record for {NAME}, {DEGREE}, {SCHOOL}.",
        "Years covered: {START_YEAR} to {END_YEAR}.",
    ), "Issued upon request of the student."),
    _s("script-tor-06", "tor", "filipino_english", "terse", (
        "Tala ni {NAME} para sa {DEGREE} ng {SCHOOL}.",
        "Sakop na taon: {START_YEAR} hanggang {END_YEAR}.",
    ), "Ibinigay batay sa kahilingan ng mag-aaral."),
    _s("script-tor-07", "tor", "english", "formal", (
        "To whom it may concern: this transcript belongs to {NAME}.",
        "Program details list the {DEGREE} at {SCHOOL} for {START_YEAR} to {END_YEAR}.",
    ), "Issued on {ISSUE_DATE} upon request of the student."),
    _s("script-tor-08", "tor", "filipino_english", "warm", (
        "Malugod naming inilalahad ang akademikong paglalakbay ni {NAME}.",
        "Kasama rito ang {DEGREE} sa {SCHOOL} mula {START_YEAR} hanggang {END_YEAR}, kasama ang buong tala ng mga asignatura.",
    ), "Ibinigay ang transkript na ito batay sa kahilingan ng mag-aaral noong {ISSUE_DATE}."),
    _s("script-credential-01", "credential", "english", "formal", (
        "This certificate confirms that {NAME} completed the {CERTIFICATION} offered by {ISSUER}.",
        "The training was finished in {YEAR}, and this certificate records that completion.",
    ), "Issued on {ISSUE_DATE} as proof of completion."),
    _s("script-credential-02", "credential", "filipino_english", "formal", (
        "Pinatutunayan ng sertipikong ito na natapos ni {NAME} ang {CERTIFICATION} na iniaalok ng {ISSUER}.",
        "Natapos ang pagsasanay noong {YEAR}, at itinatala ng sertipikong ito ang pagkumpletong iyon.",
    ), "Ibinigay noong {ISSUE_DATE} bilang patunay ng pagkumpleto."),
    _s("script-credential-03", "credential", "english", "warm", (
        "We gladly recognize {NAME} for finishing the {CERTIFICATION} with {ISSUER}.",
        "The course ended in {YEAR}, a welcome result of focused work and steady practice throughout the sessions.",
    ), "Issued with pride on {ISSUE_DATE} as proof of completion."),
    _s("script-credential-04", "credential", "filipino_english", "warm", (
        "Malugod naming kinikilala si {NAME} sa pagkumpleto ng {CERTIFICATION} mula sa {ISSUER}.",
        "Natapos ang kurso noong {YEAR}, at ang tagumpay na ito ay bunga ng masigasig na pagsisikap sa bawat sesyon.",
    ), "Malugod na ibinigay noong {ISSUE_DATE} bilang patunay ng pagkumpleto."),
    _s("script-credential-05", "credential", "english", "terse", (
        "{NAME} completed {CERTIFICATION} at {ISSUER}.",
        "Completed in {YEAR}.",
    ), "Proof of completion, issued {ISSUE_DATE}."),
    _s("script-credential-06", "credential", "filipino_english", "terse", (
        "Natapos ni {NAME} ang {CERTIFICATION} sa {ISSUER}.",
        "Taon ng pagkumpleto: {YEAR}.",
    ), "Patunay ng pagkumpleto, ibinigay noong {ISSUE_DATE}."),
    _s("script-credential-07", "credential", "english", "formal", (
        "Please note that {NAME} satisfied the requirements for {CERTIFICATION}.",
        "Instruction came from {ISSUER}, with completion recorded in {YEAR} for the named holder.",
    ), "Issued as proof of completion on {ISSUE_DATE}."),
    _s("script-credential-08", "credential", "filipino_english", "warm", (
        "Isang sertipiko ng pagkilala para kay {NAME} sa {CERTIFICATION} ng {ISSUER}.",
        "Iginawad ito noong {YEAR} bilang pagkilala sa natapos na pagsasanay at mga natutunang kasanayan.",
    ), "Ang sertipikong ito ay ibinigay noong {ISSUE_DATE} bilang patunay ng pagkumpleto."),
)


def load_library(path: Path) -> list[WordingTemplate]:
    """Load templates from a JSONL library, skipping blank or corrupt lines."""
    library_path = Path(path)
    if not library_path.exists():
        return []
    templates: list[WordingTemplate] = []
    for line in library_path.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        try:
            row = json.loads(line)
            templates.append(
                WordingTemplate(
                    id=str(row["id"]),
                    kind=str(row["kind"]),
                    language_mix=str(row["language_mix"]),
                    tone=str(row["tone"]),
                    paragraphs=tuple(str(paragraph) for paragraph in row["paragraphs"]),
                    closing=str(row["closing"]),
                    source=str(row["source"]),
                )
            )
        except (KeyError, TypeError, ValueError):
            continue
    return templates


def append_template(path: Path, template: WordingTemplate) -> None:
    """Append one template as a JSON line, creating parent folders as needed."""
    library_path = Path(path)
    library_path.parent.mkdir(parents=True, exist_ok=True)
    row = {
        "id": template.id,
        "kind": template.kind,
        "language_mix": template.language_mix,
        "tone": template.tone,
        "paragraphs": list(template.paragraphs),
        "closing": template.closing,
        "source": template.source,
    }
    with library_path.open("a", encoding="utf-8", newline="\n") as handle:
        handle.write(json.dumps(row, ensure_ascii=False) + "\n")


def fill(
    template: WordingTemplate, facts: Mapping[str, str]
) -> tuple[tuple[str, ...], str]:
    """Fill placeholders in one pass; braces inside fact values stay untouched."""

    def replace(match: re.Match) -> str:
        return facts[match.group(1)]

    paragraphs = tuple(_PLACEHOLDER_RE.sub(replace, text) for text in template.paragraphs)
    return paragraphs, _PLACEHOLDER_RE.sub(replace, template.closing)


def _writer(template: WordingTemplate) -> str | None:
    if template.source.startswith("ai:"):
        return template.source[3:]
    return None


def template_split(template_id: str) -> str:
    """Stable split for a template id: sha1(id) mod 10 (0-6 train, 7 dev, 8-9 test)."""
    bucket = int(hashlib.sha1(template_id.encode("utf-8")).hexdigest(), 16) % 10
    if bucket <= 6:
        return "train"
    if bucket == 7:
        return "dev"
    return "test"


def choose_held_out_writer(library: Sequence[WordingTemplate], kind: str) -> str | None:
    """Per-kind held-out writer: most AI templates for kind, if two writers qualify.

    A writer qualifies only with more than six AI templates for the kind, so a
    second writer with exactly six does not qualify. Returns None otherwise.
    """
    counts = Counter(
        writer
        for template in library
        if template.kind == kind and (writer := _writer(template)) is not None
    )
    qualified = [(writer, count) for writer, count in counts.items() if count > 6]
    if len(qualified) < 2:
        return None
    return sorted(qualified, key=lambda item: (-item[1], item[0]))[0][0]


def _writer_allowed(
    template: WordingTemplate, split: str, held_out_writer: str | None
) -> bool:
    writer = _writer(template)
    if writer is None:
        return True
    if split == "test":
        return writer == held_out_writer
    return writer != held_out_writer


def eligible_with_level(
    library: Sequence[WordingTemplate],
    kind: str,
    language_mix: str,
    tone: str,
    split: str,
    held_out_writer: str | None,
) -> tuple[list[WordingTemplate], str]:
    """Return eligible templates and the fallback level that produced them.

    Templates are restricted to the requested split (dev may borrow train
    templates only when its own pool is empty at every level), then tried in
    order: exact tone and mix, any tone, any mix.
    """
    pools = [split] + (["train"] if split == "dev" else [])
    levels = (
        ("exact", lambda template: template.tone == tone and template.language_mix == language_mix),
        ("any_tone", lambda template: template.language_mix == language_mix),
        ("any_mix", lambda template: True),
    )
    for pool_split in pools:
        for level, matches in levels:
            result = [
                template
                for template in library
                if template.kind == kind
                and template_split(template.id) == pool_split
                and _writer_allowed(template, split, held_out_writer)
                and matches(template)
            ]
            if result:
                return result, level
    raise NoTemplate(
        f"No template for kind={kind} language_mix={language_mix} tone={tone} split={split}"
    )


def eligible(
    library: Sequence[WordingTemplate],
    kind: str,
    language_mix: str,
    tone: str,
    split: str,
    held_out_writer: str | None,
) -> list[WordingTemplate]:
    """Return templates for one document split, with writer and split holdouts."""
    templates, _level = eligible_with_level(
        library, kind, language_mix, tone, split, held_out_writer
    )
    return templates
