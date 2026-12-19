"""Load evaluation cases by joining rendered files with the answer keys."""
from __future__ import annotations

from collections.abc import Collection, Mapping
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any
import json

from training.synthetic.catalog import JOBS


@dataclass(frozen=True)
class EvalDocument:
    """One rendered supporting document and its expected verdict."""

    doc_id: str
    kind: str
    scorer_type: str
    path: Path
    expected_verdict: str | None
    strength: str
    mutation_tag: str
    group: str
    claim_ref: dict | None
    file_format: str
    quality_applied: str
    facts: dict = field(default_factory=dict)
    resume_facts: dict = field(default_factory=dict)


@dataclass(frozen=True)
class EvalCase:
    """One applicant: resume file, job payloads, answer key, documents."""

    applicant_id: str
    split: str
    resume_path: Path
    resume_format: str
    resume_layout: str
    resume_quality: str
    job_id: str
    requirements: dict
    open_jobs: list
    gt_outcome_resume_only: str
    gt_outcome_with_documents: str
    gt_qualification_level: Any
    gt_defects: tuple
    gt_trap_tags: tuple
    gt_gaps: dict
    text: str
    spans: tuple[dict, ...]
    skills: tuple[dict, ...]
    facts: dict
    documents: tuple[EvalDocument, ...]
    missing_claims: tuple[dict, ...]
    applicant_name: str


def _read_rows(path: Path) -> list[dict]:
    if not Path(path).exists():
        return []
    rows: list[dict] = []
    for line in Path(path).read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if isinstance(row, dict):
            rows.append(row)
    return rows


def _latest(rows: list[dict], key: str) -> dict[str, dict]:
    latest: dict[str, dict] = {}
    for row in rows:
        value = row.get(key)
        if value:
            latest[str(value)] = row
    return latest


def _requirements_for(job) -> dict:
    return {
        "job_post_id": JOBS.index(job) + 1,
        "title": job.title,
        "required_skills": list(job.required_skills),
        "preferred_skills": [],
        "education_level": job.min_education,
        "experience_level": str(job.min_experience_years),
        "required_certifications": list(job.required_certifications),
        "required_information": ["name", "email", "phone"],
    }


def _inside(data_dir: Path, candidate: Path) -> Path | None:
    resolved = candidate.resolve()
    return resolved if resolved.is_relative_to(data_dir.resolve()) else None


def load_eval_cases(
    data_dir: Path,
    split: str | None = None,
    ids: Collection[str] | None = None,
) -> tuple[list[EvalCase], list[str]]:
    """Return (cases, problems); cases sorted by applicant id."""
    data_dir = Path(data_dir)
    problems: list[str] = []

    profiles = {row["id"]: row for row in _read_rows(data_dir / "profiles.jsonl")}
    ground_truth = {row["id"]: row for row in _read_rows(data_dir / "ground_truth.jsonl")}
    results_latest = _latest(_read_rows(data_dir / "results.jsonl"), "id")
    render_latest = _latest(_read_rows(data_dir / "render_manifest.jsonl"), "id")
    coverage = {
        row["applicant_id"]: row for row in _read_rows(data_dir / "document_coverage.jsonl")
    }
    doc_latest = _latest(_read_rows(data_dir / "doc_manifest.jsonl"), "doc_id")

    plan_by_applicant: dict[str, list[dict]] = {}
    for row in _read_rows(data_dir / "document_plan.jsonl"):
        plan_by_applicant.setdefault(str(row.get("applicant_id")), []).append(row)

    labels_by_applicant: dict[str, list[dict]] = {}
    for row in _read_rows(data_dir / "skill_labels.jsonl"):
        if row.get("record") == "header":
            continue
        labels_by_applicant.setdefault(str(row.get("id")), []).append(row)

    jobs_by_id = {job.job_id: job for job in JOBS}
    wanted = set(ids) if ids is not None else None
    cases: list[EvalCase] = []

    for applicant_id in sorted(profiles):
        if wanted is not None and applicant_id not in wanted:
            continue
        profile = profiles[applicant_id]
        ground = ground_truth.get(applicant_id)
        if ground is None:
            problems.append(f"{applicant_id}: missing ground truth row")
            continue
        case_split = str((ground.get("rendering") or {}).get("split", ""))
        if split is not None and case_split != split:
            continue

        result = results_latest.get(applicant_id)
        if result is None or result.get("status") != "verified":
            status = result.get("status") if result else "missing"
            problems.append(f"{applicant_id}: resume not verified (latest status {status})")
            continue

        render = render_latest.get(applicant_id)
        if render is None or render.get("status") != "ok":
            status = render.get("status") if render else "missing"
            problems.append(f"{applicant_id}: resume render not ok (latest status {status})")
            continue
        resume_relative = render.get("path") or ""
        resume_path = _inside(data_dir, data_dir / "files" / str(resume_relative))
        if resume_path is None or not resume_path.is_file():
            problems.append(f"{applicant_id}: resume file missing or outside data dir ({resume_relative})")
            continue

        job = jobs_by_id.get(str(ground.get("applied_job_id")))
        if job is None:
            problems.append(f"{applicant_id}: unknown applied job {ground.get('applied_job_id')!r}")
            continue

        coverage_row = coverage.get(applicant_id)
        if coverage_row is None:
            problems.append(f"{applicant_id}: missing document coverage row")
            with_documents_outcome = str(ground.get("computed_outcome", ""))
            missing_claims: tuple[dict, ...] = ()
        else:
            with_documents_outcome = str(coverage_row.get("with_documents_outcome", ""))
            missing_claims = tuple(coverage_row.get("missing_claims") or ())

        documents: list[EvalDocument] = []
        for plan_row in plan_by_applicant.get(applicant_id, []):
            doc_id = str(plan_row.get("doc_id"))
            record = doc_latest.get(doc_id)
            if record is None or record.get("status") != "ok" or not record.get("path"):
                status = record.get("status") if record else "missing"
                problems.append(f"{doc_id}: planned document has no ok file (latest status {status})")
                continue
            doc_path = _inside(data_dir, data_dir / "doc_files" / str(record["path"]))
            if doc_path is None or not doc_path.is_file():
                problems.append(f"{doc_id}: document file missing or outside data dir ({record['path']})")
                continue
            documents.append(
                EvalDocument(
                    doc_id=doc_id,
                    kind=str(plan_row.get("kind", "")),
                    scorer_type=str(plan_row.get("scorer_type", "")),
                    path=doc_path,
                    expected_verdict=plan_row.get("expected_verdict"),
                    strength=str(plan_row.get("expectation_strength", "")),
                    mutation_tag=str((plan_row.get("mutation") or {}).get("tag", "")),
                    group=str((plan_row.get("mutation") or {}).get("group", "")),
                    claim_ref=plan_row.get("claim_ref"),
                    file_format=str(record.get("file_format") or plan_row.get("file_format", "")),
                    quality_applied=str(
                        record.get("quality_level_applied") or plan_row.get("quality_level", "")
                    ),
                    facts=dict(plan_row.get("facts") or {}),
                    resume_facts=dict(plan_row.get("resume_facts") or {}),
                )
            )

        person = profile.get("person") or {}
        skills = tuple(
            {
                "canonical": label.get("canonical"),
                "written_as": label.get("written_as"),
                "in_dictionary_now": bool(label.get("in_dictionary_now")),
            }
            for label in labels_by_applicant.get(applicant_id, [])
        )
        cases.append(
            EvalCase(
                applicant_id=applicant_id,
                split=case_split,
                resume_path=resume_path,
                resume_format=str(render.get("file_format", "")),
                resume_layout=str(render.get("layout", "")),
                resume_quality=str(render.get("quality_level", "")),
                job_id=job.job_id,
                requirements=_requirements_for(job),
                open_jobs=[
                    _requirements_for(other) for other in JOBS if other.job_id != job.job_id
                ],
                gt_outcome_resume_only=str(ground.get("computed_outcome", "")),
                gt_outcome_with_documents=with_documents_outcome,
                gt_qualification_level=ground.get("qualification_level"),
                gt_defects=tuple(ground.get("defects") or ()),
                gt_trap_tags=tuple(ground.get("trap_tags") or ()),
                gt_gaps=dict(ground.get("gaps") or {}),
                text=str(result.get("text") or ""),
                spans=tuple(result.get("spans") or ()),
                skills=skills,
                facts={
                    "name": person.get("full_name", ""),
                    "email": person.get("email", ""),
                    "phone": person.get("phone", ""),
                    "education": profile.get("education") or [],
                    "job_titles": [
                        experience.get("title")
                        for experience in profile.get("experience") or []
                    ],
                    "certifications": profile.get("certifications") or [],
                    "skills": [
                        skill.get("written_as") for skill in profile.get("skills") or []
                    ],
                },
                documents=tuple(documents),
                missing_claims=missing_claims,
                applicant_name=str(person.get("full_name", "")),
            )
        )

    cases.sort(key=lambda case: case.applicant_id)
    return cases, problems
