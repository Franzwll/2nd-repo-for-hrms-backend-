# Dataset v2 — labeled resume + supporting-document samples

Synthetic, labeled samples for measuring OCR, text extraction, entity
recognition, document classification, and verification accuracy.
All persons, employers, phone numbers, and emails are fictional.

## Contents

| File | Kind | Doc type | Render path it stresses |
|---|---|---|---|
| `resume_pdf_digital_ana_reyes_frontdesk.pdf` | Resume | Resume | Digital PDF text layer |
| `resume_pdf_scanned_jason_torres_cook.pdf` | Resume | Resume | Scanned-image PDF (no text layer → OCR) |
| `resume_docx_maria_clara_housekeeping.docx` | Resume | Resume | DOCX paragraphs |
| `resume_docx_two_column_ricardo_santos_bellman.docx` | Resume | Resume | DOCX two-column table layout |
| `resume_png_joy_bernardo_frontdesk.png` | Resume | Resume | PNG image → OCR |
| `resume_jpg_blurred_mark_cruz_fnb_supervisor.jpg` | Resume | Resume | Blurred/rotated JPG → OCR enhancement |
| `supporting_coe_pdf_ana_reyes.pdf` | Supporting | COE | Matches Ana Reyes resume (employer + dates) |
| `supporting_certificate_docx_jason_torres.docx` | Supporting | Certificate | Matches Jason Torres Cookery NC II claim |
| `supporting_credential_png_maria_clara_diploma.png` | Supporting | Credential | Matches Maria Clara Domingo education |
| `supporting_coe_jpg_ricardo_santos_mismatch.jpg` | Supporting | COE | **Mismatch case**: says Bell Captain 2018–2019, resume says Bellman from 2023 |

Each file has a `<stem>.gt.txt` sibling with its exact source text, and
`manifest.jsonl` carries expected name/email/phone/skills/employer,
intended job, expected match strength, and (for supporting docs) the resume
it should verify against plus the expected verdict (`match`/`mismatch`).

## Format variants (`variants/`)

On top of the 10 hand-picked files above, every resume/supporting text is
re-rendered into a format matrix — **62 more files, 72 manifest entries
total**: each of the 10 texts in PDF (digital), DOCX, PNG, JPG, and HEIC,
plus scanned-image PDF and blurred JPG variants for the 6 resumes.
Variant rows carry `format` and `variant_of` (the primary file), so
per-format accuracy can be compared on identical content.

HEIC note: the extractor now accepts `.heic`/`.heif`
(`text_extraction.IMAGE_EXTENSIONS` + `pillow-heif` opener in
`requirements.txt`). Older deployments without `pillow-heif` will report
HEIC files as extraction failures in the evaluator below — that is the
baseline gap this dataset measures.

## Regenerate

```bash
cd nlp-service
python fixtures/generate_dataset_v2.py
```

Requires `reportlab`, `python-docx`, `Pillow`, and `pillow-heif`
(already used by `fixtures/generate_candidates.py`, HEIC is new).

## Evaluate extraction accuracy

```bash
cd nlp-service
python fixtures/evaluate_dataset_v2.py          # all 10 files
python fixtures/evaluate_dataset_v2.py --limit 3
```

Uses the production extractor (`app.services.text_extraction.extract_text`) and
reports token recall vs the `.gt.txt` plus name/email/phone survival checks.
Image and scanned-PDF files need Tesseract available to the service
(same requirement as production OCR); digital PDF/DOCX work without it.

Final baseline on all 72 files (local run, `fixtures/evaluate_dataset_v2.py`,
after OCR contact-consensus hardening): overall token recall 0.992,
name 1.000, email 1.000, phone 1.000.

Per-format token recall (identical content, different rendering):

| Format | Files | Recall | Known failures |
|---|---|---|---|
| PDF (digital) | 10 | 1.000 | — |
| DOCX | 10 | 1.000 | — |
| PNG | 10 | 0.986 | — |
| JPG | 10 | 0.986 | — |
| HEIC | 10 | 0.986 | — |
| JPG blurred | 6 | 0.982 | — |
| PDF scanned (image-only) | 6 | 0.996 | — |

Pre-hardening baseline was recall 0.989 / email 0.958 / phone 0.854, with
scanned-PDF phone digits failing 6/6. Scanned variants are aspect-preserved
200dpi page images (realistic scan fidelity); extraction uses a multi-variant
OCR candidate pool with per-field contact consensus (email plurality, phone
digit majority) plus a conservative name-derived email repair for single
OCR-confusable edits (rn<->m etc.).

## Scoring/verification evaluation

`python fixtures/evaluate_screening_v2.py --mode both` scores the 6 base
resumes against evaluator-authored job requirements (bundled + DB reference
modes) and verifies the 4 base supporting documents. Final result: PASS in
both modes — strong resumes PERFECT_FOR_THE_JOB (100 bundled / 90-100 db),
the weak OJT resume below all strong scores, 3 documents VERIFIED, and the
Ricardo COE correctly DISCREPANCY_FOUND.

HEIC works end-to-end: extractor (`pillow-heif`), Laravel upload rules
(screen preview + employee-document/ESS document uploads), and frontend
accept lists all accept `.heic`/`.heif` (photo/picture uploads excluded —
browsers cannot render HEIC).

## Use against the live API

Upload any resume file to `POST /screening/score` (via Laravel
`NlpService::screenResumeStructured`) and compare the returned profile/score
against its `manifest.jsonl` row. Supporting documents go to
`POST /verification/supporting-document` with the matched resume's profile.
