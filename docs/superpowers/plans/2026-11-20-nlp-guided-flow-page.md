# Guided NLP flow page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One page that runs the resume lane and the supporting-document lane stage by stage, then shows the final blended screening score.

**Architecture:** Two new FastAPI debug routes expose the full extraction dict and text-in document comparison. A typed client module calls the eleven NLP endpoints in order. One page renders two lanes of stage cards and two score panels.

**Tech Stack:** FastAPI + Pydantic, React 18 + TanStack Router + TypeScript, existing `Card`/`Button`/`Input`/`Textarea` components.

**Spec:** `docs/superpowers/specs/2026-11-20-nlp-guided-flow-page-design.md`

## Global Constraints

- NLP calls go directly to `NLP_BASE_URL` (`http://127.0.0.1:8001`). No Laravel changes.
- Existing routes keep their request and response shapes.
- No new dependency.
- Files are dropped first; the document type is identified from content, then editable.
- Python tests run with `python -m unittest` from `nlp-service/` (the checked-in `.venv` is broken).
- Typecheck with `npx tsc --noEmit` from `frontend/`; only the 5 pre-existing `_landing/about.tsx` errors are allowed.

## Review Focus

- **Dropping a file with no Run pressed.** Identify must run on drop; nothing else may run early. Pinned in Task 3.
- **A stage failing mid-lane.** The failing card turns red, later cards stay pending, the final score does not run on partial data. Pinned in Task 3.
- **Document type "Others".** Classification must still let the user pick COE/Certificate/Credential. Pinned in Task 3.
- **Zero and empty values.** A score of 0 and an empty checks map must render as 0 / "no checks", never blank. Pinned in Task 3.
- **Re-running one lane.** Final decision must use the latest lane results, not stale state. Pinned in Task 3.

---

### Task 1: Two debug routes

**Files:**
- Modify: `nlp-service/app/main.py`
- Test: `nlp-service/tests/test_debug_routes.py`

**Interfaces:**
- Consumes: `entity_extraction.get_extractor().extract(text) -> dict`; `document_verification.verify_supporting_document(text, doc_type, profile, reference_data=None) -> dict`; `_safe(fn)`.
- Produces:
  - `POST /debug/extract` body `{text: str}` → the full extraction dict plus `success: true`.
  - `POST /debug/document-verification` body `{text: str, doc_type: str, profile: dict, reference_data: dict | None}` → `verify_supporting_document` result.

- [ ] **Step 1: Write the failing tests**

Append to `nlp-service/tests/test_debug_routes.py`:

```python
    def test_extract_returns_full_extraction(self):
        response = self.client.post(
            "/debug/extract",
            json={"text": "JUAN DELA CRUZ\njuan@example.com\n09171234567\nSkills: Customer Service"},
        )
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertTrue(body["success"])
        self.assertIn("skills_raw", body)
        self.assertIn("emails", body)

    def test_document_verification_compares_claims(self):
        response = self.client.post(
            "/debug/document-verification",
            json={
                "text": "CERTIFICATE OF EMPLOYMENT\nJuan Dela Cruz\nFront Desk Agent\nOxford Suites\nJune 2022 - Present",
                "doc_type": "COE",
                "profile": PROFILE,
                "reference_data": None,
            },
        )
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertTrue(body["success"])
        self.assertIn("verification_status", body)
        self.assertIn("checks", body)
```

- [ ] **Step 2: Run and confirm they fail**

From `nlp-service/`:

```
python -m unittest tests.test_debug_routes -v
```

Expected: the two new tests fail with `404 != 200`.

- [ ] **Step 3: Implement both routes in `nlp-service/app/main.py`**

Add after `/debug/verification-score`:

```python
class ExtractRequest(BaseModel):
    text: str


@app.post("/debug/extract")
def debug_extract(request: ExtractRequest):
    """Returns the full extraction dict, for the guided flow page."""
    return _safe(
        lambda: {
            "success": True,
            **entity_extraction.get_extractor().extract(request.text),
        }
    )


class DocumentVerificationRequest(BaseModel):
    text: str
    doc_type: str
    profile: dict
    reference_data: dict | None = None


@app.post("/debug/document-verification")
def debug_document_verification(request: DocumentVerificationRequest):
    """Compares already-extracted document text against a resume profile."""
    return _safe(
        lambda: document_verification.verify_supporting_document(
            request.text, request.doc_type, request.profile, request.reference_data
        )
    )
```

Add both to the module docstring list.

- [ ] **Step 4: Run and confirm they pass**

```
python -m unittest tests.test_debug_routes -v
```

Expected: 7 tests, OK.

- [ ] **Step 5: Commit**

```bash
git add nlp-service/app/main.py nlp-service/tests/test_debug_routes.py
git commit -m "feat(nlp): expose full extraction and text document comparison"
```

---

### Task 2: Flow client module

**Files:**
- Create: `frontend/src/lib/nlp-flow.ts`

**Interfaces:**
- Consumes: `NLP_BASE_URL` from `@/lib/api`.
- Produces: the functions and types below.

```ts
export type Json = Record<string, any>;
export type DocType = "COE" | "Certificate" | "Credential" | "Others";

export type Classification = { predicted_type: string; confidence: number };
export type ExtractionText = { text: string; page_count: number; method?: string; extension?: string; warnings?: string[] };

export async function classifyDocument(file: File): Promise<Json>;
export async function extractDocumentText(file: File): Promise<Json>;
export async function cleanText(text: string): Promise<Json>;
export async function extractEntities(text: string): Promise<Json>;
export async function buildProfile(extraction: Json): Promise<Json>;
export async function checkCredentials(profile: Json, extraction: Json): Promise<Json>;
export async function scoreResume(profile: Json, validation: Json, requirements: Json): Promise<Json>;
export async function verifyDocument(text: string, docType: DocType, profile: Json): Promise<Json>;
export async function finalDecision(profile: Json, validation: Json, requirements: Json, documentVerifications: Json[]): Promise<Json>;
```

- [ ] **Step 1: Create the module**

Rules:

- One private `post(path, body)` for JSON and `postForm(path, form)` for multipart.
- Both throw `new Error(`HTTP ${status}: ${bodyText}`)` on non-2xx and
  `new Error(`Could not reach ${NLP_BASE_URL}${path}`)` on a network failure.
- `classifyDocument` sends `file` and `is_first=false`.
- `extractDocumentText` sends `file` to `/extract-document`.
- `cleanText` → `/debug/preprocess` `{text}`.
- `extractEntities` → `/debug/extract` `{text}`.
- `buildProfile` → `/debug/profile` `{extraction}`.
- `checkCredentials` → `/debug/credentials` `{profile, extraction}`.
- `scoreResume` → `/debug/match` `{profile, validation, requirements}`.
- `verifyDocument` → `/debug/document-verification` `{text, doc_type, profile}`.
- `finalDecision` → `/screening/reclassify` `{profile, validation, requirements, document_verifications}`.

- [ ] **Step 2: Typecheck**

From `frontend/`: `npx tsc --noEmit`. Expected: no new errors.

- [ ] **Step 3: Commit**

```bash
git add frontend/src/lib/nlp-flow.ts
git commit -m "feat(frontend): add guided NLP flow client"
```

---

### Task 3: Page and stage card

**Files:**
- Create: `frontend/src/components/nlp-flow-stage.tsx`
- Create: `frontend/src/routes/test-nlp-flow.tsx`

**Interfaces:**
- Consumes: every function in `nlp-flow.ts`.
- Produces: route `/test-nlp-flow`.

- [ ] **Step 1: Create the stage card**

Props:

```ts
export type FlowStage = {
  id: string;
  label: string;
  blurb: string;
  status: "pending" | "running" | "done" | "error";
  ms?: number;
  summary?: string;
  raw?: unknown;
  error?: string;
};

export function NlpFlowStage({ stage, index }: { stage: FlowStage; index: number }): JSX.Element;
```

Render: number, label, blurb, status dot, `ms`, summary line, and a
`<details>` with `JSON.stringify(stage.raw, null, 2)` when `raw` is set.
Error state shows `stage.error` in destructive text. Pending state is dimmed.

- [ ] **Step 2: Create the page**

State: `resumeFile`, `documentFile`, `requirementsText` (default sample),
`docType`, `classification`, `resumeStages`, `documentStages`, `finalStage`,
`resumeResult` (`{profile, validation, match}`), `documentResult`
(`{verdict, checks}`), `running`.

Behaviour, in order:

1. On document drop: set the file, run `classifyDocument` immediately, fill the
   Identify card, and set `docType` from `predicted_type` when it is one of the
   three known types; keep the select editable.
2. **Run resume lane**: extract → clean → extract entities → build profile →
   credentials → score. Each step sets its card `running`, then `done` with a
   summary and raw, or `error` and stops the lane.
3. **Run document lane**: requires `resumeResult.profile`. Identify (cached
   result, no re-call) → extract → clean → compare → verdict. Stops on error.
4. **Final decision**: requires both lanes done. Calls `finalDecision` with
   `[{doc_type: docType, verification_status: verdict.verification_status,
   verification_result: verdict}]`.
5. **Run all**: resume lane, then document lane, then final. A lane error
   skips the rest.
6. Each lane button re-runs that lane and clears its downstream final card.

Layout: requirements textarea with **Load sample**; resume dropzone left,
document dropzone right with the type select under it; lanes of stage cards;
final decision card with resume score, evidence score, weight, bonus, final
score and status; then the two panels.

Score panels:

- Resume: iterate `match.score_breakdown` entries; for each show `earned / max`,
  `weight`, and whichever of `matched_required`, `missing_required`,
  `matched_preferred`, `missing_preferred`, `estimated_years`,
  `min_years_required`, `required_level`, `applicant_highest_level`,
  `matched`, `missing` exist.
- Document: iterate `verdict.checks`; each row shows `resume_value`,
  `document_value`, `result`, `match_method`, and `note` when present.

Summaries (exact format):

| Stage | Summary |
|---|---|
| Receive | `${file.name} · ${Math.round(file.size / 1024)} KB` |
| Identify | `${predicted_type} · ${Math.round(confidence * 100)}%` |
| Extract | `${method ?? "text"} · ${page_count} page(s) · ${text.length} chars` |
| Clean | `${original_length} → ${cleaned_length} chars` |
| Sections + entities | `${sections_detected.length} sections · ${entities.length} entities` |
| Organize | `${profile.skills.length} skills · ${profile.education.length} education · ${profile.work_experience.length} roles` |
| Credentials | `${warning_count} warning(s) · ${flags.length} flag(s)` |
| Resume score | `${match_score} / 100` |
| Claims | `${Object.keys(extracted_document_profile).length} fields` |
| Compare | `${match} match · ${mismatch} mismatch · ${unable} unable` |
| Verdict | `${verification_status}` |
| Final | `${resume_score} + ${score_bonus} → ${final_score} · ${screening_status}` |

Counts come from `verdict.checks[*].result`: `MATCH`, `MISMATCH`, anything else
counts as unable. Guard every array with `Array.isArray` and every number with
`Number.isFinite` so a missing field renders as `0`, not blank.

- [ ] **Step 3: Typecheck and build**

From `frontend/`: `npx tsc --noEmit` and `npx vite build`. Expected: build
succeeds; tsc shows only the 5 pre-existing `about.tsx` errors.

- [ ] **Step 4: Commit**

```bash
git add frontend/src/routeTree.gen.ts frontend/src/components/nlp-flow-stage.tsx frontend/src/routes/test-nlp-flow.tsx
git commit -m "feat(frontend): add guided NLP flow page"
```

---

### Task 4: End-to-end check

**Files:** none.

- [ ] **Step 1: Start the NLP service**

From `nlp-service/`:

```
python -m uvicorn app.main:app --port 8001
```

- [ ] **Step 2: Start the frontend**

From `frontend/`:

```
npm run dev
```

- [ ] **Step 3: Run the page in a browser**

Open `/test-nlp-flow`. Drop a resume, drop a COE, press Run all. Confirm:

- Identify fills on drop, before Run.
- Every resume card fills in order, ending on a score.
- Every document card fills, ending on a verdict.
- Final card shows resume score, bonus, final score, status.
- Both panels show per-criterion and per-check detail.

- [ ] **Step 4: Run the full Python suite**

From `nlp-service/`: `python -m unittest discover -s tests`. Expected: all pass.
