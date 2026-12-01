"""Adapter delegating skill and certification dictionary lookups to reference_data."""
from __future__ import annotations

from functools import lru_cache
from typing import Literal

from app.services import reference_data as refdata


def is_in_dictionary(kind: Literal["skill", "certification"], name: str) -> bool:
    """Return True if `name` is RECOGNIZED by the NLP service's reference classifier."""
    if kind == "skill":
        reference = refdata.skills_reference()
    elif kind == "certification":
        reference = refdata.certifications_reference()
    else:
        raise ValueError(f"Unsupported reference kind: {kind!r}")

    if not name or not name.strip():
        return False
    classified = refdata.classify_items([name], reference)
    return bool(classified["recognized"])


@lru_cache(maxsize=1)
def canonical_skills() -> frozenset[str]:
    """Return the frozenset of canonical skill names from skills.json."""
    return frozenset(refdata.skills_reference().keys())
