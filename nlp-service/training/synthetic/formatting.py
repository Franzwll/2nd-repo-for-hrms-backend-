"""Deterministic formatting and contact validation helpers."""
from __future__ import annotations

from datetime import date
import random
import re
import unicodedata

_MONTH_ABBR = (
    "",
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
)
_MONTH_FULL = (
    "",
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
)

_PHONE_RE = re.compile(r"^09\d{2}-\d{3}-\d{4}\Z")
_EMAIL_RE = re.compile(r"^[\w.+-]+@[\w-]+\.[\w.]+\Z")


def format_date(d: date | None, fmt: str) -> str:
    """Format a date according to style (`mon_yyyy`, `month_yyyy`, `mm_yyyy`, `iso`)."""
    if d is None:
        return "Present"
    if fmt == "mon_yyyy":
        return f"{_MONTH_ABBR[d.month]} {d.year}"
    if fmt == "month_yyyy":
        return f"{_MONTH_FULL[d.month]} {d.year}"
    if fmt == "mm_yyyy":
        return f"{d.month:02d}/{d.year}"
    if fmt == "iso":
        return f"{d.year:04d}-{d.month:02d}"
    raise ValueError(f"Unsupported date format: {fmt!r}")


def format_name(first: str, middle: str, last: str, fmt: str) -> str:
    """Format a person's full name according to the style template."""
    mi = f"{middle[0]}." if middle else ""
    if fmt == "first_mi_last":
        return f"{first} {mi} {last}" if mi else f"{first} {last}"
    if fmt == "first_middle_last":
        return f"{first} {middle} {last}" if middle else f"{first} {last}"
    if fmt == "last_comma_first_mi":
        return f"{last}, {first} {mi}" if mi else f"{last}, {first}"
    if fmt == "first_last":
        return f"{first} {last}"
    raise ValueError(f"Unsupported name format: {fmt!r}")


def _ascii_slug(value: str) -> str:
    normalized = unicodedata.normalize("NFKD", value)
    ascii_only = normalized.encode("ascii", "ignore").decode("ascii").lower()
    return re.sub(r"[^a-z0-9]+", "", ascii_only)


def make_email(first: str, last: str, rng: random.Random) -> str:
    """Build a valid fictional ASCII `@example.com` email address."""
    f_slug = _ascii_slug(first) or "applicant"
    l_slug = _ascii_slug(last) or "user"
    sep = rng.choice((".", "_", ""))
    suffix = "" if rng.random() < 0.4 else str(rng.randint(1, 999))
    return f"{f_slug}{sep}{l_slug}{suffix}@example.com"


def make_phone(rng: random.Random) -> str:
    """Build a valid synthetic Philippine mobile number (`09XX-555-XXXX`)."""
    prefix = rng.randint(0, 99)
    tail = rng.randint(0, 9999)
    return f"09{prefix:02d}-555-{tail:04d}"


def break_phone(phone: str, rng: random.Random) -> str:
    """Return a malformed phone variant guaranteed to fail `is_valid_phone`."""
    variants = (
        phone[:-2],
        f"08{phone[2:]}" if len(phone) >= 2 else "0800-555-0000",
        f"{phone}9",
        f"{phone[:-1]}X" if phone else "0917-555-000X",
    )
    return rng.choice(variants)


def break_email(email: str, rng: random.Random) -> str:
    """Return a malformed email variant guaranteed to fail `is_valid_email`."""
    variants = (
        email.replace("@", ""),
        email.rsplit(".", 1)[0],
        email.replace("@", " @"),
        email.replace("@", "@@"),
    )
    return rng.choice(variants)


def is_valid_phone(s: str) -> bool:
    """Return True if `s` matches `09XX-XXX-XXXX`."""
    return bool(_PHONE_RE.match(s))


def is_valid_email(s: str) -> bool:
    """Return True if `s` matches the expected email syntax."""
    return bool(_EMAIL_RE.match(s))
