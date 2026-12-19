# Synthetic Resume and Supporting-Document Generator: Design

Date: 2026-12-01
Status: draft, waiting for approval
Suggested location in the repo: `docs/superpowers/specs/`

Notes on who decided what: **(your call)** means it came from you in the
conversation. **(my call)** means I proposed it and you can change it.

## 1. Intent and why

The project has no real or realistic resumes. The existing training resumes
come from templates, so strong results on them (for example the 0.9948 F1)
say little about real resumes. The goal is a varied, labeled, synthetic
dataset of resumes and supporting documents that can be used to train and
stress-test the spaCy NER and the screening pipeline while real resumes are
still being collected.

This does not replace real data. Real anonymized resumes are still needed for
the final test set (SOP 4), and synthetic results must be reported separately.

## 2. Goals

- A few hundred varied resumes, each with exact ground truth (about 300,
  my call).
- Hospitality roles for a Philippine hotel (Oxford Suites Makati): front
  office, F&B service, kitchen, housekeeping, admin/HR, engineering, security.
- Content, layout, and file quality vary independently of each other.
- Supporting documents (Certificate, Credential, COE) in matched and
  mismatched sets, each with an expected verdict.
- Resume wording written by free-tier LLM APIs, with automatic failover
  (your call).
- Every fact in a resume is verified by a script. No invented or reworded
  facts get into the dataset.
- Whole layouts, writing styles, and writer models can be held out for testing.

## 3. Non-goals

- Replacing real resumes in the final evaluation.
- Changing the extractor or scoring code (separate work).
- Documents of type "Others" (ignored by the scorer, so skipped at first).
- Real faces, seals, logos, signatures, or serial formats.

## 4. Anti-goals (a failure even if it technically works)

- Test scores that look great because test files share layouts or wording
  with training files.
- Wrong labels because a model changed or invented a fact.
- Supporting documents realistic enough to serve as forgery templates.
- Real people's data sent to a free API.
- Ground truth that is just a copy of the scorer's own formula, which would
  make the evaluation circular.

## 5. Constraints

- Free tiers only: expect rate limits and daily quotas. Failover order is
  Gemini, then OpenRouter, then Groq (your call). API keys live in `.env`,
  never in git.
- Only fictional profiles are ever sent to an API.
- Build on what exists: the current seed generator
  (`training/generate_seed_dataset.py` in the NLP service) and its ReportLab
  and python-docx techniques. ReportLab sidebars work with nested tables in a
  single frame. python-docx needs direct XML for cell shading and row heights.
- The FastAPI service reads pdf, docx, txt, jpg, jpeg, png, bmp, gif, tif,
  tiff, and webp. Laravel also accepts HEIC, which the service rejects, so a
  few HEIC samples are included on purpose to test that gap.
- The in-dictionary flag for skills uses the existing `skills.json`
  (94 canonical skills) plus the certification and job reference data.

## 6. Approaches considered

**Resume text**

| Option | Trade-off | Outcome |
|---|---|---|
| A. Templates only | Exact and free, but repetitive, which is the current problem | Rejected |
| B. LLM writes prose around script-supplied facts, returned as JSON sections, then verified by script | Natural variety and exact labels. Costs retries and rate-limit handling | **Chosen (your call)** |
| C. LLM writes a whole free-form resume, labeled afterward | Labels unreliable, can invent facts | Rejected |

**Providers:** one provider vs three with failover. Failover chosen (your call).

**Supporting documents:** templates, not LLM. They are short and must be
exact. (my call)

**Output format from the LLM:** sections as JSON (your call), so one content
can be laid out as a sidebar, table, scan, or photo.

## 7. Design

Pipeline: profile generator, then provider loop with verifier, then renderers.
Build order is profile generator first, then provider loop, then renderers
(your call).

### 7.1 Profile generator

- Writes `profiles.jsonl` (what the LLM sees) and `ground_truth.jsonl`
  (never sent to any API), deterministic from a seed.
- Profile fields: person (fictional Filipino name, `@example.com` email,
  phone, city, birthdate, civil status), education, experience (title,
  employer, city, dates, duty hints), skills (canonical name plus the wording
  to appear), certifications, extras (awards, projects), and a style block
  (section names, tone, length, language mix, objective, personal details,
  typo level).
- Sampling starts from a job and a target outcome (PERFECT, FIT_FOR_OTHER_JOB,
  NOT_FITTED, INVALID_CREDENTIAL), then builds a profile that produces it, so
  classes are balanced.
- Varied along role family, background (SHS, TESDA only, HRM or Tourism
  degree, unrelated degree, undergraduate, fresh grad, supervisor, career
  shifter), and quirks (gaps, job hopping, overseas or cruise-ship work,
  skills missing from the dictionary).
- Traps aimed at known weak points: award or project dates without an
  experience section, certificate-like duty lines, skill wordings differing
  from the dictionary, a missing required certification, a malformed phone or
  email.
- Facts are pre-formatted by the script (names, dates, phones). The model
  never reformats a fact.
- Ground-truth record holds: intended decision, trap tags, ISO dates,
  canonical skills with in-dictionary flags, document plan and expected
  verdicts, assigned layout, format, quality level, writer model, and holdout
  group.
- **Qualification ground truth is set by construction** from the profile and
  the job requirements (for example, number of required skills missing,
  education and experience gaps), documented in the repo. It does not call
  the scorer's code. (my call, because SOP 3 and SOP 5 require the method to
  be documented and it must not be circular.)

### 7.2 Provider loop and verifier

Error handling:

| Event | Action |
|---|---|
| 429 rate limit | Switch to next provider now, short cooldown (use retry-after if given) |
| Daily quota used | Mark out until the next day in a state file |
| 5xx, timeout, network | Switch, short cooldown |
| 401/403 bad key | Disable for the run, warn loudly |
| Bad request or refusal | Do not switch, count as a failed attempt |
| Failed verification | Retry once on the same provider, then next |

- First available provider in order is used. If all are cooling down, wait
  for the earliest. If all are out for the day, exit cleanly with a summary.
- 1 to 3 workers, minimum gap between calls per provider. Optional
  "rotate the starting provider" for an even writer mix.
- One line per attempt is appended to `results.jsonl` and flushed. On start,
  ids that already have a verified result are skipped. Maximum 4 attempts
  per resume, then it is marked failed.

Prompt: system message asks for JSON only, shaped as
`{"sections": [{"heading": "...", "lines": ["..."]}]}`. The user message
carries the rules (include every fact exactly, add nothing, write only the
prose, follow the style, typos only in the model's own sentences) plus the
profile (without ground truth) and style.

Verifier, in order:
1. Strip code fences, parse, check the shape.
2. Flatten headings and lines to one text.
3. Every required fact must be an exact substring (whitespace-normalized
   only).
4. Reject invented content: extra years, emails, phones, and any dictionary
   skill, certification, or degree not in the profile. Flag organization-like
   lines (Hotel, Resort, College, University) not in the profile.
5. Locate character spans of each fact and label every exact occurrence for
   PERSON, EDUCATION, JOB_TITLE, SKILL, CERTIFICATION.
6. Save the record: profile, ground truth reference, raw reply, text, spans,
   provider, model, retries, verified flag.

Log the rejection rate per model.

### 7.3 Renderers

- 6 to 8 layouts: single column, two-column sidebar, table-based experience,
  header banner, dense compact, timeline, DOCX with floating textboxes, and a
  variant with an ID-photo placeholder (plain silhouette).
- Formats (starting mix, my call): about 40% native PDF, 25% DOCX, 15%
  scanned PDF, 20% phone photos, plus a few HEIC.
- Scan effects: 100 to 200 dpi, slight rotation, grayscale and contrast
  shifts, noise, blur, JPEG compression, edge shadows. Phone-photo effects:
  perspective warp, rotation up to about 10 degrees, uneven lighting, a desk
  background, defocus or motion blur, low resolution.
- Quality levels: clean, mild, medium, heavy, recorded per file.
- Rendering never changes facts. Only visual quality changes.

**Supporting documents**

| Type | What the verifier checks | Form |
|---|---|---|
| Certificate | degree, institution | diploma, plus a TOR variant |
| Credential | certification, issuer | training or skills certificate |
| COE | employer, title, dates | letterhead letter |

- Filled from the profile with several template variants per type. Wording,
  layout, and signatory vary. Facts do not.
- Verdict plan per document: should verify; benign differences that should
  still verify (middle initial, BSHM vs full degree name, date format,
  "Inc.", nickname); real discrepancy (different employer, title, shifted
  dates, different degree, school, or year, different NC level or issuer,
  different person); unable to verify (garbled name, heavy blur, maiden-name
  variant).
- Coverage per applicant: full, partial (a claimed certificate with no
  document, to test MISSING), none, and extra documents the resume does not
  mention.
- Ground truth per document: expected verdict, mutation tag, differing
  fields, expected effect on the applicant.
- Safety: fictional schools, employers, and signatories. No official layouts,
  seals, logos, serial formats, or real signatures. A small "synthetic test
  document" footer on each.

## 8. How the data is used

- JSON-text spans train the NER, with a document-level split. Hold out whole
  layouts, styles, document issuers, and one writer model.
- End-to-end extraction is evaluated by comparing extracted values to the
  profile facts, not by character offsets, because offsets do not survive
  two-column PDFs or OCR.
- Run the extractor on clean native files first. A failure there is either a
  broken layout or a real extractor weakness.
- Synthetic results are reported separately from results on real resumes.

## 9. Left to the builder

- Exact role, skill, and certification catalogs (extend the reference data).
- Where job requirements come from (the seeded job posts are the natural
  source).
- Current model names and base URLs per provider (check each provider's docs).
- Image-effect libraries (OpenCV, Pillow, pypdfium2, pillow-heif for HEIC).
- File layout inside the NLP service's training folder.

## 10. Outside this design

- Whether a supporting-document discrepancy should always force
  INVALID_CREDENTIAL (the current code's rule) is a thesis decision. The
  generator only records the expected verdicts.
- Collecting real anonymized resumes for the final test set.
