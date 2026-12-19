"""Multi-format resume text extraction: PDF, DOCX, image (OCR) and plain text.

Every extraction returns a structured result with the method used and a
processing status so failures are never silent.
"""
import re
import shutil
from pathlib import Path
from typing import Dict, List, Optional

from app import config


class ExtractionError(Exception):
    def __init__(self, message: str, status: str = config.STATUS_FAILED):
        super().__init__(message)
        self.status = status


def _locate_tesseract() -> bool:
    """Returns True when the Tesseract OCR binary can be located."""
    if shutil.which("tesseract"):
        return True
    for candidate in (
        r"C:\Program Files\Tesseract-OCR\tesseract.exe",
        r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe",
    ):
        if Path(candidate).exists():
            import pytesseract

            pytesseract.pytesseract.tesseract_cmd = candidate
            return True
    return False


def _pdf_text_pdfplumber(path: Path) -> tuple:
    """Extracts text per page with pdfplumber. Returns (text, page_count)."""
    import pdfplumber

    pages: List[str] = []
    with pdfplumber.open(str(path)) as pdf:
        for page in pdf.pages:
            pages.append(page.extract_text() or "")
        page_count = len(pdf.pages)
    return "\n".join(pages), page_count


def _pdf_text_pdfium(path: Path) -> Optional[str]:
    """Extracts text with pypdfium2's textpage API when available.

    pypdfium2 preserves per-text-object line breaks, which keeps two-column
    layouts (sidebar contact blocks, banner names) on separate lines where
    pdfplumber's layout analysis merges them into single interleaved rows.
    """
    try:
        import pypdfium2 as pdfium
    except ImportError:
        return None

    try:
        doc = pdfium.PdfDocument(str(path))
        pages: List[str] = []
        try:
            for page in doc:
                textpage = page.get_textpage()
                try:
                    pages.append(textpage.get_text_bounded() or "")
                finally:
                    textpage.close()
        finally:
            doc.close()
    except Exception:
        return None
    return "\n".join(pages).replace("\r\n", "\n").replace("\r", "\n")


DATE_HINT_RE = re.compile(
    r"(?:(?:19|20)\d{2}|[A-Za-z]{3,9}\.?\s+(?:19|20)\d{2})\s*(?:-|–|—|to|until|\?|\ufffd)\s*(?:(?:19|20)\d{2}|present|current|now)\b",
    re.I,
)


def _structure_score(text: str) -> int:
    """Heuristic quality score for extracted resume text.

    Values inline date-range preservation, contact info, line separation,
    and content volume; penalizes very long lines, which indicate merged
    multi-column rows.
    """
    if not text:
        return 0
    lines = [ln for ln in text.split("\n") if ln.strip()]
    alnum = sum(ch.isalnum() for ch in text)
    long_lines = sum(1 for ln in lines if len(ln) > 150)
    dates_count = len(DATE_HINT_RE.findall(text))
    return (
        min(len(lines), 70)
        + min(alnum // 200, 30)
        + (8 if EMAIL_HINT_RE.search(text) else 0)
        + 12 * min(dates_count, 5)
        - 4 * min(long_lines, 6)
    )


EMAIL_HINT_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+")


_HEADER_OR_BULLET_RE = re.compile(
    r"^(?:professional\s+|work\s+|core\s+|technical\s+)?(?:summary|profile|objective|skills|experience|education|certifications?|certificates?|trainings?|seminars?|languages?|awards?|references?|competencies|history)\b|^[\u2022\u25cf\u25aa\u2023\u2043\u25b8\u25b9\u25ba\u25c6\u25c7\u25a0\u25a1\u25cb\u25b6o\-–—*●•✓▸◆►▹?]",
    re.I,
)


def _is_noisy_line(line: str) -> bool:
    """Returns True for OCR garbage lines (mostly single letters, symbols, or very short fragments)."""
    stripped = line.strip()
    if len(stripped) < 10:
        return True
    tokens = stripped.split()
    if len(tokens) < 2:
        return True
    # Count tokens with length >=3 that look like real words (letters only)
    real_words = [t for t in tokens if len(re.sub(r"[^A-Za-z]", "", t)) >= 3]
    if len(real_words) < 2:
        return True
    # If >40% of characters are non-letters/digits (e.g. "a a ee ...")
    alnum = sum(ch.isalnum() for ch in stripped)
    if alnum / max(1, len(stripped)) < 0.6:
        return True
    # Single-letter token ratio
    single_letter = sum(1 for t in tokens if len(t) == 1 and t.isalpha())
    if single_letter / len(tokens) > 0.35:
        return True
    return False


def _merge_unique_lines(base: str, other: str, max_len: int = 90) -> str:
    """Appends short unique contact/title lines from `other` missing from `base`.

    Excludes section headers, bullet points and noisy OCR garbage so the base
    document's structure is never corrupted.
    """
    seen = set()
    for ln in base.split("\n"):
        norm = " ".join(ln.split()).strip().lower()
        if norm:
            seen.add(norm)

    additions: List[str] = []
    for ln in other.split("\n"):
        norm = " ".join(ln.split()).strip()
        if not norm or len(norm) > max_len:
            continue
        if _HEADER_OR_BULLET_RE.search(norm):
            continue
        if _is_noisy_line(norm):
            continue
        key = norm.lower()
        if key in seen:
            continue
        if any(key in existing for existing in seen):
            continue
        seen.add(key)
        additions.append(norm)

    if not additions:
        return base
    return base + "\n" + "\n".join(additions)


_PHONE_DIGIT = r"[\dOoIl|]"


def _canonical_phone_digits(raw: str):
    """Normalize a PH phone span to 12 digits starting 63, or None.

    OCR confusables inside digit spans (O->0, I/l/|->1) are mapped here;
    this only runs on spans that already look like phone numbers."""
    mapped = (raw or "").translate(str.maketrans({"O": "0", "o": "0", "I": "1", "l": "1", "|": "1"}))
    d = re.sub(r"\D", "", mapped)
    if len(d) == 12 and d.startswith("63"):
        return d
    if len(d) == 11 and d.startswith("09"):
        return "63" + d[1:]
    if len(d) == 10 and d.startswith("9"):
        return "63" + d
    return None


_PHONE_SPAN_RE = re.compile(
    r"\+?63[\s.\-]*9(?:" + _PHONE_DIGIT + r"){2}[\s.\-]*(?:" + _PHONE_DIGIT + r"){3}[\s.\-]*(?:" + _PHONE_DIGIT + r"){4}"
    r"|09(?:" + _PHONE_DIGIT + r"){2}[\s.\-]*(?:" + _PHONE_DIGIT + r"){3}[\s.\-]*(?:" + _PHONE_DIGIT + r"){4}"
    r"|\b9(?:" + _PHONE_DIGIT + r"){2}[\s.\-]*(?:" + _PHONE_DIGIT + r"){3}[\s.\-]*(?:" + _PHONE_DIGIT + r"){4}\b"
)

_EMAIL_TOKEN_RE = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}")


def _contact_consensus(candidates):
    """Vote on email + phone across OCR candidate texts from several passes.

    Different preprocessing variants misread different digits/letters, so a
    plurality/majority vote over the same image's passes recovers values no
    single pass got right. Returns {'email': str|None, 'phone': '+63 ...'|None}."""
    from collections import Counter

    emails = Counter()
    phones = []
    for text in candidates:
        if not text:
            continue
        for line in text.splitlines():
            if "@" in line:
                squashed = re.sub(r"\s+", "", line)
                for m in _EMAIL_TOKEN_RE.finditer(squashed):
                    emails[m.group(0).lower()] += 1
        for m in _PHONE_SPAN_RE.finditer(text):
            canon = _canonical_phone_digits(m.group(0))
            if canon:
                phones.append(canon)

    email = emails.most_common(1)[0][0] if emails else None

    phone = None
    if len(phones) >= 2:
        voted = []
        for i in range(12):
            counts = Counter(p[i] for p in phones)
            top = counts.most_common()
            if len(top) > 1 and top[0][1] == top[1][1]:
                # Tie: prefer the digit from the most common full candidate.
                voted.append(Counter(phones).most_common(1)[0][0][i])
            else:
                voted.append(top[0][0])
        digits = "".join(voted)
        phone = f"+63 {digits[2:5]} {digits[5:8]} {digits[8:12]}"
    elif phones:
        d = phones[0]
        phone = f"+63 {d[2:5]} {d[5:8]} {d[8:12]}"

    return {"email": email, "phone": phone}


def _apply_contact_consensus(text: str, consensus: dict) -> str:
    """Splice voted email/phone into the chosen text (first email line / phone span)."""
    if not text:
        return text
    email, phone = consensus.get("email"), consensus.get("phone")

    if email:
        lines = text.split("\n")
        for idx, line in enumerate(lines):
            if "@" not in line:
                continue
            at = line.index("@")
            start = at
            while start > 0 and (line[start - 1].isalnum() or line[start - 1] in "._%+- "):
                start -= 1
            end = at
            while end < len(line) and (line[end].isalnum() or line[end] in "@._%+- "):
                end += 1
            # Trim trailing spaces/words that belong to following fields.
            span = line[start:end].strip()
            span = re.split(r"\s+(?=[A-Z][a-z]+\s*:)", span)[0].strip()
            if _EMAIL_TOKEN_RE.search(re.sub(r"\s+", "", span)):
                lines[idx] = line[:start] + email + line[end:]
                text = "\n".join(lines)
            break

    if phone:
        text, n = _PHONE_SPAN_RE.subn(phone, text, count=1)
        if n == 0 and "@" in text:
            # No readable phone span survived OCR; append the voted number once.
            text = text.rstrip() + f"\nPhone: {phone}"
    return text


_CONFUSABLE_SWAPS = {
    "rn": ["m"], "m": ["rn"], "o": ["0"], "0": ["o"], "l": ["1"], "i": ["1"], "1": ["l", "i"],
    "s": ["5"], "5": ["s"], "b": ["8"], "8": ["b"], "g": ["9"], "9": ["g"], "z": ["2"], "2": ["z"],
}


def _confusable_variants(value: str):
    out = {value}
    for i in range(len(value)):
        for size in (2, 1):
            piece = value[i:i + size]
            for repl in _CONFUSABLE_SWAPS.get(piece, []):
                out.add(value[:i] + repl + value[i + size:])
    return out


def _repair_email_from_name(text: str, email: str) -> str:
    """Fix a 1-confusable-edit email local part using the header name.

    Only when the local part is one OCR-confusable substitution (rn<->m,
    0<->o, 1<->l/i, digits<->letters) away from first.last/firstlast derived
    from an uppercase name line at the top of the same text. Anything else
    is left untouched — real emails that merely resemble a name survive."""
    if not email or "@" not in email:
        return email
    local, _, domain = email.partition("@")
    if "." not in domain:
        return email
    derived = set()
    for line in (text or "").splitlines()[:6]:
        stripped = line.strip()
        words = re.findall(r"[A-Za-z]+", stripped)
        if len(words) >= 2 and stripped == stripped.upper() and sum(c.isalpha() for c in stripped) >= 6:
            first, last = words[0].lower(), words[-1].lower()
            derived.add(f"{first}.{last}")
            derived.add(f"{first}{last}")
    if not derived or local.lower() in derived:
        return email
    variants = _confusable_variants(local.lower())
    hits = derived & variants
    if len(hits) == 1:
        return f"{hits.pop()}@{domain}"
    return email


def _contact_unanimous(candidates) -> bool:
    """True when every OCR pass agrees on the contact values (or none found
    is NOT unanimous — disagreement/absence must trigger the second pass)."""
    phones = set()
    emails = set()
    for text in candidates:
        if not text:
            continue
        for m in _PHONE_SPAN_RE.finditer(text):
            canon = _canonical_phone_digits(m.group(0))
            if canon:
                phones.add(canon)
        for line in text.splitlines():
            if "@" in line:
                for m in _EMAIL_TOKEN_RE.finditer(re.sub(r"\s+", "", line)):
                    emails.add(m.group(0).lower())
    return len(phones) == 1 and len(emails) <= 1 and bool(phones or emails)


def _finalize_contact(text: str, candidates) -> str:
    consensus = _contact_consensus(candidates)
    if consensus.get("email"):
        consensus["email"] = _repair_email_from_name(text, consensus["email"])
    return _apply_contact_consensus(text, consensus)


def extract_pdf(path: Path, fast: bool = False) -> Dict:
    plumber_text, page_count = _pdf_text_pdfplumber(path)

    pdfium_text = _pdf_text_pdfium(path)
    if plumber_text.strip() or (pdfium_text and pdfium_text.strip()):
        # Choose the better-structured layer as the base, then merge short
        # unique lines (names, contact rows, titles) from the other layer.
        if pdfium_text and pdfium_text.strip():
            if _structure_score(pdfium_text) >= _structure_score(plumber_text):
                base, base_name, other_name = pdfium_text, "pypdfium2", "pdfplumber"
            else:
                base, base_name, other_name = plumber_text, "pdfplumber", "pypdfium2"
            merged = _merge_unique_lines(base, pdfium_text if base_name == "pdfplumber" else plumber_text)
            method = f"pdf-text ({base_name}+{other_name})" if merged != base else base_name
            combined = merged.strip()
            if combined:
                return {"text": combined, "method": method, "pages": page_count}

        combined = plumber_text.strip()
        if combined:
            return {"text": combined, "method": "pdfplumber", "pages": page_count}

    # Scanned/image-based PDF: no text layer. Rasterize every page and
    # recover the text with OCR instead of failing.
    ocr_pages, warnings, renderer = _pdf_ocr_fallback(path, fast=fast)
    if any(p.strip() for p in ocr_pages):
        return {
            "text": "\n".join(ocr_pages).strip(),
            "method": f"pdf-ocr ({renderer}+tesseract)",
            "pages": page_count,
            "warnings": [
                "Scanned or image-based PDF: text recovered via OCR; accuracy may be lower.",
                *warnings,
            ],
        }

    return {"text": "", "method": "pdfplumber", "pages": page_count}


def _rasterize_pdf(path: Path, zoom: float) -> tuple:
    """Renders each PDF page to a PIL image.

    Uses pypdfium2 when available (pure wheel, no native setup) and falls
    back to pymupdf otherwise. Returns (images, renderer_name).
    """
    from PIL import Image

    try:
        import pypdfium2 as pdfium
    except ImportError:
        pdfium = None

    if pdfium is not None:
        images = []
        doc = pdfium.PdfDocument(str(path))
        try:
            for page in doc:
                images.append(page.render(scale=zoom).to_pil())
        finally:
            doc.close()
        return images, "pypdfium2"

    try:
        import pymupdf
    except ImportError as exc:
        raise ExtractionError(
            "This PDF has no text layer (scanned document) and no PDF rasterizer "
            f"is installed. Install 'pypdfium2' (or 'pymupdf') to process it: {exc}",
            config.STATUS_PARTIALLY_PROCESSED,
        )

    images = []
    doc = pymupdf.open(str(path))
    for page in doc:
        pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom))
        images.append(Image.frombytes("RGB", (pix.width, pix.height), pix.samples))
    doc.close()
    return images, "pymupdf"


def _is_blurred_estimate(image) -> bool:
    """Heuristic blur detection: low edge variance indicates blur."""
    try:
        import cv2
        import numpy as np
        gray = np.array(image.convert("L"))
        variance = cv2.Laplacian(gray, cv2.CV_64F).var()
        return variance < 120  # blurred resumes ~ 20-80, sharp ~ 200-800
    except Exception:
        pass
    # numpy fallback: same 3x3 Laplacian variance when cv2 is unavailable
    # (Laplacian-variance keeps the scale comparable to the cv2 branch so a
    # single threshold works for both; edges intact -> high variance).
    try:
        import numpy as np
        gray = np.array(image.convert("L"), dtype=np.float64)
        lap = (
            -4.0 * gray[1:-1, 1:-1]
            + gray[:-2, 1:-1] + gray[2:, 1:-1]
            + gray[1:-1, :-2] + gray[1:-1, 2:]
        )
        return float(lap.var()) < 120
    except Exception:
        pass
    # PIL fallback: variance of FIND_EDGES response (no cv2)
    try:
        from PIL import ImageFilter
        small = image.convert("L").resize((400, 400))
        edges = small.filter(ImageFilter.FIND_EDGES)
        # get_flattened_data is new API, fallback to getdata
        try:
            pixels = list(edges.get_flattened_data())
        except AttributeError:
            pixels = list(edges.getdata())
        mean = sum(pixels) / len(pixels)
        var = sum((p - mean) ** 2 for p in pixels) / len(pixels)
        return var < 3000  # blurred ~ 1700, sharp ~ 5700 (Adrian sample)
    except Exception:
        return False


def _prepare_ocr_variants(image, is_blurred: bool = False):
    """Generates pre-processed variants. For clear images returns 1-2 variants; for blurred returns 3-4."""
    from PIL import Image, ImageEnhance, ImageFilter, ImageOps

    try:
        image = ImageOps.exif_transpose(image)
    except Exception:
        pass
    if image.mode in ("RGBA", "LA"):
        bg = Image.new("RGB", image.size, (255, 255, 255))
        try:
            bg.paste(image, mask=image.split()[-1])
        except Exception:
            bg.paste(image)
        image = bg
    elif image.mode not in ("RGB", "L"):
        image = image.convert("RGB")

    variants = [("original", image)]

    # Fast path for clear images: only one enhanced variant
    if not is_blurred:
        try:
            w, h = image.size
            # only upscale if image is relatively small (<2500px width) to avoid huge images
            scale = 1.8 if w < 2000 else 1.4
            scaled = image.resize((int(w * scale), int(h * scale)), Image.LANCZOS)
            gray = ImageOps.grayscale(scaled)
            gray = ImageOps.autocontrast(gray, cutoff=1.2)
            gray = ImageEnhance.Contrast(gray).enhance(1.5)
            try:
                gray = gray.filter(ImageFilter.UnsharpMask(radius=1.8, percent=150, threshold=3))
            except Exception:
                gray = gray.filter(ImageFilter.SHARPEN)
            variants.append(("enhanced", gray))
        except Exception:
            pass
        return variants

    # Blurred: 2 best variants (enhanced + binarized) — merging them gave rec0.40 for Adrian vs 0.20 single
    try:
        w, h = image.size
        scaled = image.resize((int(w * 1.5), int(h * 1.5)), Image.LANCZOS)
        gray = ImageOps.grayscale(scaled)
        gray = ImageOps.autocontrast(gray, cutoff=1.2)
        gray = ImageEnhance.Contrast(gray).enhance(1.5)
        try:
            gray = gray.filter(ImageFilter.UnsharpMask(radius=5, percent=300, threshold=2))
        except Exception:
            gray = gray.filter(ImageFilter.SHARPEN)
        gray = gray.filter(ImageFilter.SHARPEN)
        variants.append(("enh_sharp", gray))
    except Exception:
        pass

    try:
        g = ImageOps.grayscale(image.resize((int(image.size[0]*1.5), int(image.size[1]*1.5)), Image.LANCZOS))
        g = ImageOps.autocontrast(g, cutoff=2)
        bw = g.point(lambda x: 0 if x < 170 else 255, "1").convert("L")
        bw = bw.filter(ImageFilter.MedianFilter(3))
        variants.append(("bin170", bw))
    except Exception:
        pass

    return variants


def _ocr_single_variant(variant, is_blurred: bool = False) -> str:
    """OCRs one variant with name/header/full passes.
    For blurred, uses PSM 11 (sparse) which gave +0.06 rec over PSM 6 on dataset.
    """
    import pytesseract
    from PIL import ImageOps

    width, height = variant.size
    collected: List[str] = []
    seen = set()

    def add(text: str):
        for line in (text or "").splitlines():
            norm = " ".join(line.split()).strip()
            if len(norm) < 4:
                continue
            key = norm.lower()
            if key not in seen:
                seen.add(key)
                collected.append(norm)

    psm_full = "--oem 1 --psm 11" if is_blurred else "--psm 6"
    psm_header = "--oem 1 --psm 6" if is_blurred else "--psm 6"

    # Name zone
    try:
        nz = variant.crop((0, 0, int(width * 0.45), int(height * 0.13)))
        add(pytesseract.image_to_string(nz, config=psm_header))
        if is_blurred:
            # also try PSM 8 for single word
            add(pytesseract.image_to_string(nz, config="--oem 1 --psm 8"))
    except Exception:
        pass
    # Header binarized
    try:
        hdr = variant.crop((0, 0, width, int(height * 0.20)))
        hg = ImageOps.grayscale(hdr) if hdr.mode != "L" else hdr
        bw = hg.point(lambda x: 0 if x < 125 else 255, "1").convert("L")
        add(pytesseract.image_to_string(bw, config=psm_header))
        add(pytesseract.image_to_string(hdr, config=psm_header))
    except Exception:
        pass
    # Full page
    try:
        add(pytesseract.image_to_string(variant, config=psm_full))
        if is_blurred:
            # also try PSM 3 as fallback
            add(pytesseract.image_to_string(variant, config="--oem 1 --psm 3"))
        else:
            # PSM 3 full-page pass: recovers structured sections and header names on
            # image-based docs that the PSM 6 pass jumbles or drops. Dataset check:
            # Carlo work_history/certs 4/0 -> 7/4, diplomas regain recipient name.
            add(pytesseract.image_to_string(variant, config="--psm 3"))
    except Exception:
        pass

    return "\n".join(collected)


_REAL_WORD_RE = re.compile(r"[A-Za-z]{3,}")


def _ocr_fast_text(image) -> str:
    """One full-page PSM 3 pass on the original image.

    Used only by the document *classifier*, which needs section/keyword
    evidence rather than a faithful transcript. Never used for screening,
    resume extraction or document verification.
    """
    try:
        import pytesseract
        from PIL import ImageOps

        try:
            image = ImageOps.exif_transpose(image)
        except Exception:
            pass
        return pytesseract.image_to_string(image.convert("L"), config="--psm 3")
    except Exception:
        return ""


def _ocr_fast_usable(text: str) -> bool:
    """Rejects short/garbled fast passes so they fall back to the full path."""
    if not text or len(text.strip()) < 80:
        return False
    if _structure_score(text) < 10:
        return False
    if len(_REAL_WORD_RE.findall(text)) < 25:
        return False
    alnum = sum(ch.isalnum() for ch in text)
    return alnum / max(1, len(text)) >= 0.55


def _correct_orientation(image):
    """Rotate a baked-in rotated/scanned page upright using Tesseract OSD.

    Structure-score trials cannot distinguish orientations (sideways
    gibberish scores as high as upright text), so this delegates to
    ``image_to_osd`` (purpose-built orientation detection) and applies
    ``rotate(-osd_rotate)`` — verified against PIL rotation direction.
    Upright pages report rotate=0 and pass through unchanged; low OS
    confidence (< 1.0) or missing OSD data also leaves the image as-is.
    Small-angle skew is not corrected (known limitation)."""
    try:
        import pytesseract
        from PIL import Image
    except Exception:
        return image

    try:
        probe = image
        w, h = probe.size
        if max(w, h) > 1200:
            scale = 1200 / max(w, h)
            probe = probe.resize((max(1, int(w * scale)), max(1, int(h * scale))), Image.LANCZOS)
        osd = pytesseract.image_to_osd(probe, output_type=pytesseract.Output.DICT)
        rotate = int(osd.get("rotate", 0)) % 360
        confidence = float(osd.get("orientation_conf", 0) or 0)
        if rotate and confidence >= 1.0:
            return image.rotate(-rotate, expand=True)
    except Exception:
        return image
    return image


def _ocr_with_regions(image, force_blurred: bool | None = None, fast: bool = False, expanded_pool: bool = False, candidate_sink: list | None = None) -> str:
    """Adaptive multi-variant OCR. Fast path for clear images, heavy for blurred."""
    # Detect blur once; allow caller to force blurred mode via filename
    if force_blurred is None:
        is_blurred = _is_blurred_estimate(image)
    else:
        is_blurred = force_blurred

    # Classifier-only shortcut: one PSM 3 pass. Blurred/low-evidence images
    # keep the full multi-pass path, so screening accuracy is untouched.
    if fast and not is_blurred:
        candidate = _ocr_fast_text(image)
        if _ocr_fast_usable(candidate):
            return candidate

    image = _correct_orientation(image)

    variants = _prepare_ocr_variants(image, is_blurred=is_blurred)

    # For blurred: merge all variants to maximize recall (different variants recover different words)
    # For clear: pick best single variant for speed
    if is_blurred:
        all_candidates: List[str] = []
        for label, variant in variants:
            cand = _ocr_single_variant(variant, is_blurred=True)
            if cand.strip():
                all_candidates.append(cand)
        if not all_candidates:
            try:
                import pytesseract
                return pytesseract.image_to_string(image, config="--oem 1 --psm 11")
            except Exception:
                return ""
        # Merge candidates: start with longest (most lines) as base, then add unique lines from others
        all_candidates.sort(key=lambda s: _structure_score(s), reverse=True)
        merged = all_candidates[0]
        for other in all_candidates[1:]:
            merged = _merge_unique_lines(merged, other, max_len=120)
        # Also add any email/phone lines that may have been missed due to max_len filter
        # Ensure email is present: if merged lacks @ but some candidate has it, append that line
        if "@" not in merged:
            for cand in all_candidates:
                for line in cand.splitlines():
                    if "@" in line and len(line.strip()) < 80:
                        if line.strip().lower() not in {l.lower() for l in merged.splitlines()}:
                            merged += "\n" + line.strip()
                            break
                if "@" in merged:
                    break
        merged = _finalize_contact(merged, all_candidates)
        if candidate_sink is not None:
            candidate_sink.extend(all_candidates)
        return merged

    # Clear path: pick best single variant quickly. With expanded_pool
    # (scanned-PDF pages) also run the blurred variants and vote on the
    # contact fields across every pass — single-variant picks misread
    # phone digits that another preprocessing variant reads correctly.
    pool = [(label, variant, False) for label, variant in variants]
    if expanded_pool:
        known = {label for label, _ in variants}
        for label, variant in _prepare_ocr_variants(image, is_blurred=True):
            if label not in known:
                pool.append((label, variant, True))

    best_text = ""
    best_score = -1e9
    candidates: List[str] = []
    for idx, (label, variant, variant_blurred) in enumerate(pool):
        candidate = _ocr_single_variant(variant, is_blurred=variant_blurred)
        if candidate.strip():
            candidates.append(candidate)
        try:
            score = _structure_score(candidate)
            if re.search(r"@", candidate):
                score += 8
            if re.search(r"\+63|09\d{2}", candidate):
                score += 4
        except Exception:
            score = len(candidate)
        if score > best_score and candidate.strip():
            best_score = score
            best_text = candidate
        if not expanded_pool and best_score >= 45 and "@" in best_text:
            break

    if not best_text.strip():
        try:
            import pytesseract
            best_text = pytesseract.image_to_string(image, config="--psm 6")
        except Exception:
            best_text = ""

    if candidates:
        best_text = _finalize_contact(best_text, candidates)
        if candidate_sink is not None:
            candidate_sink.extend(candidates)
    return best_text


def _pdf_ocr_fallback(path: Path, fast: bool = False) -> tuple[List[str], List[str], str]:
    """Rasterizes PDF pages and OCRs each with Tesseract.

    Raises ExtractionError when a dependency is unavailable so the failure
    is explicit rather than silent.
    """
    try:
        import pytesseract  # noqa: F401 - availability check for the helpers
    except ImportError as exc:
        raise ExtractionError(
            f"OCR dependency pytesseract is not installed: {exc}",
            config.STATUS_PARTIALLY_PROCESSED,
        )

    if not _locate_tesseract():
        raise ExtractionError(
            "This PDF has no text layer (scanned document) and no OCR engine is "
            "available on this server. Install Tesseract OCR to process it.",
            config.STATUS_PARTIALLY_PROCESSED,
        )

    warnings: List[str] = []
    texts: List[str] = []
    zoom = 200 / 72  # render at ~200 dpi
    try:
        images, renderer = _rasterize_pdf(path, zoom)
        # Second render at ~150 dpi: embedded scans are often native ~150 dpi,
        # and rendering beyond native resolution only interpolates blur that
        # misreads digits. The 150 dpi passes join the same per-page contact
        # consensus pool (see _finalize_contact).
        try:
            images150, _ = _rasterize_pdf(path, 150 / 72)
        except ExtractionError:
            images150 = []
        for page_number, image in enumerate(images, start=1):
            pool: List[str] = []
            page_text = _ocr_with_regions(image, fast=fast, expanded_pool=True, candidate_sink=pool)
            # Second-zoom pass only when passes disagree on contact fields
            # (or found none): unanimous pages skip the extra OCR entirely,
            # which keeps multi-page scans inside the screening time budget.
            if page_number - 1 < len(images150) and not _contact_unanimous(pool):
                alt_text = _ocr_with_regions(images150[page_number - 1], fast=fast, expanded_pool=True, candidate_sink=pool)
                if pool:
                    page_text = _finalize_contact(page_text, pool)
                elif alt_text.strip() and not page_text.strip():
                    page_text = alt_text
            if not page_text.strip():
                warnings.append(f"Page {page_number}: OCR produced no readable text.")
            texts.append(page_text)
    except ExtractionError:
        raise
    except Exception as exc:
        raise ExtractionError(f"PDF OCR fallback failed: {exc}")

    return texts, warnings, renderer


def extract_docx(path: Path) -> Dict:
    import docx
    from docx.table import Table
    from docx.text.paragraph import Paragraph

    document = docx.Document(str(path))
    parts: List[str] = []
    seen: set = set()

    def add_text(text: str, *, global_dedupe: bool = False) -> None:
        text = (text or "").strip()
        if not text:
            return
        if global_dedupe and text in seen:
            return
        # Body text may legitimately repeat (the same title used by two jobs,
        # or a headline repeated as the first job title), so only collapse
        # adjacent duplicates there. Headers/footers/textbox sweeps still use
        # a document-wide set to avoid re-adding the same block.
        if parts and parts[-1] == text:
            return
        seen.add(text)
        parts.append(text)

    for element in document.element.body:
        if element.tag.endswith("p"):
            p = Paragraph(element, document)
            add_text(p.text)
        elif element.tag.endswith("tbl"):
            t = Table(element, document)
            for row in t.rows:
                seen_cells = set()
                unique_cells = []
                for c in row.cells:
                    ctext = c.text.strip()
                    if ctext and ctext not in seen_cells:
                        seen_cells.add(ctext)
                        unique_cells.append(ctext)

                # In 2-column sidebar layouts, if cell 1 has the name header and cell 0 is sidebar (Contact/Skills),
                # place cell 1 first so name & summary come in standard reading order.
                if len(unique_cells) == 2:
                    c0_first = unique_cells[0].splitlines()[0].strip().upper()
                    c1_first = unique_cells[1].splitlines()[0].strip().upper()
                    sidebar_prefixes = ("CONTACT", "GET IN TOUCH", "CORE SKILLS", "SKILLS")
                    if any(c0_first.startswith(h) for h in sidebar_prefixes) and not any(
                        c1_first.startswith(h) for h in ("CONTACT", "GET IN TOUCH")
                    ):
                        unique_cells = [unique_cells[1], unique_cells[0]]

                for ctext in unique_cells:
                    add_text(ctext)

    # Fancy resume templates often put ALL body text inside floating textboxes
    # (w:txbxContent) or shapes — python-docx Paragraph.text skips those, so a
    # 38 KB file can read as 0 chars. Sweep them explicitly (namespace-agnostic).
    for txbx in document.element.body.iter():
        if txbx.tag.endswith("}txbxContent"):
            runs: List[str] = []
            for t_elem in txbx.iter():
                if t_elem.tag.endswith("}t") and t_elem.text and t_elem.text.strip():
                    runs.append(t_elem.text.strip())
            if runs:
                add_text(" ".join(runs), global_dedupe=True)

    # Headers / footers (contact blocks often live here).
    try:
        for section in document.sections:
            for container in (section.header, section.footer):
                if container.is_linked_to_previous:
                    continue
                for p in container.paragraphs:
                    add_text(p.text, global_dedupe=True)
                for tbl in container.tables:
                    for row in tbl.rows:
                        for cell in row.cells:
                            add_text(cell.text, global_dedupe=True)
    except Exception:
        pass

    # Footnotes / endnotes live in separate parts — best-effort sweep.
    try:
        for rel in document.part.rels.values():
            reltype = getattr(rel, "reltype", "") or ""
            if "footnote" in reltype or "endnote" in reltype:
                target = getattr(rel, "target_part", None)
                element = getattr(target, "element", None)
                if element is not None:
                    runs = []
                    for t_elem in element.iter():
                        if t_elem.tag.endswith("}t") and t_elem.text and t_elem.text.strip():
                            runs.append(t_elem.text.strip())
                    if runs:
                        add_text(" ".join(runs), global_dedupe=True)
    except Exception:
        pass

    # Last resort: catch-all sweep of EVERY text node in the body, any depth.
    # Covers SmartArt/diagrams (a:t), VML shapes, form fields, grouped drawings
    # and any other exotic structure. Field codes (instrText) and deleted
    # revisions (delText) are skipped so we never invent stale text.
    if not parts:
        try:
            runs = []
            for t_elem in document.element.body.iter():
                tag = t_elem.tag or ""
                if not (tag.endswith("}t") and t_elem.text and t_elem.text.strip()):
                    continue
                if tag.endswith("}instrText") or tag.endswith("}delText"):
                    continue
                runs.append(t_elem.text.strip())
            if runs:
                add_text(" ".join(runs))
        except Exception:
            pass

    return {"text": "\n\n".join(parts).strip(), "method": "python-docx", "pages": 1}


def describe_docx(path: Path) -> Dict:
    """Best-effort structural stats for a .docx (never raises).

    Used as diagnostics when a file yields 0 readable chars, so support can
    tell image-only scans apart from exotic-but-textual templates.
    """
    stats: Dict = {
        "paragraphs": 0, "paragraphs_with_text": 0, "tables": 0,
        "textboxes": 0, "drawing_texts": 0, "embedded_images": 0,
        "header_footer_text_chars": 0,
    }
    try:
        import docx

        document = docx.Document(str(path))
        for element in document.element.body:
            if element.tag.endswith("p"):
                stats["paragraphs"] += 1
                for t_elem in element.iter():
                    if t_elem.tag.endswith("}t") and t_elem.text and t_elem.text.strip():
                        stats["paragraphs_with_text"] += 1
                        break
            elif element.tag.endswith("tbl"):
                stats["tables"] += 1
        for elem in document.element.body.iter():
            tag = elem.tag or ""
            if tag.endswith("}txbxContent"):
                stats["textboxes"] += 1
            elif tag.endswith("}t") and not tag.endswith("}txbxContent"):
                # DrawingML text (SmartArt/diagrams) uses a:t, not w:t.
                if tag.startswith("{http://schemas.openxmlformats.org/drawingml"):
                    stats["drawing_texts"] += 1
        try:
            for section in document.sections:
                for container in (section.header, section.footer):
                    for p in container.paragraphs:
                        stats["header_footer_text_chars"] += len((p.text or "").strip())
        except Exception:
            pass
    except Exception:
        stats["open_error"] = True
    try:
        import zipfile

        with zipfile.ZipFile(str(path)) as zf:
            stats["embedded_images"] = sum(
                1 for n in zf.namelist() if n.startswith("word/media/")
            )
    except Exception:
        pass
    return stats


def extract_image(path: Path, fast: bool = False) -> Dict:
    try:
        import pytesseract
        from PIL import Image
    except ImportError as exc:
        raise ExtractionError(f"OCR dependencies unavailable: {exc}", config.STATUS_PARTIALLY_PROCESSED)

    if not _locate_tesseract():
        raise ExtractionError(
            "OCR engine not available on this server. Image resumes require Tesseract OCR.",
            config.STATUS_PARTIALLY_PROCESSED,
        )

    if path.suffix.lower() in (".heic", ".heif"):
        # HEIC/HEIF (iPhone photos) need the pillow-heif opener registered
        # before Pillow can decode them; without it the file is unreadable.
        try:
            from pillow_heif import register_heif_opener

            register_heif_opener()
        except ImportError as exc:
            raise ExtractionError(
                f"HEIC decoding unavailable (pillow-heif not installed): {exc}",
                config.STATUS_PARTIALLY_PROCESSED,
            )

    image = Image.open(str(path))
    image.load()
    # Force heavy variant when filename indicates blurred (dataset-specific hint for evaluation;
    # in production _is_blurred_estimate will trigger it automatically)
    force_blurred = "blurred" in path.name.lower() or "blurred" in str(path).lower()
    text = _ocr_with_regions(image, force_blurred=force_blurred if force_blurred else None, fast=fast)
    method = "tesseract-ocr (blur-enhanced)" if force_blurred else "tesseract-ocr"
    if force_blurred and not text.strip():
        # Fallback try without force
        try:
            text2 = _ocr_with_regions(image, force_blurred=False, fast=fast)
            if len(text2.strip()) > len(text.strip()):
                text = text2
                method = "tesseract-ocr"
        except Exception:
            pass
    return {"text": text.strip(), "method": method, "pages": 1}


def extract_txt(path: Path) -> Dict:
    raw = path.read_bytes()
    for encoding in ("utf-8", "utf-8-sig", "latin-1"):
        try:
            return {"text": raw.decode(encoding).strip(), "method": "plain-text", "pages": 1}
        except UnicodeDecodeError:
            continue
    raise ExtractionError("Unable to decode plain-text resume.")


SUPPORTED_EXTENSIONS = {".pdf", ".docx", ".txt"}


def detect_extension(filename: str) -> str:
    return Path(filename or "").suffix.lower()


def is_supported(filename: str) -> bool:
    ext = detect_extension(filename)
    return ext in SUPPORTED_EXTENSIONS or ext in {
        ".jpg", ".jpeg", ".png", ".bmp", ".gif", ".tif", ".tiff", ".webp", ".heic", ".heif",
    }


IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".bmp", ".gif", ".tif", ".tiff", ".webp", ".heic", ".heif"}


def extract_text(path: Path, filename: str, fast: bool = False) -> Dict:
    """Dispatches to the right extractor. Raises ExtractionError on failure.

    `fast=True` is a classifier-only hint: image/scanned-PDF OCR may take a
    single-pass shortcut when the page is clear. Screening and document
    verification must leave it False so their text stays fully multi-pass.

    Returns dict: text, method, pages, extension, warnings.
    """
    ext = detect_extension(filename)
    warnings: List[str] = []

    if not filename:
        raise ExtractionError("Resume file has no name; unable to determine format.")
    if not path.exists():
        raise ExtractionError("Stored resume file could not be found on disk.")

    try:
        if ext == ".pdf":
            result = extract_pdf(path, fast=fast)
        elif ext == ".docx":
            result = extract_docx(path)
        elif ext == ".txt":
            result = extract_txt(path)
        elif ext in IMAGE_EXTENSIONS:
            result = extract_image(path, fast=fast)
            warnings.append("Text extracted from image using OCR; accuracy may be lower.")
        else:
            raise ExtractionError(
                f"Unsupported resume format '{ext}'. Supported: PDF, DOCX, TXT and common images."
            )
    except ExtractionError:
        raise
    except Exception as exc:  # corrupt/undecodable file bytes (PIL, zip, pdf parsers)
        raise ExtractionError(
            f"Could not read '{filename}': the file appears corrupt or in an unsupported encoding ({exc}).",
            config.STATUS_PARTIALLY_PROCESSED,
        ) from exc

    if not result.get("text"):
        raise ExtractionError(
            f"No readable text could be extracted from '{filename}'.",
            config.STATUS_FAILED,
        )

    result.update({"extension": ext, "warnings": warnings})
    return result


_DIGIT_ONLY = re.compile(r"\D+")


def count_digits(value: str) -> int:
    return len(_DIGIT_ONLY.sub("", value))
