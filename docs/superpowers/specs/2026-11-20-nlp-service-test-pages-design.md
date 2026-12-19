# NLP per-service test pages — design

Date: 2026-11-20
Status: awaiting approval

## Intent

Give the team a dev-only page per NLP service, so one stage can be run with
hand-written input and its raw output inspected. Today only the full pipeline
and a few wrapped endpoints are reachable; debugging a scoring rule means
uploading a resume and reading a nested pipeline result.

This is a debugging tool. It does not change the apply flow, the screening
pipeline, or any production endpoint.

## Goals

- One frontend page per service in the requested list: `credential_verification`,
  `entity_extraction`, `matching`, `pipeline`, `preprocessing`,
  `profile_builder`, `screening`, `text_extraction`, `verification_scoring`.
- Each page sends only that service's own inputs and shows the full JSON result.
- Pages call the NLP service directly on `http://127.0.0.1:8001` (CORS is already
  `allow_origins=["*"]`), so no Laravel route changes.
- A failing stage returns the error text on the page, not a blank screen.

## Non-goals

- Auth, persistence, saved test cases, history, or accuracy scoring.
- Replacing the real screening flow or its endpoints.
- Styling beyond the existing `Card` / `Button` / `Textarea` components.
- Pages for `doc_classifier`, `document_verification`, `reference_data`, or
  `section_detection`. They are exercised indirectly by the nine pages above.

## Anti-goals

- A page that silently fills in hidden defaults. Every input is visible and
  editable.
- A page that calls the full pipeline and labels the result as one service.

## Constraints

- `nlp-service/app/services/` holds all processing logic. `app/main.py` is the
  HTTP layer; `app/config.py` holds constants.
- Nine services exist, but only four are reachable today:
  `text_extraction` (`/extract-document`), `entity_extraction`
  (`/ner/extract-entities`), `pipeline` (`/screening/analyze-text`), and
  `screening` (`/screening/reclassify`).
- `verification_scoring` has only `/verification/supporting-document`, which
  requires a file and runs extraction first. It does not expose the scoring
  function.
- Frontend routes are file-based (TanStack Router). A new file under
  `frontend/src/routes/` registers itself on the dev server.
- `frontend/src/lib/api.ts` exposes `API_BASE_URL` (Laravel). There is no NLP
  base URL constant yet.

## Approaches considered

**A. One route per missing service (chosen).** Add five small routes to
`nlp-service/app/main.py` for `preprocessing`, `profile_builder`, `matching`,
`credential_verification`, and `verification_scoring`. Reuse the four existing
routes for the rest. Each page calls exactly one service.

- Pro: true isolation; a broken stage cannot hide another.
- Pro: routes are thin wrappers around functions that already exist.
- Con: five backend additions.

**B. One `/debug/stage` dispatcher.** A single route switches on a `stage`
field.

- Pro: one backend addition.
- Con: the request model becomes a union of every service's inputs; the
  contract is loose and the route grows a dispatch table.
- Con: file-based stages need a second multipart branch.

**C. One `/debug/analyze` snapshot.** One route runs the whole pipeline and
returns every stage.

- Pro: least code.
- Con: cannot test one service alone; an early failure hides later stages.
- Con: inputs are coupled, which defeats the purpose.

Approach A was picked.

## Design

### Backend — five routes in `nlp-service/app/main.py`

All routes live next to the existing debug-friendly endpoints, use Pydantic
request models with `dict`/`list` fields, and wrap the call in `_safe` so an
internal error returns `{success: false, error}` instead of a bare 500.

| Route | Request body | Calls | Response |
|---|---|---|---|
| `POST /debug/preprocess` | `{text: str}` | `preprocessing.preprocess(text)` | `{success, cleaned_text, ...stage fields}` |
| `POST /debug/profile` | `{extraction: dict, required_information: list \| null, reference_data: dict \| null}` | `reference_data.effective_references` → `profile_builder.build_profile` → `profile_builder.validate` | `{success, profile, validation}` |
| `POST /debug/match` | `{profile: dict, validation: dict, requirements: dict, reference_data: dict \| null, weights: dict \| null, required_coverage_min: float \| null}` | `reference_data.effective_references` → `matching.parse_requirements` → `matching.match_profile_to_requirements` | `{success, parsed_requirements, match}` |
| `POST /debug/credentials` | `{profile: dict, extraction: dict}` | `credential_verification.verify_credentials` | `{success, verification}` |
| `POST /debug/verification-score` | `{document_verifications: list, match_score: float \| null}` | `verification_scoring.aggregate_document_verifications` → `apply_document_evidence` → `summarize_evidence` | `{success, aggregate, resume_score, final_score, summary}` |

Reused endpoints:

| Service | Endpoint | Body |
|---|---|---|
| `text_extraction` | `POST /extract-document` | multipart `file` |
| `entity_extraction` | `POST /ner/extract-entities` | `{text}` (this endpoint also preprocesses) |
| `pipeline` | `POST /screening/analyze-text` | `{text, requirements?, open_jobs?, reference_data?, document_verifications?}` |
| `screening` | `POST /screening/reclassify` | `{profile, validation, requirements?, open_jobs?, document_verifications?, screening_settings?, reference_data?}` |

`profile_builder.build_profile` takes an extraction dict, which is awkward to
hand-write. The page therefore exposes two textareas: `extraction` (JSON) and
`required_information` (JSON, optional). The entity page output can be pasted
straight in.

### Frontend

**Base URL.** Add to `frontend/src/lib/api.ts`:

```ts
export const NLP_BASE_URL =
  (import.meta.env["VITE_NLP_BASE_URL"] as string) || "http://127.0.0.1:8001";
```

**Shared console.** `frontend/src/components/nlp-test-console.tsx` renders the
whole page body: title, description, one labelled input per field, a Run button,
elapsed time, and a `<pre>` with pretty-printed JSON.

```ts
type Field = {
  key: string;
  label: string;
  kind: "text" | "json" | "number" | "file";
  rows?: number;
  placeholder?: string;
  defaultValue?: string;
  required?: boolean;
};

type Props = {
  title: string;
  description: string;
  endpoint: string;
  fields: Field[];
  accept?: string; // file input accept list
};
```

Behaviour:

- `json` fields are parsed on submit; an invalid field shows an inline error and
  no request is sent.
- If any field is a `file`, the body is `FormData`; otherwise it is JSON.
- Non-2xx responses show `HTTP <status>` plus the response body text.
- Network failure shows the URL that could not be reached.
- Result panel has a Copy button.

**Route files** (each ~20 lines, `createFileRoute` plus the console):

| File | Endpoint | Fields |
|---|---|---|
| `test-nlp-preprocessing.tsx` | `/debug/preprocess` | text |
| `test-nlp-text-extraction.tsx` | `/extract-document` | file |
| `test-nlp-entity-extraction.tsx` | `/ner/extract-entities` | text |
| `test-nlp-profile-builder.tsx` | `/debug/profile` | extraction, required_information |
| `test-nlp-matching.tsx` | `/debug/match` | profile, validation, requirements, weights |
| `test-nlp-credential-verification.tsx` | `/debug/credentials` | profile, extraction |
| `test-nlp-verification-scoring.tsx` | `/debug/verification-score` | document_verifications, match_score |
| `test-nlp-screening.tsx` | `/screening/reclassify` | profile, validation, requirements, open_jobs, document_verifications, screening_settings |
| `test-nlp-pipeline.tsx` | `/screening/analyze-text` | text, requirements, open_jobs, document_verifications |

Route URLs follow the filenames: `/test-nlp-preprocessing`, and so on.

### Proof

- Manual: start NLP (`uvicorn app.main:app --port 8001`), run one request per
  page, confirm the response shape.
- Automated: `nlp-service/tests/test_debug_routes.py` uses FastAPI `TestClient`
  for the five new routes with minimal valid payloads. It asserts `success` is
  `True` and the expected top-level keys exist. This is the smallest test that
  catches a broken import or a renamed function.
- Frontend: `npm run build` (or `tsc`) must pass; no new test framework.

## Open questions

None. `VITE_NLP_BASE_URL` defaults to the local NLP port, matching the current
`NlpService.php` default.
