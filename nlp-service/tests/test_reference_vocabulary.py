"""Every manifest skill and job title must resolve in the bundled reference
data (exact key or alias, case-insensitive). Seeded production installs get
the same content via the Laravel ScreeningReferenceDataSeeder mirror
(Task 2 edits both copies in lockstep)."""
import json
import re
from pathlib import Path

from app.services import reference_data

MANIFEST = Path(__file__).resolve().parent.parent / "data" / "dataset_v2" / "manifest.jsonl"


def _norm(value):
    return re.sub(r"[^a-z0-9]+", " ", (value or "").lower()).strip()


def _manifest_values(key):
    values = set()
    for line in MANIFEST.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        row = json.loads(line)
        raw = row.get(key)
        if isinstance(raw, list):
            values.update(raw)
        elif raw:
            values.add(raw)
    return sorted(values)


def _resolvable(refs):
    """refs: {canonical: [aliases]} → normalized keys ∪ aliases."""
    out = set()
    for canonical, aliases in refs.items():
        out.add(_norm(canonical))
        for alias in aliases or []:
            out.add(_norm(alias))
    return out


def test_all_manifest_skills_resolve_in_bundled_skills():
    skills_ref = reference_data.effective_references(None)[0]
    printable = _resolvable(skills_ref)
    missing = [s for s in _manifest_values("skills") if _norm(s) not in printable]
    assert not missing, f"manifest skills missing from bundled skills.json: {missing}"


def test_all_manifest_job_titles_resolve_in_bundled_roles():
    roles_ref = reference_data.effective_references(None)[1]
    printable = _resolvable(roles_ref)
    # Resume rows only: supporting-doc job_title holds an employer role (COE)
    # or a course name (Certificate), not a job title.
    titles = set()
    for line in MANIFEST.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        row = json.loads(line)
        if row.get("kind") != "resume":
            continue
        for key in ("job_title", "intended_job"):
            if row.get(key):
                titles.add(row[key])
    missing = [t for t in sorted(titles) if _norm(t) not in printable]
    assert not missing, f"manifest job titles missing from bundled job_roles.json: {missing}"
