# Synthetic Resume Rendering

The NLP service renders each verified synthetic resume into one real file, so the extraction and screening pipeline sees the same layout, format, and quality variation a real applicant pool produces. The renderer never rewords a resume: every section heading and every non-empty line comes from the verified JSONL row and must appear in the produced file.

Entry point: `python -m training.synthetic.render_resumes` (run from `nlp-service/`).

## 1. What Varies

Four independent knobs, all already assigned per applicant in `data/synthetic/ground_truth.jsonl`.

| Knob | Values |
|------|--------|
| Layout | `single_column`, `two_column_sidebar`, `table_experience`, `dense_compact`, `docx_textboxes`, `header_banner`, `timeline`, `photo_placeholder` |
| File format | `native_pdf`, `docx`, `scanned_pdf`, `phone_photo` |
| Quality level | `clean`, `mild`, `medium`, `heavy` (photos: `mild`, `medium`, `heavy`) |
| Theme | font family, base size, accent colour, margins, line spacing |

**Layout splits** (`nlp-service/training/synthetic/catalog.py`):

- **train**: `single_column`, `two_column_sidebar`, `table_experience`, `dense_compact`, `docx_textboxes`
- **dev**: `header_banner`
- **test**: `timeline`, `photo_placeholder`

**Format weights**: `native_pdf` 0.40, `docx` 0.25, `scanned_pdf` 0.15, `phone_photo` 0.20. A `phone_photo` applicant gets `jpg`, `png`, or `heic` as its extension. `docx_textboxes` only ever appears with `docx`.

**Theme selection** (`render/blocks.py::choose_theme`): the font family is the random pick among installed families whose regular face has a glyph for every character in the resume, so `Muñoz`, `–`, and `‑` never fall back to a black box. Dense layouts use 8.5–9.5 pt with 10–14 mm margins; other layouts use 10.0–11.5 pt with 16–22 mm margins. Accent colour is one of six dark tones. Line spacing is 1.1–1.35.

**Determinism**: every random choice draws from one generator seeded with `f"{seed}:{job_id}:{purpose}"`, where purpose is `theme`, `scan`, or `photo`. The same seed and id therefore reproduce identical bytes, effects, and theme. Default seed `20261201`.

## 2. Quality Presets

Scanned PDF pages are rasterised from the clean PDF render, then degraded (`render/degrade.py`).

| Level | dpi | max rotation | noise σ | blur σ | jpeg q | contrast | grayscale | edge shadow |
|-------|-----|--------------|---------|--------|--------|----------|-----------|-------------|
| `clean` | 200 | 0° | 0 | 0 | 90 | 1.00 | no | 0.00 |
| `mild` | 170 | 0.5° | 2.0 | 0.3 | 80 | 0.95–1.05 | no | 0.05 |
| `medium` | 140 | 1.5° | 5.0 | 0.6 | 65 | 0.80–1.10 | yes | 0.15 |
| `heavy` | 100 | 3.0° | 10.0 | 1.0 | 45 | 0.65–1.20 | yes | 0.30 |

Phone photos place the page on a procedural desk surface, so the frame is never cropped at the page edge (`render/degrade.py`).

| Level | long edge | max rotation | perspective jitter | lighting | blur σ | motion blur | jpeg q |
|-------|-----------|--------------|--------------------|----------|--------|-------------|--------|
| `mild` | 2400 px | 3° | 0.015 | 0.15 | 0.5 | 0 px | 85 |
| `medium` | 1600 px | 6° | 0.030 | 0.30 | 1.0 | 0 px | 70 |
| `heavy` | 1000 px | 10° | 0.050 | 0.50 | 1.6 | 7 px | 50 |

A `clean` assignment on a photo falls back to the `mild` photo preset, because a clean photo has no meaning.

## 3. Fact Survival Check

Before a file is written, the clean render is extracted back to text and every heading and non-empty line is compared against the source (`render/factcheck.py`). Comparison normalises to Unicode NFC and collapses whitespace runs, so line wrapping and decomposed accents do not count as loss.

- PDF text is read with `pypdfium2` first, then `pdfplumber`. `pypdfium2` is preferred because it keeps one text object per line; `pdfplumber` merges narrow table columns into one row.
- DOCX text is read straight from `word/document.xml`, one line per `w:p`, including table cells and floating text boxes.

Any missing string gives `status: fact_check_failed`, records the strings, and writes no file.

## 4. Manifest

`data/synthetic/render_manifest.jsonl` gets one line per attempt, latest line per id wins. Both the file and the output directory are git-ignored.

| Key | Meaning |
|-----|---------|
| `id` | applicant id, also the file basename |
| `status` | `ok`, `fact_check_failed`, `error`, `skipped_heic_unavailable` |
| `path` | file name relative to `--out-dir`, `null` unless `ok` |
| `split`, `layout`, `file_format`, `file_extension`, `quality_level` | the assignment that was rendered |
| `pages` | page count for PDF output, `1` for single-image formats |
| `bytes` | size of the produced file |
| `effects` | sampled scan or photo values, `null` for clean renders |
| `theme` | `sans`, `serif`, `body_font`, `base_pt`, `accent_hex` |
| `fact_check` | `ok` or `failed` |
| `missing_strings` | strings the check did not find |
| `error` | exception text, `null` on success |
| `ts` | UTC timestamp |

Files are named `<id>.<extension>`, written as `<id>.<extension>.tmp`, and renamed, so a killed run never leaves a half file under the final name.

## 5. Running

```bash
cd nlp-service

# smoke batch
python -m training.synthetic.render_resumes --limit 20

# whole verified set
python -m training.synthetic.render_resumes

# one applicant, or a retry of everything that failed
python -m training.synthetic.render_resumes --ids app_0001
python -m training.synthetic.render_resumes --retry-failed

# point at a different corpus or an extra font directory
python -m training.synthetic.render_resumes \
  --results data/synthetic/results.jsonl \
  --ground-truth data/synthetic/ground_truth.jsonl \
  --profiles data/synthetic/profiles.jsonl \
  --out-dir data/synthetic/files \
  --font-dir C:/Windows/Fonts
```

A rerun skips every id that already has an `ok` manifest line and a non-empty file. Failed ids are skipped unless `--retry-failed` is passed. One bad resume never stops the run. The run ends with counts by `file_format`, `layout`, and `quality_level`.

Tests: `python -m pytest tests/synthetic -q`.

## 6. Visual Inspection Notes

One file per layout and one per format was rendered and inspected (seed `20261201`). DOCX files were checked through their XML and extracted text; this machine has neither Word nor LibreOffice, so no DOCX was rasterised.

- `single_column` — clean, no overlap, content well inside the margins.
- `two_column_sidebar` — sidebar shading stops exactly at the column boundary; a long email wraps inside the narrow column.
- `table_experience` — two-column entry table, first column shaded; a section with a single cell leaves one empty bordered cell in its row.
- `dense_compact` — small type and tight margins as intended; lone headings with no body lines do occur (see section 7).
- `header_banner` — accent banner is solid, title and lines are white and legible.
- `photo_placeholder` — silhouette portrait renders inside its 30 % column; no black box, no clipped text.
- `docx_textboxes` — two anchored text boxes (sidebar + body), text present exactly once in `document.xml`.
- `timeline` — DOCX table timeline; text extraction returns every line once, including `‑`.
- `native_pdf` — selectable text, zero overlapping word pairs at 150 dpi.
- `docx` — reopens in `python-docx`, no unexpected media parts.
- `scanned_pdf` — image-only, zero extractable characters, page count matches the source.
- `phone_photo` — desk background, page edges visible, `mild` still sharp and `heavy` readable but grainy.
- `heic` — written through `pillow-heif`; opens as `HEIF`, 2400 px long edge.

## 7. Known Limits

- A scan or photo is made from the same clean PDF render, so layout and facts are identical to the clean version. Only pixels differ.
- HEIC output needs `pillow-heif`. If it is missing, the applicant is recorded as `skipped_heic_unavailable` instead of failing the run.
- Text extraction cannot verify a DOCX floating text box's position, only its presence. Box overflow on a very long resume would be invisible to the fact check, so `docx_textboxes` is used for one train applicant only.
- A section that has a heading and no lines renders as a bare heading. That comes from the source data, not the renderer; the fact check has nothing to compare for that section.
- OCR defects are not simulated separately. Blur, noise, rotation, and resolution loss already carry the degradation; there is no skew-only or stamp-only preset.
- Font choice depends on the machine. A machine without a family covering the resume's characters raises `NoCoveringFont` and the id lands in the manifest as an `error`, which is the intended signal rather than a silent substitution.
