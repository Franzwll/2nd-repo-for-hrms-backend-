# Synthetic Resume Renderers (Resume Files) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn every verified resume from plan 2 into a real file (native PDF, DOCX, scanned PDF, or phone photo) using the layout, format, and quality level that plan 1 assigned to it, without changing a single fact.

**Architecture:** A resume is loaded as a list of sections. A layout turns the sections into a small, backend-neutral block model. Two backends (ReportLab for PDF, python-docx for DOCX) draw the blocks. Scans and phone photos are made by rasterizing the clean PDF and degrading the image with seeded effects. A script then checks that every heading and line survived in the output, and a runner writes files and one manifest line per resume.

**Tech Stack:** Python 3.10+, ReportLab and python-docx (already used by `training/generate_seed_dataset.py`), Pillow, NumPy, opencv-python-headless, pypdfium2, pillow-heif, pytest.

**Spec:** `docs/superpowers/specs/2026-12-01-synthetic-resume-data-design.md` (section 7.3, "Renderers", resume part only). Plan 3 of 5. Requires plans 1 and 2: it reads `profiles.jsonl`, `ground_truth.jsonl` (the `rendering` field only), `results.jsonl`, `catalog.py` constants (`TRAIN_LAYOUTS`, `DEV_LAYOUTS`, `TEST_LAYOUTS`, `FORMAT_WEIGHTS`), and `reply.parse_reply` / `reply.flatten`. Plan 4 (supporting documents) will reuse `fonts.py`, `blocks.py`, and `degrade.py` from this plan. Plan 5 (NLP test runner) reads the manifest.

## Global Constraints

- Code lives in `nlp-service/training/synthetic/render/` (new package) plus the runner `nlp-service/training/synthetic/render_resumes.py`. Tests live in `nlp-service/tests/synthetic/` and are named `test_render_*.py`. Run every command from `nlp-service/`.
- **Rendering never changes facts.** Layouts may reorder and regroup sections, but never edit, split, drop, translate, or duplicate a heading or a line. Only visual quality changes.
- This plan reads `ground_truth.jsonl` only for the `rendering` field. It never writes to `profiles.jsonl`, `ground_truth.jsonl`, or `results.jsonl`. It calls no API and needs no key.
- Layouts (8): `single_column`, `two_column_sidebar`, `table_experience`, `dense_compact`, `header_banner`, `timeline`, `photo_placeholder` (block layouts, work in PDF and DOCX) and `docx_textboxes` (DOCX only). Training/dev/test pools come from `catalog.py` and are never changed here.
- Formats and extensions come from plan 1's `rendering` field: `native_pdf` (pdf), `docx` (docx), `scanned_pdf` (pdf), `phone_photo` (jpg, png, or heic). Scans and photos are made from the PDF render of the same resume.
- Quality levels `clean`, `mild`, `medium`, `heavy` are recorded per file. Only visual effects differ between levels.
- Output is deterministic: one `random.Random(f"{seed}:{job_id}:{purpose}")` per use, default seed `20261201`. Sorted iteration only, never set order.
- No real faces, seals, logos, or signatures. The photo placeholder is a plain grey silhouette drawn in code.
- Output files are written to a temp name and renamed, so a killed run never leaves a half file that counts as done.
- Coding-tool rules: never run `git checkout`, `git reset`, `git stash`, `git clean`, or `git restore`. Commit after every task, adding only code paths (never `git add .`, `git add -A`, or anything under `nlp-service/data/`). Never print or open `.env`. Never modify files in `nlp-service/data/synthetic/` that plans 1 and 2 wrote, and use `pip install` without `-U`, because a plan 2 batch may be running in the same venv.
- Automated tests make no network calls. OCR-based tests are skipped when Tesseract is missing.

## Review Focus

1. Filipino names and typographic characters (ñ, Ñ, é, en dash `–`, non-breaking hyphen `‑`, curly apostrophe) must draw with a real glyph, not a black box, and survive text extraction exactly. A font that lacks a character must not be chosen. Tested in Task 2.
2. Lines containing `&`, `<`, `>` (for example `R&D <Lead>`) must render literally in PDF and DOCX. Tested in Tasks 4 and 5.
3. A long unbreakable token (a 40-character `@@` email) in a narrow sidebar must not be split into pieces. It shrinks to fit, and if it still does not fit the resume is recorded as `fact_check_failed`, never silently saved. Tested in Tasks 4 and 9.
4. A very long resume (`two_page` length, many jobs) must flow onto extra pages with no clipped or lost lines in every backend. Tested in Tasks 4 and 5.
5. A run killed mid-write must leave no half file counted as done, and a rerun must pick up exactly where it stopped, including an unparseable last manifest line. Tested in Task 10.
6. `phone_photo` with extension `heic` when `pillow-heif` is missing must not crash the run. It is recorded as `skipped_heic_unavailable`. Tested in Task 8.

---

### Task 1: Dependencies and render jobs

**Files:**
- Create: `nlp-service/training/synthetic/render/__init__.py` (empty), `nlp-service/training/synthetic/render/jobs.py`
- Create or modify: `nlp-service/requirements-synthetic.txt` (if the repo already has a training requirements file, add to that one instead): `reportlab`, `python-docx`, `Pillow`, `numpy`, `opencv-python-headless`, `pypdfium2`, `pillow-heif`
- Test: `nlp-service/tests/synthetic/test_render_jobs.py`
- Modify (only if needed): `nlp-service/training/synthetic/generate_resumes.py`. Read how it builds `text` from `raw` (it calls `insert_personal_details`). If no function returns the final sections, extract one as a pure refactor with no behavior change; the existing tests must still pass.

**Interfaces:**
- Produces:
```python
class Section(NamedTuple): heading: str; lines: tuple[str, ...]
@dataclass(frozen=True)
class RenderPlan: split: str; layout: str; file_format: str; file_extension: str; quality_level: str
@dataclass(frozen=True)
class RenderJob:
    id: str; sections: tuple[Section, ...]; plan: RenderPlan
    section_names: Mapping[str, str | None]   # from the profile's style
    text: str                                 # the verified text recorded in results.jsonl
load_render_jobs(results_path: Path, ground_truth_path: Path, profiles_path: Path,
                 ids: Collection[str] | None = None) -> list[RenderJob]
rng_for(seed: int, job_id: str, purpose: str) -> random.Random
```
- Rules (pinned): only ids that have a `verified` record in `results.jsonl` are returned, using the last verified record per id; ids missing from `ground_truth.jsonl` or `profiles.jsonl` are skipped; the result is sorted by id; a half or corrupt line in any input file is skipped, not fatal. `sections` are the sections as saved (reply sections plus the script-inserted contact lines), so that `flatten(sections)` equals `text` after whitespace normalization.

- [ ] **Step 1: Write the failing tests** (build tiny jsonl fixtures in `tmp_path`)
  - `test_sections_flatten_to_recorded_text`: for a verified record, whitespace-normalized `flatten(job.sections) == job.text`.
  - `test_only_verified_ids_are_loaded`, `test_last_verified_record_wins`, `test_ids_filter`.
  - `test_missing_ground_truth_or_profile_is_skipped`, `test_corrupt_last_line_is_skipped`.
  - `test_plan_fields_come_from_ground_truth_rendering`.
  - `test_rng_for_is_stable_and_purpose_specific`: same arguments give the same first value; a different `purpose` gives a different one.
- [ ] **Step 2: Run to verify failure** — `python -m pytest tests/synthetic/test_render_jobs.py -v` → FAIL.
- [ ] **Step 3: Implement** `jobs.py`; reuse `reply.parse_reply` and the contact-insertion function.
- [ ] **Step 4: Run to verify pass**, then run `python -m pytest tests/synthetic -q` → all green.
- [ ] **Step 5: Install the new requirements** with `pip install -r requirements-synthetic.txt`, then **commit** — `git add nlp-service/training nlp-service/tests nlp-service/requirements-synthetic.txt && git commit -m "feat(synthetic): render jobs loader"`

---

### Task 2: Fonts, block model, themes, silhouette

**Files:**
- Create: `render/fonts.py`, `render/blocks.py`, `render/silhouette.py`
- Test: `tests/synthetic/test_render_blocks.py`

**Interfaces:**
- Produces:
```python
@dataclass(frozen=True) class FontFamily: name: str; regular: Path; bold: Path
class FontsNotFound(RuntimeError): ...
class NoCoveringFont(RuntimeError): ...
find_fonts(extra_dirs: Sequence[Path] = ()) -> tuple[tuple[FontFamily, ...], tuple[FontFamily, ...]]   # (sans, serif)
family_covers(family: FontFamily, text: str) -> bool
register_pdf_fonts(families: Sequence[FontFamily]) -> None   # registers each family with ReportLab as `<name>` and `<name>-Bold`

# blocks.py -- all frozen dataclasses
Heading(text: str); Para(text: str); Bullet(text: str)      # Bullet text is verbatim, including a leading "- "
Banner(lines: tuple[str, ...])                              # lines drawn verbatim, first line larger
Spacer(mm: float); PhotoPlaceholder(png: bytes, width_mm: float)
Table(rows: tuple[tuple[tuple["Block", ...], ...], ...], col_fractions: tuple[float, ...], shade_first_col: bool)
Columns(left: tuple["Block", ...], right: tuple["Block", ...], left_fraction: float, left_shade_hex: str | None)
Theme(sans: FontFamily, serif: FontFamily, body_font: str, base_pt: float, accent_hex: str, margin_mm: float, line_spacing: float)   # body_font is "sans" or "serif"
Document(blocks: tuple[Block, ...], theme: Theme)
choose_theme(rng: random.Random, layout: str, sans, serif, text: str) -> Theme
classify_section(heading: str, section_names: Mapping[str, str | None]) -> str
silhouette_png(width_px: int = 300, height_px: int = 400) -> bytes
```
- Rules (pinned): `find_fonts` searches `C:\Windows\Fonts`, `/usr/share/fonts`, `/Library/Fonts`, and `extra_dirs` for these pairs (regular and bold): sans = Arial, Calibri, Segoe UI, DejaVu Sans, Liberation Sans; serif = Times New Roman, Georgia, Cambria, DejaVu Serif, Liberation Serif. It returns every pair found and raises `FontsNotFound` when sans or serif is empty. `choose_theme` picks only families where `family_covers` is true for every character in `text`, else raises `NoCoveringFont`. Sizes: `dense_compact` base_pt 8.5 to 9.5 and margin 10 to 14 mm; all other layouts base_pt 10 to 11.5 and margin 16 to 22 mm; line_spacing 1.1 to 1.35; accent_hex from a fixed list of 6 dark colors. `classify_section` returns one of `experience`, `education`, `skills`, `certifications`, `personal_details`, `other`: first by case-insensitive equality with a value in `section_names`, then by keyword (experience, work, employment; educat; skill; licen, certif, training; personal, contact), else `other`.

- [ ] **Step 1: Write the failing tests**
  - `test_find_fonts_returns_sans_and_serif` (skip with a clear message if the machine has no fonts), `test_find_fonts_raises_when_empty` (point it at an empty directory with the system search disabled via a parameter or monkeypatch).
  - `test_family_covers_filipino_and_typographic_chars`: `"Muñoz Ñ é – ‑ ’"` is covered by at least one found sans family; a string with a CJK character is not covered by any.
  - `test_choose_theme_is_deterministic_and_respects_layout_ranges`, `test_choose_theme_raises_when_no_font_covers`.
  - `test_classify_section_by_names_then_keywords`: `"Licenses & Certifications"` → `certifications`; `"Awards"` → `other`; a heading equal to `section_names["personal_details"]` → `personal_details`.
  - `test_silhouette_png_is_valid_png_with_requested_size_and_no_exif`.
- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement.** Use `reportlab.pdfbase.ttfonts.TTFont` and its glyph map for `family_covers`; draw the silhouette with Pillow (grey background, circle head, rounded shoulders).
- [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Commit** — `git add nlp-service/training nlp-service/tests && git commit -m "feat(synthetic): fonts, block model, themes"`

---

### Task 3: Layouts (7 block layouts)

**Files:**
- Create: `render/layouts.py`
- Test: `tests/synthetic/test_render_layouts.py`

**Interfaces:**
- Consumes: `RenderJob`, `Section`, `Theme`, `Document`, block classes, `classify_section`, `silhouette_png`.
- Produces:
```python
BLOCK_LAYOUTS: tuple[str, ...]   # the 7 names, in this order: single_column, two_column_sidebar, table_experience,
                                 # dense_compact, header_banner, timeline, photo_placeholder
build_document(job: RenderJob, layout: str, theme: Theme) -> Document   # ValueError for an unknown layout or for "docx_textboxes"
document_strings(doc: Document) -> list[str]   # every heading, paragraph, bullet, and banner line, in block order, including nested ones
```
- Rules (pinned):
  - `single_column`: sections in saved order, heading then lines.
  - `dense_compact`: same content, smaller spacing, skills and certifications lines flow as bullets.
  - `two_column_sidebar`: `Columns` with `left_fraction` 0.34 and a light shaded left column holding `personal_details`, `skills`, and `certifications`; the rest in the right column.
  - `table_experience`: each experience entry is a `Table` row (company and dates in the first column, duty lines in the second); a section's lines are grouped into entries at each blank line, or one entry if there are none.
  - `header_banner`: the `personal_details` lines become a `Banner` at the top, verbatim; all other sections follow.
  - `timeline`: experience and education entries as `Table` rows with the first column narrow (`col_fractions` about 0.18 / 0.82).
  - `photo_placeholder`: a `PhotoPlaceholder` (width 32 mm) in a two-cell `Table` next to the personal details; everything else single column.
  - Every layout keeps each heading and each non-empty line exactly once, unmodified.

- [ ] **Step 1: Write the failing tests** (build one `RenderJob` fixture with all five sections, two jobs, and an award)
  - Parametrized over `BLOCK_LAYOUTS`: `test_every_line_and_heading_appears_exactly_once` (`sorted(document_strings(doc)) == sorted(all non-empty headings and lines)`), `test_strings_are_unmodified`.
  - `test_layout_names_match_catalog_pools`: `set(BLOCK_LAYOUTS) | {"docx_textboxes"} == set(TRAIN_LAYOUTS) | set(DEV_LAYOUTS) | set(TEST_LAYOUTS)`.
  - `test_sidebar_holds_contact_skills_certifications`, `test_banner_contains_contact_lines_verbatim`, `test_photo_layout_has_one_placeholder`.
  - `test_unknown_layout_and_docx_textboxes_raise_value_error`.
  - `test_resume_without_experience_section_still_builds` (section name `None` case) and `test_empty_section_lines_are_dropped_without_dropping_the_heading`.
- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement** with one small builder function per layout and a dict registry.
- [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Commit** — `git add nlp-service/training nlp-service/tests && git commit -m "feat(synthetic): block layouts"`

---

### Task 4: PDF backend

**Files:**
- Create: `render/pdf_backend.py`
- Test: `tests/synthetic/test_render_pdf.py`

**Interfaces:**
- Consumes: `Document`, `register_pdf_fonts` from Task 2 (register the theme's two families before drawing).
- Produces:
```python
render_pdf(doc: Document) -> bytes     # A4, deterministic bytes for the same Document (ReportLab invariant mode)
pdf_page_count(pdf: bytes) -> int
extract_pdf_text(pdf: bytes) -> str    # uses the same PDF text library the NLP service already imports (look in nlp-service/app); pypdf if none
```
- Rules (pinned): text is XML-escaped before it goes into a `Paragraph`, and the paragraph style sets `splitLongWords=0`; a single token wider than its column shrinks its font down to a floor of 6.5 pt and is never split; `Table` and `Columns` use nested tables in a single frame (a known-good approach from the seed generator); long documents flow onto more pages (`repeatRows=0`, `splitByRow=1`); `PhotoPlaceholder` is drawn as an inline image.

- [ ] **Step 1: Write the failing tests**
  - Parametrized over `BLOCK_LAYOUTS`: `test_every_string_survives_text_extraction` (whitespace-normalized substring check for each string from `document_strings`).
  - `test_markup_characters_render_literally`: a line `R&D <Lead> & "QA"` is found in the extracted text.
  - `test_unicode_survives`: `Muñoz Ñ – ‑ ’ é` is found (skip if no covering font).
  - `test_long_email_in_sidebar_is_not_split`: `patriciaosorio345@@example.com` and a 40-character token appear intact in the extracted text of the sidebar layout.
  - `test_long_resume_flows_to_more_pages_without_losing_lines`: 14 jobs with 6 duty lines each → `pdf_page_count >= 2` and every string present.
  - `test_same_document_gives_identical_bytes`.
- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement** with ReportLab platypus (`SimpleDocTemplate` or `BaseDocTemplate`, `Paragraph`, `Table`, `Image`), `invariant=1`.
- [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Commit** — `git add nlp-service/training nlp-service/tests && git commit -m "feat(synthetic): PDF backend"`

---

### Task 5: DOCX backend

**Files:**
- Create: `render/docx_backend.py`
- Test: `tests/synthetic/test_render_docx.py`

**Interfaces:**
- Consumes: `Document` (blocks).
- Produces:
```python
render_docx(doc: Document) -> bytes
extract_docx_text(docx: bytes) -> str   # every w:t in word/document.xml, one line per w:p, including text inside tables and text boxes
```
- Rules (pinned): `Table` and `Columns` become real Word tables; cell shading and row heights use direct XML (python-docx has no API for them); fonts are set by name (`theme.sans.name` / `theme.serif.name`, no embedding); core properties `created` and `modified` are fixed to `2026-12-01`; text goes in via `add_run(text)`, which needs no escaping; `PhotoPlaceholder` is an inline picture.

- [ ] **Step 1: Write the failing tests**
  - Parametrized over `BLOCK_LAYOUTS`: `test_every_string_survives_extraction` (normalized substring).
  - `test_markup_characters_and_unicode_render_literally`, `test_long_resume_keeps_all_lines`.
  - `test_table_layouts_use_word_tables` (the sidebar and table layouts have at least one `w:tbl`).
  - `test_same_document_gives_identical_document_xml` (compare `word/document.xml`, not the zip bytes).
- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Commit** — `git add nlp-service/training nlp-service/tests && git commit -m "feat(synthetic): DOCX backend"`

---

### Task 6: DOCX floating text boxes

**Files:**
- Create: `render/docx_textbox.py`
- Test: `tests/synthetic/test_render_docx_textbox.py`

**Interfaces:**
- Produces:
```python
render_docx_textboxes(job: RenderJob, theme: Theme) -> bytes
```
- Rules (pinned): the layout has a left box (about 34% width, shaded) with `personal_details`, `skills`, `certifications`, and a right box with every other section, both as anchored DrawingML text boxes (`wp:anchor` with `wps:txbx`) written as direct XML. Each heading and line appears exactly once and unmodified; the same core-property fixing as Task 5. The document must open with `python-docx` after saving.

- [ ] **Step 1: Write the failing tests**
  - `test_every_heading_and_line_survives_extraction` (using `extract_docx_text` from Task 5, which must read text-box text).
  - `test_document_xml_contains_two_anchored_text_boxes`, `test_file_reopens_with_python_docx`.
  - `test_markup_characters_and_unicode_render_literally`.
- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement** with raw XML appended to the body. If Word emits both `mc:Choice` and `mc:Fallback` copies, keep both; duplicates in extraction are acceptable because checks are substring-based.
- [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Commit** — `git add nlp-service/training nlp-service/tests && git commit -m "feat(synthetic): DOCX textbox layout"`

---

### Task 7: Scan effects

**Files:**
- Create: `render/degrade.py`
- Test: `tests/synthetic/test_render_scan.py`

**Interfaces:**
- Produces:
```python
@dataclass(frozen=True)
class ScanPreset: dpi: int; max_rotation_deg: float; noise_sigma: float; blur_sigma: float
                  jpeg_quality: int; contrast_range: tuple[float, float]; grayscale: bool; edge_shadow: float
SCAN_PRESETS: dict[str, ScanPreset]            # keys: clean, mild, medium, heavy
rasterize_pdf(pdf: bytes, dpi: int) -> list[Image.Image]          # pypdfium2, RGB
apply_scan(img: Image.Image, preset: ScanPreset, rng: random.Random) -> tuple[Image.Image, dict]   # dict = the sampled values, for the manifest
to_scanned_pdf(pages: Sequence[Image.Image], jpeg_quality: int) -> bytes   # one image per page, Pillow PDF writer
```
- Values (my call, adjustable only by changing this table and its test):

| level | dpi | max rotation | noise σ | blur σ | JPEG | contrast | grayscale | edge shadow |
|---|---|---|---|---|---|---|---|---|
| clean | 200 | 0 | 0 | 0 | 90 | 1.0 to 1.0 | no | 0 |
| mild | 170 | 0.5° | 2 | 0.3 | 80 | 0.95 to 1.05 | no | 0.05 |
| medium | 140 | 1.5° | 5 | 0.6 | 65 | 0.80 to 1.10 | yes | 0.15 |
| heavy | 100 | 3.0° | 10 | 1.0 | 45 | 0.65 to 1.20 | yes | 0.30 |

- Rules (pinned): `clean` returns the image unchanged apart from rotation 0; rotation is a sampled angle in `[-max, +max]` with a white fill; the same `rng` seed gives the same image.

- [ ] **Step 1: Write the failing tests** (make a clean PDF with the Task 4 backend as the source)
  - `test_rasterize_returns_one_image_per_page_at_requested_dpi` (A4 at 200 dpi is about 1654 × 2339).
  - `test_clean_preset_leaves_pixels_unchanged`.
  - `test_severity_increases_with_level`: the PSNR against the clean raster decreases from mild to medium to heavy for the same seed.
  - `test_same_seed_same_pixels` and `test_different_seed_different_pixels`.
  - `test_sampled_rotation_within_preset_limit`.
  - `test_scanned_pdf_has_page_count_of_source_and_no_text_layer`: the PDF text extractor returns an empty or near-empty string.
- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement** with NumPy and OpenCV (Gaussian noise, `GaussianBlur`, `warpAffine` for rotation, a darkened gradient along the page edges for the shadow).
- [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Commit** — `git add nlp-service/training nlp-service/tests && git commit -m "feat(synthetic): scan effects"`

---

### Task 8: Phone-photo effects and encoding

**Files:**
- Modify: `render/degrade.py`
- Test: `tests/synthetic/test_render_photo.py`

**Interfaces:**
- Produces:
```python
@dataclass(frozen=True)
class PhotoPreset: long_edge_px: int; max_rotation_deg: float; perspective_jitter: float
                   lighting_strength: float; blur_sigma: float; motion_blur_px: int; jpeg_quality: int
PHOTO_PRESETS: dict[str, PhotoPreset]          # keys: mild, medium, heavy (no clean)
apply_photo(page: Image.Image, preset: PhotoPreset, rng: random.Random) -> tuple[Image.Image, dict]
class HeicUnavailable(RuntimeError): ...
encode_photo(img: Image.Image, extension: str, jpeg_quality: int) -> bytes   # "jpg" | "png" | "heic"
```
- Values (my call):

| level | long edge | max rotation | perspective jitter (fraction of size) | lighting | blur σ | motion blur | JPEG |
|---|---|---|---|---|---|---|---|
| mild | 2400 px | 3° | 0.015 | 0.15 | 0.5 | 0 | 85 |
| medium | 1600 px | 6° | 0.03 | 0.30 | 1.0 | 0 | 70 |
| heavy | 1000 px | 10° | 0.05 | 0.50 | 1.6 | 7 px | 50 |

- Rules (pinned): the page is warped by `cv2.warpPerspective` with corners jittered by the preset, placed on a procedurally generated desk background (a brown or grey noise texture, no external images); lighting is a smooth brightness gradient across the photo; PNG ignores `jpeg_quality`; `encode_photo` for `heic` uses `pillow_heif` and raises `HeicUnavailable` if the import fails.

- [ ] **Step 1: Write the failing tests**
  - `test_output_long_edge_matches_preset`, `test_same_seed_same_image`.
  - `test_severity_increases_with_level` (PSNR against a resized clean render decreases mild → medium → heavy).
  - `test_rotation_and_corner_jitter_within_limits` (from the returned dict).
  - `test_encode_jpg_and_png_produce_valid_images`.
  - `test_encode_heic_when_available` (skip if `pillow_heif` is missing) and `test_encode_heic_raises_heic_unavailable_when_missing` (monkeypatch the import to fail).
  - `test_heavy_photo_is_still_legible_to_ocr` (skip if `shutil.which("tesseract")` is empty): at least half of the name tokens in a known clean page are recovered by `pytesseract` from the heavy photo. This stops "heavy" from being useless data.
- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Commit** — `git add nlp-service/training nlp-service/tests && git commit -m "feat(synthetic): phone photo effects"`

---

### Task 9: Fact survival check

**Files:**
- Create: `render/factcheck.py`
- Test: `tests/synthetic/test_render_factcheck.py`

**Interfaces:**
- Consumes: `extract_pdf_text`, `extract_docx_text`, `RenderJob`.
- Produces:
```python
normalize(text: str) -> str     # Unicode NFC, all whitespace runs to one space, stripped
missing_strings(extracted: str, job: RenderJob) -> list[str]   # headings and non-empty lines not found as normalized substrings
check_clean_render(data: bytes, extension: str, job: RenderJob) -> list[str]   # extension "pdf" or "docx"
```
- Rules (pinned): the check is per string and order-insensitive (two-column PDFs do not extract in reading order); it applies to the clean PDF before any degradation, and to the final file for `native_pdf` and `docx`; scans and photos cannot be checked by text extraction and get their check from the clean render.

- [ ] **Step 1: Write the failing tests**
  - `test_all_present_returns_empty_list`, `test_missing_line_is_reported`, `test_whitespace_and_line_wrap_differences_do_not_fail`.
  - `test_nfc_and_decomposed_accents_match` (decomposed `ñ` in the output matches a composed `ñ` in the job).
  - `test_order_does_not_matter`.
  - `test_check_clean_render_detects_a_dropped_line_in_a_real_pdf` (render a document with one line removed, check against the full job).
- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Commit** — `git add nlp-service/training nlp-service/tests && git commit -m "feat(synthetic): fact survival check"`

---

### Task 10: Output writer, manifest, and runner

**Files:**
- Create: `render/output.py`, `training/synthetic/render_resumes.py`
- Test: `tests/synthetic/test_render_runner.py`

**Interfaces:**
- Consumes: everything above.
- Produces:
```python
render_one(job: RenderJob, seed: int, out_dir: Path, sans, serif) -> dict   # the manifest record; writes the file only on success
main(argv: Sequence[str] | None = None) -> int
```
- Manifest: `data/synthetic/render_manifest.jsonl`, one line per attempt, flushed, latest line per id wins. Keys: `id`, `status` (`ok`, `fact_check_failed`, `error`, `skipped_heic_unavailable`), `path` (relative to `out_dir`, `null` unless `ok`), `split`, `layout`, `file_format`, `file_extension`, `quality_level`, `pages`, `bytes`, `effects` (the dict from Tasks 7 and 8, or null), `theme` (`sans`, `serif`, `body_font`, `base_pt`, `accent_hex`), `fact_check` (`ok` or `failed`), `missing_strings` (list), `error` (string or null), `ts`.
- Dispatch (pinned): `native_pdf` → `render_pdf`; `docx` → `render_docx`, or `render_docx_textboxes` when `layout == "docx_textboxes"`; `scanned_pdf` → clean PDF, `rasterize_pdf` at the preset's dpi, `apply_scan` per page, `to_scanned_pdf`; `phone_photo` → clean PDF, `rasterize_pdf` at 150 dpi, first page only, `apply_photo`, `encode_photo`. The fact check runs on the clean render first; any missing string gives `fact_check_failed` and no file. A `docx_textboxes` layout paired with a non-docx format is an `error`.
- CLI (pinned): `python -m training.synthetic.render_resumes [--seed 20261201] [--limit N] [--ids ID ...] [--out-dir data/synthetic/files] [--manifest data/synthetic/render_manifest.jsonl] [--font-dir DIR ...] [--retry-failed]`. Files are named `<id>.<extension>`, written as `<id>.<extension>.tmp` and renamed. An id with an `ok` manifest line and an existing non-empty file is skipped; failed ids are skipped unless `--retry-failed`. One failing resume never stops the run. The end prints a summary table: counts by `file_format` × `status`, then by `layout`, then by `quality_level`. A half-written last manifest line is ignored when reading.

- [ ] **Step 1: Write the failing tests** (small fixtures, 1 resume per format, a fixed seed)
  - `test_each_format_writes_a_file_with_the_planned_extension` (pdf, docx, scanned pdf, jpg, png).
  - `test_manifest_record_has_all_keys_and_relative_path`.
  - `test_same_seed_gives_same_manifest_effects_and_theme`.
  - `test_fact_check_failure_writes_no_file_and_records_missing_strings`.
  - `test_heic_without_pillow_heif_is_skipped_not_crashed`.
  - `test_rerun_skips_ok_ids_and_retry_failed_retries_failed_ones`.
  - `test_half_written_last_manifest_line_is_ignored` and `test_killed_run_leaves_no_final_named_partial_file` (simulate an exception after the temp write).
  - `test_one_error_does_not_stop_the_run`.
  - `test_summary_table_counts_match_manifest`.
- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run to verify pass**, then `python -m pytest tests/synthetic -q` → all green.
- [ ] **Step 5: Commit** — `git add nlp-service/training nlp-service/tests && git commit -m "feat(synthetic): resume file runner"`

---

### Task 11: Smoke run and notes

**Files:**
- Create: `docs/synthetic-rendering.md`

- [ ] **Step 1: Run a small batch.** `python -m training.synthetic.render_resumes --limit 20` → expect every status `ok`; any `fact_check_failed` is investigated, not hidden. Run it again and confirm it skips all 20.
- [ ] **Step 2: Look at the files yourself.** Open one file per layout (8) and one per format (4) and check: no black boxes, no overlapping text, the photo is a silhouette, a heavy scan or photo is hard but still readable. Write what you found, one line each, into the notes file.
- [ ] **Step 3: Write `docs/synthetic-rendering.md`:** what varies (layout, format, quality, theme), the preset tables, which layouts are train, dev, or test, the manifest keys, how to rerun, and the known limits (scans are made from the same PDF render, so layout and facts are the same; HEIC depends on `pillow-heif`).
- [ ] **Step 4: Commit** — `git add docs && git commit -m "docs(synthetic): rendering notes"`
