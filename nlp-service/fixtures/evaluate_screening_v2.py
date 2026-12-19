"""Live scoring/verification evaluator over dataset_v2 (plan Task 3).

Runs the 6 base resumes through POST /screening/score (via TestClient, same
contract Laravel uses) against evaluator-authored job requirements, then the
4 base supporting documents through POST /verification/supporting-document
against the matched resume's returned profile.

Gates (exit 1 on any miss):
- expected_match=strong  -> screening_status == PERFECT_FOR_THE_JOB
- expected_match=weak    -> score below every strong resume's score
- expected_verdict=match -> verification_status == VERIFIED
- expected_verdict=mismatch -> verification_status == DISCREPANCY_FOUND

Modes:
  --mode bundled   no reference_data field (NLP bundled seed JSON)
  --mode db        reference_data payload from a Laravel groupedMapping dump
                   (fixtures/db_reference.json; generate via artisan, see README)
  --mode both      run both (default)
  --full-sweep     also score all 48 manifest resume files (report only)

JOB_REQUIREMENTS below is the evaluator's own fixture, authored from HR
domain knowledge per intended job. It is deliberately NOT derived from the
applicant manifest skills (that would make scores circular).
"""
import argparse
import json
import sys
from pathlib import Path

NLP_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(NLP_ROOT))
DATA = NLP_ROOT / "data" / "dataset_v2"

JOB_REQUIREMENTS = {
    "Front Desk Receptionist": {
        "job_post_id": 1,
        "title": "Front Desk Receptionist",
        "required_skills": ["Opera PMS", "Guest Billing", "Reservations", "Concierge Service", "Cash Handling"],
        "preferred_skills": [],
        "education_level": "Bachelor's Degree",
        "experience_level": "1-3 Years",
        "required_certifications": ["TESDA Front Office Services NC II"],
        "required_information": ["name", "email", "phone"],
    },
    "Cook": {
        "job_post_id": 2,
        "title": "Cook",
        "required_skills": ["Cooking", "HACCP", "Food Sanitation", "Banquet Preparation"],
        "preferred_skills": [],
        "education_level": None,
        "experience_level": "3-5 Years",
        "required_certifications": ["TESDA Cookery NC II"],
        "required_information": ["name", "email", "phone"],
    },
    "Housekeeping Attendant": {
        "job_post_id": 3,
        "title": "Housekeeping Attendant",
        "required_skills": ["Guestroom Cleaning", "Linen Handling", "Chemical Safety", "Inspection"],
        "preferred_skills": [],
        "education_level": "High School Diploma",
        "experience_level": "1-3 Years",
        "required_certifications": [],
        "required_information": ["name", "email", "phone"],
    },
    "Bellman": {
        "job_post_id": 4,
        "title": "Bellman",
        "required_skills": ["Luggage Handling", "Guest Assistance", "Driving"],
        "preferred_skills": [],
        "education_level": "High School Diploma",
        "experience_level": "1-3 Years",
        "required_certifications": [],
        "required_information": ["name", "email", "phone"],
    },
    "Food and Beverage Supervisor": {
        "job_post_id": 5,
        "title": "Food and Beverage Supervisor",
        "required_skills": ["Team Leadership", "POS Systems", "Wine Service", "Bartending"],
        "preferred_skills": [],
        "education_level": "Bachelor's Degree",
        "experience_level": "3-5 Years",
        "required_certifications": ["TESDA Food and Beverage Services NC IV"],
        "required_information": ["name", "email", "phone"],
    },
}


def load_manifest():
    return [json.loads(l) for l in (DATA / "manifest.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]


def base_rows(manifest):
    resumes = [r for r in manifest if r["kind"] == "resume" and "variant_of" not in r]
    docs = [r for r in manifest if r["kind"] == "supporting_document" and "variant_of" not in r]
    return resumes, docs


def score_resume(client, row, reference_payload):
    requirements = JOB_REQUIREMENTS[row["intended_job"]]
    open_jobs = [req for title, req in JOB_REQUIREMENTS.items() if title != row["intended_job"]]
    with open(DATA / row["file"], "rb") as fh:
        files = {"file": (row["file"], fh)}
        data = {
            "requirements": json.dumps(requirements),
            "open_jobs": json.dumps(open_jobs),
        }
        if reference_payload is not None:
            data["reference_data"] = json.dumps(reference_payload)
        resp = client.post("/screening/score", files=files, data=data)
    if resp.status_code != 200:
        return {"file": row["file"], "error": f"HTTP {resp.status_code}: {resp.text[:300]}"}
    body = resp.json()
    return {
        "file": row["file"],
        "expected_match": row.get("expected_match"),
        "intended_job": row["intended_job"],
        "match_score": body.get("match_score"),
        "screening_status": body.get("screening_status"),
        "alternative_job": (body.get("alternative_job") or {}).get("title"),
        "profile": body.get("profile") or {},
    }


def verify_document(client, row, profile, reference_payload):
    with open(DATA / row["file"], "rb") as fh:
        files = {"file": (row["file"], fh)}
        data = {"doc_type": row["doc_type"], "resume_profile": json.dumps(profile)}
        if reference_payload is not None:
            data["reference_data"] = json.dumps(reference_payload)
        resp = client.post("/verification/supporting-document", files=files, data=data)
    if resp.status_code != 200:
        return {"file": row["file"], "error": f"HTTP {resp.status_code}: {resp.text[:300]}"}
    body = resp.json()
    return {
        "file": row["file"],
        "expected_verdict": row.get("expected_verdict"),
        "verification_status": body.get("verification_status"),
        "matches_resume": row.get("matches_resume"),
    }


def run_mode(client, mode, reference_payload, manifest, full_sweep=False):
    resumes, docs = base_rows(manifest)
    failures = []
    print(f"\n=== MODE: {mode} ===")
    scored = []
    profiles = {}
    for row in resumes:
        result = score_resume(client, row, reference_payload)
        scored.append(result)
        profiles[row["file"]] = result.get("profile") or {}
        print(f"{result['file']}: score={result.get('match_score')} status={result.get('screening_status')} "
              f"alt={result.get('alternative_job')} expected={result.get('expected_match')}{result.get('error', '')}")
        if result.get("error"):
            failures.append(f"{result['file']}: {result['error']}")
        elif result.get("expected_match") == "strong" and result.get("screening_status") != "PERFECT_FOR_THE_JOB":
            failures.append(f"{result['file']}: strong resume status={result.get('screening_status')} (expected PERFECT_FOR_THE_JOB)")
    strong_scores = [r["match_score"] for r in scored if r.get("expected_match") == "strong" and isinstance(r.get("match_score"), (int, float))]
    for r in scored:
        if r.get("expected_match") == "weak" and strong_scores and isinstance(r.get("match_score"), (int, float)):
            if not r["match_score"] < min(strong_scores):
                failures.append(f"{r['file']}: weak score {r['match_score']} not below min strong {min(strong_scores)}")

    verified = []
    for row in docs:
        profile = profiles.get(row.get("matches_resume") or "", {})
        result = verify_document(client, row, profile, reference_payload)
        verified.append(result)
        print(f"{result['file']}: verdict={result.get('verification_status')} expected={result.get('expected_verdict')}{result.get('error', '')}")
        if result.get("error"):
            failures.append(f"{result['file']}: {result['error']}")
            continue
        expected_status = "VERIFIED" if row.get("expected_verdict") == "match" else "DISCREPANCY_FOUND"
        if result.get("verification_status") != expected_status:
            failures.append(f"{result['file']}: verdict {result.get('verification_status')} != expected {expected_status}")

    if full_sweep:
        print("\n--- FULL SWEEP (report only, all manifest resumes) ---")
        sweep = [r for r in manifest if r["kind"] == "resume" and "variant_of" in r]
        for row in sweep:
            result = score_resume(client, row, reference_payload)
            print(f"{result['file']}: score={result.get('match_score')} status={result.get('screening_status')} intended={result.get('intended_job')}{result.get('error', '')}")

    print(f"=== MODE {mode}: {'PASS' if not failures else 'FAIL'} ({len(failures)} failures) ===")
    for f in failures:
        print(f"  FAIL {f}")

    structured = {
        "mode": mode,
        "pass": not failures,
        "failures": failures,
        "resumes": [
            {k: r.get(k) for k in ("file", "match_score", "screening_status", "alternative_job", "expected_match", "intended_job", "error")}
            for r in scored
        ],
        "documents": [
            {k: r.get(k) for k in ("file", "verification_status", "expected_verdict", "matches_resume", "error")}
            for r in verified
        ],
    }
    return failures, structured


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--mode", choices=["bundled", "db", "both"], default="both")
    parser.add_argument("--full-sweep", action="store_true")
    parser.add_argument("--limit", type=int, default=0, help="limit base resumes per mode (smoke runs)")
    parser.add_argument("--json", action="store_true", help="print a single JSON report (for the tester UI)")
    args = parser.parse_args()

    from fastapi.testclient import TestClient
    from app.main import app

    manifest = load_manifest()
    if args.limit:
        resumes, docs = base_rows(manifest)
        keep = {r["file"] for r in resumes[: args.limit]}
        manifest = [r for r in manifest if r["kind"] != "resume" or r["file"] in keep or "variant_of" in r]

    modes = []
    if args.mode in ("bundled", "both"):
        modes.append(("bundled", None))
    if args.mode in ("db", "both"):
        db_path = Path(__file__).resolve().parent / "db_reference.json"
        if not db_path.exists():
            print(f"DB mode needs {db_path} (Laravel groupedMapping dump). See fixtures/README in dataset README.")
            return 2
        modes.append(("db", json.loads(db_path.read_text(encoding="utf-8"))))

    all_failures = []
    structured_modes = {}
    with TestClient(app) as client:
        for mode, payload in modes:
            if args.json:
                import contextlib
                import io

                with contextlib.redirect_stdout(io.StringIO()):
                    failures, structured = run_mode(client, mode, payload, manifest, full_sweep=args.full_sweep)
            else:
                failures, structured = run_mode(client, mode, payload, manifest, full_sweep=args.full_sweep)
            structured_modes[mode] = structured
            all_failures.extend(failures)

    if args.json:
        print(json.dumps({
            "modes": structured_modes,
            "overall_pass": not all_failures,
            "failures": all_failures,
        }))
    else:
        print(f"\nOVERALL: {'PASS' if not all_failures else 'FAIL'} ({len(all_failures)} failures)")
    return 1 if all_failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
