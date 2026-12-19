# NLP per-service test pages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One dev-only frontend page per NLP service, each sending only that service's inputs and showing the raw JSON result.

**Architecture:** Five thin FastAPI routes wrap the services that have no endpoint (`preprocessing`, `profile_builder`, `matching`, `credential_verification`, `verification_scoring`). The other four pages reuse existing NLP routes. One shared React console component renders every page; nine route files configure it.

**Tech Stack:** FastAPI + Pydantic (Python 3.11), React 18 + TanStack Router + TypeScript, Tailwind UI components already in `frontend/src/components/ui/`.

**Spec:** `docs/superpowers/specs/2026-11-20-nlp-service-test-pages-design.md`

## Global Constraints

- Pages call the NLP service directly at `http://127.0.0.1:8001`; no Laravel route is added or changed.
- The NLP service must not change any existing route's request or response shape.
- No new frontend or backend dependency.
- Existing endpoints reused verbatim: `/extract-document`, `/ner/extract-entities`, `/screening/analyze-text`, `/screening/reclassify`.
- New route names are exactly: `/debug/preprocess`, `/debug/profile`, `/debug/match`, `/debug/credentials`, `/debug/verification-score`.
- Frontend route filenames are exactly the nine in the spec; URLs derive from the filenames.
- Test command for Python is `nlp-service/.venv/Scripts/python.exe -m unittest ...` (no pytest in the venv).
- Typecheck command is `npx tsc --noEmit` from `frontend/`.

## Review Focus

- **Invalid JSON in a JSON field.** A user typing a trailing comma must get an inline message naming the field, and no request must be sent. Pinned in Task 2.
- **NLP service offline.** The page must say which URL failed, not throw an unhandled error or render nothing. Pinned in Task 2.
- **Non-2xx response.** FastAPI 422 bodies must be shown as text; a missing `detail` must not render `undefined`. Pinned in Task 2.
- **Empty optional JSON field.** An empty textarea must be omitted from the request body so service defaults apply, not sent as `""` or `null`. Pinned in Task 2.
- **Zero values.** `match_score: 0` and an empty array `[]` must survive the request; a falsy check must not drop them. Pinned in Task 2.
- **Unexpected response keys.** Results are rendered as pretty JSON, not through a fixed schema, so new service fields never crash a page. Pinned in Task 2.

---

### Task 1: Five NLP debug routes

**Files:**
- Modify: `nlp-service/app/main.py` (add imports, request models, five routes after `/screening/reclassify`; add the routes to the module docstring list)
- Test: `nlp-service/tests/test_debug_routes.py`

**Interfaces:**
- Consumes: `preprocessing.preprocess(raw_text: str) -> dict`; `reference_data.effective_references(override) -> tuple`; `profile_builder.build_profile(extraction: dict, references=None) -> dict`; `profile_builder.validate(profile, required_information=None, malformed_emails=None) -> dict`; `matching.parse_requirements(requirements: dict, references=None) -> dict`; `matching.match_profile_to_requirements(profile, validation, requirements, weights_override=None, required_coverage_min_override=None) -> dict`; `credential_verification.verify_credentials(profile, extraction) -> dict`; `verification_scoring.aggregate_document_verifications(documents) -> dict`; `verification_scoring.apply_document_evidence(match_score: float, aggregate) -> float`; `verification_scoring.summarize_evidence(aggregate, resume_score, final_score) -> str`; `_safe(fn)`.
- Produces:
  - `POST /debug/preprocess` body `{text: str}` → `{success, cleaned_text, original_length, cleaned_length}`
  - `POST /debug/profile` body `{extraction: dict, required_information: list | None, reference_data: dict | None}` → `{success, profile, validation}`
  - `POST /debug/match` body `{profile: dict, validation: dict, requirements: dict, reference_data: dict | None, weights: dict | None, required_coverage_min: float | None}` → `{success, parsed_requirements, match}`
  - `POST /debug/credentials` body `{profile: dict, extraction: dict}` → `{success, verification}`
  - `POST /debug/verification-score` body `{document_verifications: list, match_score: float | None}` → `{success, aggregate, resume_score, final_score, summary}`

- [ ] **Step 1: Write the failing test**

Create `nlp-service/tests/test_debug_routes.py`:

```python
"""Smoke tests for the per-service debug routes used by the test pages."""
import unittest

from fastapi.testclient import TestClient

from app.main import app

EXTRACTION = {
    "name": "Juan Dela Cruz",
    "emails": ["juan@example.com"],
    "phones": ["09171234567"],
    "skills_raw": ["Customer Service"],
    "job_titles_raw": ["Front Desk Agent"],
    "certifications_raw": [],
    "education": ["Bachelor of Science in Hospitality Management"],
    "work_history": [],
    "estimated_years_experience": 3,
}

PROFILE = {
    "personal_information": {"name": "Juan Dela Cruz", "email": "juan@example.com", "phone": "09171234567"},
    "education": ["Bachelor of Science in Hospitality Management"],
    "work_experience": [],
    "skills": ["Customer Service"],
    "certifications": [],
    "estimated_years_experience": 3,
}

VALIDATION = {
    "skill_analysis": {"recognized": ["Customer Service"], "unrecognized": []},
    "missing_information": [],
    "credential_analysis": [],
}

REQUIREMENTS = {
    "title": "Front Desk Agent",
    "required_skills": ["Customer Service"],
    "preferred_skills": [],
    "education_level": "Bachelor's Degree",
    "experience_level": "1 year",
}


class DebugRoutesTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app)

    def test_preprocess_returns_cleaned_text(self):
        response = self.client.post("/debug/preprocess", json={"text": "JUAN  DELA\n\nCRUZ"})
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertTrue(body["success"])
        self.assertIn("cleaned_text", body)

    def test_profile_returns_profile_and_validation(self):
        response = self.client.post(
            "/debug/profile",
            json={"extraction": EXTRACTION, "required_information": None, "reference_data": None},
        )
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertTrue(body["success"])
        self.assertEqual(body["profile"]["personal_information"]["email"], "juan@example.com")
        self.assertIn("missing_information", body["validation"])

    def test_match_returns_score_breakdown(self):
        response = self.client.post(
            "/debug/match",
            json={
                "profile": PROFILE,
                "validation": VALIDATION,
                "requirements": REQUIREMENTS,
                "reference_data": None,
                "weights": None,
                "required_coverage_min": None,
            },
        )
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertTrue(body["success"])
        self.assertIn("match_score", body["match"])
        self.assertIn("score_breakdown", body["match"])

    def test_credentials_returns_verification(self):
        response = self.client.post(
            "/debug/credentials",
            json={"profile": PROFILE, "extraction": EXTRACTION},
        )
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertTrue(body["success"])
        self.assertIn("warning_count", body["verification"])

    def test_verification_score_aggregates_documents(self):
        response = self.client.post(
            "/debug/verification-score",
            json={
                "document_verifications": [
                    {
                        "applicant_document_id": 1,
                        "doc_type": "COE",
                        "verification_status": "VERIFIED",
                        "verification_result": {"checks": {}},
                    }
                ],
                "match_score": 80.0,
            },
        )
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertTrue(body["success"])
        self.assertEqual(body["resume_score"], 80.0)
        self.assertIn("per_document", body["aggregate"])
```

- [ ] **Step 2: Run the test and confirm it fails**

Run from `nlp-service/`:

```
.venv/Scripts/python.exe -m unittest tests.test_debug_routes -v
```

Expected: FAIL — each test gets HTTP 404 because the routes do not exist yet.

- [ ] **Step 3: Implement the five routes in `nlp-service/app/main.py`**

Add `credential_verification`, `profile_builder`, and `verification_scoring` to the existing `from app.services import ...` lines (keep `matching`, `preprocessing`, `reference_data`).

Add five Pydantic models and five route functions after `screening_reclassify`. Signatures:

```python
class PreprocessRequest(BaseModel):
    text: str

class ProfileRequest(BaseModel):
    extraction: dict
    required_information: list | None = None
    reference_data: dict | None = None

class MatchRequest(BaseModel):
    profile: dict
    validation: dict
    requirements: dict
    reference_data: dict | None = None
    weights: dict | None = None
    required_coverage_min: float | None = None

class CredentialsRequest(BaseModel):
    profile: dict
    extraction: dict

class VerificationScoreRequest(BaseModel):
    document_verifications: list = []
    match_score: float | None = None
```

Route bodies call `_safe` and return the shapes in Interfaces. Two details the services require:

- `/debug/match` must normalise the two validation keys `matching` reads directly, so a hand-written validation blob works:

```python
validation = dict(request.validation or {})
validation.setdefault("skill_analysis", {"recognized": [], "unrecognized": []})
validation.setdefault("missing_information", [])
```

- `/debug/verification-score` defaults `match_score` to `0.0` only when it is `None`; a supplied `0` must stay `0`:

```python
resume_score = 0.0 if request.match_score is None else float(request.match_score)
aggregate = verification_scoring.aggregate_document_verifications(request.document_verifications)
final_score = verification_scoring.apply_document_evidence(resume_score, aggregate)
summary = verification_scoring.summarize_evidence(aggregate, resume_score, final_score)
```

Add the five routes to the module docstring's endpoint list, one line each.

- [ ] **Step 4: Run the test and confirm it passes**

Run from `nlp-service/`:

```
.venv/Scripts/python.exe -m unittest tests.test_debug_routes -v
```

Expected: 5 tests, `OK`.

- [ ] **Step 5: Commit**

```bash
git add nlp-service/app/main.py nlp-service/tests/test_debug_routes.py
git commit -m "feat(nlp): add per-service debug routes for test pages"
```

---

### Task 2: NLP base URL and shared test console

**Files:**
- Modify: `frontend/src/lib/api.ts` (next to `API_BASE_URL`)
- Create: `frontend/src/components/nlp-test-console.tsx`

**Interfaces:**
- Consumes: `Textarea` from `@/components/ui/textarea`, `Button`, `Card`, `CardContent`, `Input` from `@/components/ui/`, `cn` from `@/lib/utils`.
- Produces:
  - `export const NLP_BASE_URL: string`
  - `export type NlpTestField = { key: string; label: string; kind: "text" | "json" | "number" | "file"; rows?: number; placeholder?: string; defaultValue?: string; required?: boolean }`
  - `export type NlpTestConsoleProps = { title: string; description: string; endpoint: string; fields: NlpTestField[]; accept?: string }`
  - `export function NlpTestConsole(props: NlpTestConsoleProps): JSX.Element`

- [ ] **Step 1: Add the base URL constant**

In `frontend/src/lib/api.ts`, directly after `export const API_BASE_URL = BASE_URL;`:

```ts
/** Python NLP service root. Routes are mounted at "/" (no /v1 prefix). */
export const NLP_BASE_URL =
  (import.meta.env["VITE_NLP_BASE_URL"] as string) || "http://127.0.0.1:8001";
```

- [ ] **Step 2: Create the console component**

Create `frontend/src/components/nlp-test-console.tsx` with the exports above and this behaviour:

1. One controlled value per field in a `Record<string, string>`; `file` fields keep a `File | null` in separate state.
2. Submit:
   - If any field is `file`, build `FormData` and append every non-empty field (files as files).
   - Otherwise build a plain object: `json` fields run `JSON.parse`; `number` fields run `Number(...)` and keep `0`; `text` fields pass the string. Skip fields whose trimmed value is `""` (Review Focus: empty optional field).
   - An invalid JSON field sets `fieldErrors[key] = "Invalid JSON"` and returns before any `fetch`.
3. `fetch(`${NLP_BASE_URL}${endpoint}`, { method: "POST", body, headers: body instanceof FormData ? undefined : { "Content-Type": "application/json", Accept: "application/json" } })`.
4. On network throw: show `Could not reach ${NLP_BASE_URL}${endpoint}. Start the NLP service and try again.`
5. On non-2xx: show `HTTP ${status}` plus `await response.text()`; never assume `detail` exists.
6. On success: show `JSON.stringify(body, null, 2)` in a `<pre className="... whitespace-pre-wrap font-mono text-xs">`, plus elapsed milliseconds and a Copy button (`navigator.clipboard.writeText`).
7. Reset the result/error at the start of every run; disable Run while running.
8. No fixed response schema: render whatever keys come back.

- [ ] **Step 3: Typecheck**

Run from `frontend/`:

```
npx tsc --noEmit
```

Expected: no errors from the new file.

- [ ] **Step 4: Commit**

```bash
git add frontend/src/lib/api.ts frontend/src/components/nlp-test-console.tsx
git commit -m "feat(frontend): add NLP base URL and shared test console"
```

---

### Task 3: Text-input pages

**Files:**
- Create: `frontend/src/routes/test-nlp-preprocessing.tsx`
- Create: `frontend/src/routes/test-nlp-text-extraction.tsx`
- Create: `frontend/src/routes/test-nlp-entity-extraction.tsx`

**Interfaces:**
- Consumes: `NlpTestConsole`, `NlpTestField` from `@/components/nlp-test-console`; `createFileRoute` from `@tanstack/react-router`.

- [ ] **Step 1: Create the three route files**

Each file follows this shape (only the constants differ):

```tsx
import { createFileRoute } from "@tanstack/react-router";

import { NlpTestConsole } from "@/components/nlp-test-console";

export const Route = createFileRoute("/test-nlp-preprocessing")({
  component: Page,
});

function Page() {
  return (
    <NlpTestConsole
      title="Preprocessing"
      description="Cleans raw extracted text before NER."
      endpoint="/debug/preprocess"
      fields={[{ key: "text", label: "Raw text", kind: "text", rows: 12, required: true }]}
    />
  );
}
```

Page values:

| File | `createFileRoute` id | endpoint | fields | accept |
|---|---|---|---|---|
| `test-nlp-preprocessing.tsx` | `/test-nlp-preprocessing` | `/debug/preprocess` | text | — |
| `test-nlp-text-extraction.tsx` | `/test-nlp-text-extraction` | `/extract-document` | file | `.pdf,.doc,.docx,.png,.jpg,.jpeg,.webp,.bmp,.gif,.tiff,.tif,.txt` |
| `test-nlp-entity-extraction.tsx` | `/test-nlp-entity-extraction` | `/ner/extract-entities` | text | — |

Descriptions: preprocessing "Cleans raw text (whitespace, ligatures, mojibake, OCR repairs)."; text extraction "Reads text from a file (PDF/DOCX/image OCR). This is the input stage."; entity extraction "Runs preprocessing, then spaCy NER and regex extraction. Output can be pasted into the Profile Builder page."

- [ ] **Step 2: Typecheck**

Run from `frontend/`:

```
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Verify in the browser**

Start NLP (`cd nlp-service && .venv/Scripts/python.exe -m uvicorn app.main:app --port 8001`) and the frontend (`cd frontend && npm run dev`). Open each of the three routes and run one request:

- `/test-nlp-preprocessing` with `JUAN  DELA\n\nCRUZ` → `cleaned_text` returned.
- `/test-nlp-text-extraction` with a PDF/DOCX → `text` and `page_count`.
- `/test-nlp-entity-extraction` with resume text → `entities` and `sections_detected`.

- [ ] **Step 4: Commit**

```bash
git add frontend/src/routes/test-nlp-preprocessing.tsx frontend/src/routes/test-nlp-text-extraction.tsx frontend/src/routes/test-nlp-entity-extraction.tsx
git commit -m "feat(frontend): add preprocessing, text extraction and entity test pages"
```

---

### Task 4: Profile, matching and verification pages

**Files:**
- Create: `frontend/src/routes/test-nlp-profile-builder.tsx`
- Create: `frontend/src/routes/test-nlp-matching.tsx`
- Create: `frontend/src/routes/test-nlp-credential-verification.tsx`
- Create: `frontend/src/routes/test-nlp-verification-scoring.tsx`

**Interfaces:**
- Consumes: same as Task 3.

- [ ] **Step 1: Create the four route files**

Same shape as Task 3. Page values:

| File | route id | endpoint | fields |
|---|---|---|---|
| `test-nlp-profile-builder.tsx` | `/test-nlp-profile-builder` | `/debug/profile` | extraction (json), required_information (json) |
| `test-nlp-matching.tsx` | `/test-nlp-matching` | `/debug/match` | profile (json), validation (json), requirements (json), weights (json) |
| `test-nlp-credential-verification.tsx` | `/test-nlp-credential-verification` | `/debug/credentials` | profile (json), extraction (json) |
| `test-nlp-verification-scoring.tsx` | `/test-nlp-verification-scoring` | `/debug/verification-score` | document_verifications (json), match_score (number) |

Field hints (use as `placeholder`):

- `profile-builder`: extraction placeholder `{"name": "...", "emails": ["..."], "phones": ["..."], "skills_raw": [], "education": [], "work_history": [], "estimated_years_experience": 0}`; required_information placeholder `["name", "email", "phone"]`.
- `matching`: validation placeholder `{"skill_analysis": {"recognized": [], "unrecognized": []}, "missing_information": [], "credential_analysis": []}`; requirements placeholder `{"title": "...", "required_skills": [], "preferred_skills": [], "education_level": "...", "experience_level": "1 year"}`; weights placeholder `{"skills": 0.4, "experience": 0.3, "education": 0.2, "certifications": 0.1}`.
- `credential-verification`: profile and extraction as above.
- `verification-scoring`: document_verifications placeholder `[{"applicant_document_id": 1, "doc_type": "COE", "verification_status": "VERIFIED", "verification_result": {"checks": {}}}]`; match_score placeholder `80`.

Descriptions must say which earlier page produces the pasted input (entity → profile → matching/credentials).

- [ ] **Step 2: Typecheck**

Run from `frontend/`:

```
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Verify in the browser**

With NLP and frontend running, check:

- `/test-nlp-profile-builder`: paste the entity page's result as `extraction` → `profile` and `validation` returned.
- `/test-nlp-matching`: paste that `profile` and `validation`, add requirements → `match_score` and `score_breakdown`.
- `/test-nlp-credential-verification`: paste `profile` + entity output → `warning_count` and `flags`.
- `/test-nlp-verification-scoring`: one VERIFIED COE and `match_score` 80 → `final_score` >= 80 and `aggregate.per_document` present. Repeat with `match_score` 0 and confirm the request shows `0`, not omitted.

- [ ] **Step 4: Commit**

```bash
git add frontend/src/routes/test-nlp-profile-builder.tsx frontend/src/routes/test-nlp-matching.tsx frontend/src/routes/test-nlp-credential-verification.tsx frontend/src/routes/test-nlp-verification-scoring.tsx
git commit -m "feat(frontend): add profile, matching and verification test pages"
```

---

### Task 5: Screening and pipeline pages, full verification

**Files:**
- Create: `frontend/src/routes/test-nlp-screening.tsx`
- Create: `frontend/src/routes/test-nlp-pipeline.tsx`

**Interfaces:**
- Consumes: same as Task 3.

- [ ] **Step 1: Create the two route files**

| File | route id | endpoint | fields |
|---|---|---|---|
| `test-nlp-screening.tsx` | `/test-nlp-screening` | `/screening/reclassify` | profile (json), validation (json), requirements (json), open_jobs (json), document_verifications (json), screening_settings (json) |
| `test-nlp-pipeline.tsx` | `/test-nlp-pipeline` | `/screening/analyze-text` | text (text), requirements (json), open_jobs (json), document_verifications (json) |

Descriptions: screening "Re-runs only the classification stage on stored profile + validation. No OCR."; pipeline "Full pipeline: preprocess → extract → profile → validate → credentials → classify."

- [ ] **Step 2: Typecheck**

Run from `frontend/`:

```
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Verify all nine pages in the browser**

With NLP and frontend running, open every route and run one request each:

```
/test-nlp-preprocessing
/test-nlp-text-extraction
/test-nlp-entity-extraction
/test-nlp-profile-builder
/test-nlp-matching
/test-nlp-credential-verification
/test-nlp-verification-scoring
/test-nlp-screening
/test-nlp-pipeline
```

Then confirm the four Review Focus behaviours on any JSON page:

- Type `{bad json` → inline "Invalid JSON", no request in the network tab.
- Stop the NLP service and run → message naming `http://127.0.0.1:8001<endpoint>`.
- Send a payload that triggers 422 → `HTTP 422` plus the response body.
- Leave an optional JSON field empty → the field is absent from the request body.

- [ ] **Step 4: Run the Python test suite**

Run from `nlp-service/`:

```
.venv/Scripts/python.exe -m unittest discover -s tests -v
```

Expected: all tests pass, including the five debug-route tests.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/routes/test-nlp-screening.tsx frontend/src/routes/test-nlp-pipeline.tsx
git commit -m "feat(frontend): add screening and pipeline test pages"
```
