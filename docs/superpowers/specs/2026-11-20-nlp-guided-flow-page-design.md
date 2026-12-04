# Guided NLP flow page — design

Date: 2026-11-20
Status: approved (2026-11-20)

## Intent

One page that walks a real applicant through the whole NLP chain, stage by
stage, with both inputs visible: the resume and one supporting document. The
page ends on the two decisions that matter — the resume screening score and
the document verification verdict — and shows the final blended score.

It replaces nothing. The nine per-service pages stay as deep dives.

## What the user asked for

"I want a one guided page but I want to see all process like the process of
resume and supporting being organize, extract, clean, identify, recognize,
rearrange (if there is), organize, and make a decision for a score."

## What the chain actually does

Resume lane:

1. **Receive** — file name, size, extension.
2. **Extract** — `text_extraction.extract_text` (PDF / DOCX / image OCR).
3. **Clean** — `preprocessing.preprocess`.
4. **Identify sections** — `section_detection.detect_sections`.
5. **Recognize entities** — `entity_extraction` (skills, roles, education, work history).
6. **Organize** — `profile_builder.build_profile` + `reference_data` canonicalization, then `validate`.
7. **Check credentials** — `credential_verification.verify_credentials`.
8. **Score** — `matching.parse_requirements` + `match_profile_to_requirements`.

Supporting-document lane:

1. **Receive** — file name, size.
2. **Identify the document** — `doc_classifier` via `/classify-document`: predicted
   type (COE / Certificate / Credential / Others) and confidence. The type is
   pre-filled from this result; the user can override it.
3. **Extract** — same text extractor.
4. **Clean** — same preprocessing.
5. **Extract claims** — company, position, period, degree, issuer.
6. **Compare** — `document_verification.verify_supporting_document` against the resume profile.
7. **Verdict** — `VERIFIED | PARTIAL | DISCREPANCY_FOUND | UNABLE_TO_VERIFY`.

Merge:

8. **Final decision** — `screening.full_classification` with the document evidence blended in: resume score, evidence bonus, final score, screening status.

There is **no rearrange stage**. The closest thing is canonicalization inside
profile building, which maps aliases to one canonical skill/certification
name. It is shown inside "Organize", not as its own step.

## Design

### Routes

Two new routes in `nlp-service/app/main.py`.

`POST /debug/extract`:

```python
class ExtractRequest(BaseModel):
    text: str
```

Returns the **full** extraction dict from `entity_extraction.get_extractor().extract(text)`.
Why: `/ner/extract-entities` returns only `entities`, `sections_detected`,
`estimated_years_experience`, `work_history` and `model_info`. The profile
builder also needs `name`, `emails`, `phones`, `education`, `skills_raw`,
`certifications_raw`, `job_titles_raw`. Passing the `/ner` response into
`/debug/profile` would produce an empty profile.

`POST /debug/document-verification`:

```python
class DocumentVerificationRequest(BaseModel):
    text: str
    doc_type: str
    profile: dict
    reference_data: dict | None = None
```

Wraps `document_verification.verify_supporting_document(text, doc_type, profile, reference_data)`
in `_safe` and returns its result unchanged.

Why it is needed: `/verification/supporting-document` takes a file and hides
extraction and cleaning inside one call. The guided page runs those as visible
stages, so it needs a text-in comparison route.

### Page

`frontend/src/routes/test-nlp-flow.tsx` plus
`frontend/src/components/nlp-flow-stage.tsx`.

Layout:

```
Requirements [JSON]  [Load sample]  [Run all]

Resume lane                          Supporting document lane
1 Receive    resume.pdf 240 KB       1 Receive   coe.pdf 88 KB
2 Extract    pdfplumber · 3 pages    2 Identify  COE · 87%  [change ▾]
3 Clean      4,812 → 4,790 chars     3 Extract   pdfplumber · 1 page
4 Sections   Summary, Experience     4 Clean     1,204 → 1,198 chars
5 Entities   38 entities             5 Claims    company, position, period
6 Organize   profile ready           6 Compare   4 checks
7 Credentials  1 warning             7 Verdict   VERIFIED
8 Score      82
                          ↓
Final decision   resume 82 + evidence → 85.3 · FIT
```

Files are dropped first. The document type is identified from the file content
after the drop; the select stays editable for the "Others" case.

Each stage is a card with:

- number and name, one line saying what the service does;
- status: pending, running, done, error;
- elapsed milliseconds;
- a one-line summary built from that stage's real result (for example
  `4,812 → 4,790 chars`, `38 entities`, `4/4 checks matched`);
- an expand control showing the raw JSON for that stage.

Behaviour:

- **Run all** runs the resume lane, then the document lane, then the final
  decision. A failing stage stops its lane and marks that card red; later
  stages stay pending.
- Each lane can also run alone, and the final decision can re-run after a
  stage is re-run.
- Requirements are entered once, at the top, and reused by the resume score
  and the final decision.
- The document type is a select: COE, Certificate, Credential, Others.
- Inputs are files, not pasted text. The only JSON the user edits is job
  requirements, which has a **Load sample** button.
- No state is persisted between page loads.

Calls used, in order:

| Stage | Endpoint |
|---|---|
| Resume extract | `POST /extract-document` (multipart) |
| Resume clean | `POST /debug/preprocess` |
| Sections + entities | `POST /debug/extract` |
| Organize | `POST /debug/profile` |
| Credentials | `POST /debug/credentials` |
| Resume score | `POST /debug/match` |
| Document identify | `POST /classify-document` (multipart) |
| Document extract | `POST /extract-document` (multipart) |
| Document clean | `POST /debug/preprocess` |
| Document compare | `POST /debug/document-verification` |
| Final decision | `POST /screening/reclassify` |

The document is classified once, on drop, so the Identify card is filled before
Run is pressed. Extraction and cleaning run again when the lane runs.

### Proof

- Backend: one test in `nlp-service/tests/test_debug_routes.py` for
  `/debug/document-verification` with a short COE-shaped text and a matching
  profile, asserting a `verification_status` and a `checks` map.
- Frontend: `npx tsc --noEmit` and `npx vite build`.
- Manual: run the page once with a real resume and COE and confirm the final
  score matches what the real apply flow stores.

## Non-goals

- No persistence, history, auth, or saved runs.
- No changes to the nine existing pages.
- No new dependency.

## Open questions

None.
