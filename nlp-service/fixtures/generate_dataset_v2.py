"""Generate dataset_v2: labeled resume + supporting-document samples.

Outputs (nlp-service/data/dataset_v2/):
  - resume/supporting files in PDF, DOCX, PNG, JPG (incl. scanned-image PDF
    with no text layer, and a blurred JPG) to stress OCR + extraction paths
  - one ``<stem>.gt.txt`` per file with the exact source text (token-recall GT)
  - ``manifest.jsonl``: file, kind, doc_type, expected entities, intended job

Regenerate:  python fixtures/generate_dataset_v2.py
Evaluate:    python fixtures/evaluate_dataset_v2.py
All persons/companies below are synthetic.
"""
import json
import textwrap
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "data" / "dataset_v2"

ANA = """ANA LUCIA REYES
Front Desk Receptionist
Email: ana.reyes@example.com | Phone: +63 917 555 0142
Makati City, Metro Manila

PROFESSIONAL SUMMARY
Front desk receptionist with 3 years of hotel experience in Makati.
Trained in Opera PMS check-in, guest billing, and concierge requests.

WORK EXPERIENCE
Front Desk Receptionist - Oxford Suites Makati | Jan 2022 - Present
Handled walk-in and reserved guests, Opera PMS check-in and check-out,
processed billing disputes, and coordinated housekeeping requests.

WORK EXPERIENCE
Guest Service Associate - Bayview Hotel Pasay | Jun 2021 - Dec 2021
Answered phones, managed reservations, and issued key cards.

SKILLS
Opera PMS, Guest Billing, Reservations, Concierge Service, Cash Handling,
Microsoft Excel, Communication, Cashiering

EDUCATION
BS Hospitality Management, De La Salle University - Dasmarinas, 2021

CERTIFICATIONS
TESDA Front Office Services NC II, 2021
"""

JASON = """JASON MIGUEL TORRES
Cook | Hot Kitchen
Email: jason.torres@example.com | Phone: +63 928 555 0198
Quezon City, Metro Manila

PROFESSIONAL SUMMARY
Hot kitchen cook with 4 years of experience in hotel banquet and
all-day dining operations. Specializes in Filipino and continental dishes.

WORK EXPERIENCE
Cook - Manila Peninsula Hotel | Feb 2020 - Present
Prepared banquet covers for up to 300 guests, managed pantry station,
and followed HACCP sanitation procedures daily.

SKILLS
Cooking, HACCP, Food Sanitation, Banquet Preparation, Knife Skills,
Recipe Costing, Kitchen Hygiene

EDUCATION
Vocational Certificate in Cookery, TESDA, 2019

CERTIFICATIONS
TESDA Cookery NC II, 2019
Food Safety Certificate, 2022
"""

MARIA = """MARIA CLARA DOMINGO
Housekeeping Attendant
Email: maria.domingo@example.com | Phone: +63 945 555 0117
Pasig City, Metro Manila

PROFESSIONAL SUMMARY
Housekeeping attendant with 2 years of condo-hotel experience.
Reliable in guestroom turnover, lost-and-found handling, and linen care.

WORK EXPERIENCE
Housekeeping Attendant - Somerset Alabang | Aug 2022 - Present
Cleaned and inspected 25 rooms daily, replaced linens and amenities,
and reported maintenance issues through the housekeeping dashboard.

SKILLS
Guestroom Cleaning, Linen Handling, Chemical Safety, Inspection,
Lost and Found, Time Management

EDUCATION
High School Diploma, Pasig City Science High School, 2021

CERTIFICATIONS
Housekeeping NC II Training, 2022
"""

RICARDO = """RICARDO SANTOS
Bellman / Concierge Assistant
Email: ricardo.santos@example.com | Phone: +63 906 555 0163
Manila, Metro Manila

PROFESSIONAL SUMMARY
Bellman with 1 year of experience assisting guests with luggage and
directions around the Ermita tourist district.

WORK EXPERIENCE
Bellman - Hotel Escolta Manila | Mar 2023 - Present
Escorted guests to rooms, handled luggage carts, and gave directions
to nearby restaurants and transport terminals.

SKILLS
Luggage Handling, Guest Assistance, Driving, Directions, Communication

EDUCATION
High School Diploma, Manila High School, 2022

CERTIFICATIONS
Basic First Aid Training, 2023
"""

JOY = """JOY BERNARDO
Front Desk Receptionist
Email: joy.bernardo@example.com | Phone: +63 955 555 0129
Mandaluyong City, Metro Manila

PROFESSIONAL SUMMARY
Fresh graduate in BS Tourism with OJT front office experience at a
boutique hotel in Ortigas. Eager to start a career in guest services.

WORK EXPERIENCE
OJT Front Office Trainee - Ace Suites Ortigas | Jan 2024 - Apr 2024
Assisted with check-in encoding, answered guest inquiries, and
shadowed night audit procedures.

SKILLS
Microsoft Office, Guest Relations, Telephone Etiquette, Encoding,
Basic Opera PMS, English Communication

EDUCATION
BS Tourism Management, University of Makati, 2024

CERTIFICATIONS
TESDA Front Office Services NC II, 2024
"""

MARK = """MARK ANGELO CRUZ
Food and Beverage Supervisor
Email: mark.cruz@example.com | Phone: +63 977 555 0184
Taguig City, Metro Manila

PROFESSIONAL SUMMARY
F&B supervisor with 6 years of restaurant and bar operations experience.
Leads a team of 12 servers and manages daily revenue targets.

WORK EXPERIENCE
F&B Supervisor - Global City Bistro BGC | May 2019 - Present
Supervised dining and bar service, trained new servers, handled POS
closing reports, and resolved guest complaints on the floor.

SKILLS
Team Leadership, POS Systems, Wine Service, Bartending, Guest Recovery,
Inventory Control, Cash Handling

EDUCATION
BS Hotel and Restaurant Management, Lyceum Philippines, 2018

CERTIFICATIONS
TESDA Food and Beverage Services NC IV, 2020
"""

COE_ANA = """CERTIFICATE OF EMPLOYMENT

This certifies that ANA LUCIA REYES was employed at Oxford Suites Makati
as a Front Desk Receptionist from January 2022 to Present.

During her employment she was assigned to the Front Office Department
and performed her duties diligently and professionally.

Issued this 15th day of May 2026 at Makati City.
Human Resources Department, Oxford Suites Makati
"""

CERT_JASON = """CERTIFICATE OF COMPLETION

This certificate is awarded to JASON MIGUEL TORRES for completing the
TESDA Cookery NC II program at Quezon City Skills Training Center.

Course: Cookery NC II
Date of Completion: November 2019
Trainer: Chef R. Villanueva
Registry No: QCSTC-2019-4417
"""

DIPLOMA_MARIA = """DIPLOMA

This diploma is awarded to MARIA CLARA DOMINGO
for completing the Junior High School program at
Pasig City Science High School, Class of 2021.

Given this 10th day of April 2021 at Pasig City.
School Principal
"""

COE_RICARDO = """CERTIFICATE OF EMPLOYMENT

This certifies that RICARDO SANTOS was employed at Hotel Escolta Manila
as a Bell Captain from January 2018 to June 2019.

He was assigned to the Concierge Department during this period.

Issued this 3rd day of February 2020 at Manila.
Human Resources Department, Hotel Escolta Manila
"""

RESUMES = [
    dict(file="resume_pdf_digital_ana_reyes_frontdesk.pdf", kind="resume", doc_type="Resume",
         text=ANA, name="Ana Lucia Reyes", email="ana.reyes@example.com", phone="+63 917 555 0142",
         skills=["Opera PMS", "Guest Billing", "Reservations", "Concierge Service"],
         employer="Oxford Suites Makati", job_title="Front Desk Receptionist",
         education="BS Hospitality Management", intended_job="Front Desk Receptionist",
         expected_match="strong", render="pdf"),
    dict(file="resume_pdf_scanned_jason_torres_cook.pdf", kind="resume", doc_type="Resume",
         text=JASON, name="Jason Miguel Torres", email="jason.torres@example.com", phone="+63 928 555 0198",
         skills=["Cooking", "HACCP", "Food Sanitation", "Banquet Preparation"],
         employer="Manila Peninsula Hotel", job_title="Cook",
         education="Vocational Certificate in Cookery", intended_job="Cook",
         expected_match="strong", render="pdf_scanned"),
    dict(file="resume_docx_maria_clara_housekeeping.docx", kind="resume", doc_type="Resume",
         text=MARIA, name="Maria Clara Domingo", email="maria.domingo@example.com", phone="+63 945 555 0117",
         skills=["Guestroom Cleaning", "Linen Handling", "Chemical Safety", "Inspection"],
         employer="Somerset Alabang", job_title="Housekeeping Attendant",
         education="Junior High School Diploma", intended_job="Housekeeping Attendant",
         expected_match="strong", render="docx"),
    dict(file="resume_docx_two_column_ricardo_santos_bellman.docx", kind="resume", doc_type="Resume",
         text=RICARDO, name="Ricardo Santos", email="ricardo.santos@example.com", phone="+63 906 555 0163",
         skills=["Luggage Handling", "Guest Assistance", "Driving"],
         employer="Hotel Escolta Manila", job_title="Bellman",
         education="High School Diploma", intended_job="Bellman",
         # Mar 2023-present is ~3y by 2026: fully meets Bellman requirements.
         expected_match="strong", render="docx_table"),
    dict(file="resume_png_joy_bernardo_frontdesk.png", kind="resume", doc_type="Resume",
         text=JOY, name="Joy Bernardo", email="joy.bernardo@example.com", phone="+63 955 555 0129",
         skills=["Guest Relations", "Encoding", "Microsoft Office"],
         employer="Ace Suites Ortigas", job_title="OJT Front Office Trainee",
         education="BS Tourism Management", intended_job="Front Desk Receptionist",
         expected_match="weak", render="png"),
    dict(file="resume_jpg_blurred_mark_cruz_fnb_supervisor.jpg", kind="resume", doc_type="Resume",
         text=MARK, name="Mark Angelo Cruz", email="mark.cruz@example.com", phone="+63 977 555 0184",
         skills=["Team Leadership", "POS Systems", "Wine Service", "Bartending"],
         employer="Global City Bistro BGC", job_title="Food and Beverage Supervisor",
         education="BS Hotel and Restaurant Management", intended_job="Food and Beverage Supervisor",
         expected_match="strong", render="jpg_blurred"),
]

SUPPORTING = [
    dict(file="supporting_coe_pdf_ana_reyes.pdf", kind="supporting_document", doc_type="COE",
         text=COE_ANA, name="Ana Lucia Reyes", email=None, phone=None,
         employer="Oxford Suites Makati", job_title="Front Desk Receptionist",
         matches_resume="resume_pdf_digital_ana_reyes_frontdesk.pdf", expected_verdict="match",
         render="pdf"),
    dict(file="supporting_certificate_docx_jason_torres.docx", kind="supporting_document", doc_type="Certificate",
         text=CERT_JASON, name="Jason Miguel Torres", email=None, phone=None,
         employer="Quezon City Skills Training Center", job_title="Cookery NC II",
         matches_resume="resume_pdf_scanned_jason_torres_cook.pdf", expected_verdict="match",
         render="docx"),
    dict(file="supporting_credential_png_maria_clara_diploma.png", kind="supporting_document", doc_type="Credential",
         text=DIPLOMA_MARIA, name="Maria Clara Domingo", email=None, phone=None,
         employer="Pasig City Science High School", job_title=None,
         matches_resume="resume_docx_maria_clara_housekeeping.docx", expected_verdict="match",
         render="png"),
    dict(file="supporting_coe_jpg_ricardo_santos_mismatch.jpg", kind="supporting_document", doc_type="COE",
         text=COE_RICARDO, name="Ricardo Santos", email=None, phone=None,
         employer="Hotel Escolta Manila", job_title="Bell Captain",
         matches_resume="resume_docx_two_column_ricardo_santos_bellman.docx",
         expected_verdict="mismatch", render="jpg"),
]

HDR_FONT = (28, True)
BODY_FONT = (19, False)


def font(size, bold):
    from PIL import ImageFont
    candidates = (
        [r"C:\Windows\Fonts\arialbd.ttf", r"C:\Windows\Fonts\segoeuib.ttf"] if bold
        else [r"C:\Windows\Fonts\arial.ttf", r"C:\Windows\Fonts\segoeui.ttf"]
    )
    for path in candidates:
        try:
            return ImageFont.truetype(path, size)
        except Exception:
            continue
    return ImageFont.load_default()


def render_image(text, jpg=False, blur=False, width=1240, height=None, margin=60, line_h=30, hdr=28, body=19, wrap=78):
    from PIL import Image, ImageDraw, ImageFilter
    lines = []
    for raw in text.splitlines():
        if len(raw) > wrap:
            lines.extend(textwrap.wrap(raw, wrap))
        else:
            lines.append(raw)
    if height is None:
        height = margin * 2 + line_h * len(lines) + 20
    img = Image.new("RGB", (width, height), "white")
    draw = ImageDraw.Draw(img)
    y = margin
    for line in lines:
        bold = line.isupper() and len(line.strip()) > 3 or line.strip().endswith(":") and line.strip().isupper()
        draw.text((margin, y), line, fill="black", font=font(hdr if bold else body, True) if bold else font(body, False))
        y += line_h
    if blur:
        img = img.filter(ImageFilter.GaussianBlur(radius=1.1)).rotate(0.6, expand=True, fillcolor="white")
    return img


def render_pdf(path, text):
    from reportlab.lib.pagesizes import letter
    from reportlab.pdfgen import canvas
    c = canvas.Canvas(str(path), pagesize=letter)
    _, height = letter
    y = height - 50
    for line in text.splitlines():
        c.setFont("Helvetica-Bold" if line.isupper() and line.strip() else "Helvetica", 11)
        c.drawString(50, y, line)
        y -= 16
        if y < 50:
            c.showPage(); y = height - 50
    c.save()


def render_pdf_scanned(path, text):
    """Text flattened into page images: PDF has NO text layer, OCR must read it."""
    import tempfile
    from reportlab.lib.pagesizes import letter
    from reportlab.pdfgen import canvas
    # Aspect-preserved 200dpi-equivalent page image (1700x2200 on letter):
    # a real scanner page, not a stretched thumbnail. Fonts scale with width.
    img = render_image(text, width=1700, height=2200, margin=80, line_h=42, hdr=38, body=26, wrap=96)
    tmp = tempfile.NamedTemporaryFile(suffix=".jpg", delete=False)
    tmp.close()
    try:
        img.save(tmp.name, format="JPEG", quality=90)
        c = canvas.Canvas(str(path), pagesize=letter)
        width, height = letter
        c.drawImage(tmp.name, 0, 0, width=width, height=height)
        c.save()
    finally:
        Path(tmp.name).unlink(missing_ok=True)


def render_docx(path, text, table=False):
    import docx
    doc = docx.Document()
    if table:
        # Two-column layout stress case: skills/contact left, experience right.
        left, right = [], []
        section = "left"
        for line in text.splitlines():
            if line.strip() == "WORK EXPERIENCE":
                section = "right"
            (left if section == "left" else right).append(line)
        tbl = doc.add_table(rows=1, cols=2)
        tbl.style = "Table Grid"
        cells = tbl.rows[0].cells
        for cell, lines in zip(cells, (left, right)):
            for i, line in enumerate(lines):
                p = cell.paragraphs[0] if i == 0 else cell.add_paragraph()
                p.add_run(line)
    else:
        for line in text.splitlines():
            p = doc.add_paragraph()
            run = p.add_run(line)
            run.bold = bool(line.isupper() and line.strip())
    doc.save(str(path))


def render_file(path, text, fmt):
    if fmt == "pdf":
        render_pdf(path, text)
    elif fmt == "pdf_scanned":
        render_pdf_scanned(path, text)
    elif fmt == "docx":
        render_docx(path, text)
    elif fmt == "docx_table":
        render_docx(path, text, table=True)
    elif fmt == "png":
        render_image(text).save(path, format="PNG")
    elif fmt == "jpg":
        render_image(text).save(path, format="JPEG", quality=88)
    elif fmt == "jpg_blurred":
        render_image(text, jpg=True, blur=True).save(path, format="JPEG", quality=80)
    elif fmt == "heic":
        try:
            from pillow_heif import register_heif_opener
        except ImportError as exc:
            raise RuntimeError("HEIC generation needs: pip install pillow-heif") from exc
        register_heif_opener()
        render_image(text).save(path, format="HEIF", quality=88)
    else:
        raise ValueError(fmt)


FORMATS = {"pdf": "pdf", "docx": "docx", "png": "png", "jpg": "jpg", "heic": "heic"}


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "variants").mkdir(exist_ok=True)
    manifest = []

    def emit(item, rel_file, fmt, variant_of=None):
        path = OUT / rel_file
        render_file(path, item["text"], fmt)
        gt_rel = str(Path(rel_file).with_suffix("").with_suffix(".gt.txt")).replace("\\", "/")
        (OUT / gt_rel).write_text(item["text"], encoding="utf-8")
        row = {k: v for k, v in item.items() if k not in ("text", "render")}
        row["file"] = rel_file
        row["gt_file"] = gt_rel
        row["format"] = fmt
        if variant_of:
            row["variant_of"] = variant_of
        manifest.append(row)
        print(f"wrote {rel_file} ({path.stat().st_size} bytes, render={fmt})")

    # Primary hand-picked renderings (scanned PDF, two-column DOCX, blurred JPG...).
    for item in RESUMES + SUPPORTING:
        emit(item, item["file"], item["render"])

    # Format-variant matrix: every resume/supporting text reused across
    # pdf/docx/png/jpg/heic (+ scanned-pdf and blurred-jpg for resumes),
    # so per-format extraction accuracy can be compared on identical content.
    for item in RESUMES + SUPPORTING:
        stem = Path(item["file"]).stem
        for fmt, ext in FORMATS.items():
            emit(item, f"variants/{stem}__{fmt}.{ext}", fmt, variant_of=item["file"])
        if item["kind"] == "resume":
            emit(item, f"variants/{stem}__pdf_scanned.pdf", "pdf_scanned", variant_of=item["file"])
            emit(item, f"variants/{stem}__jpg_blurred.jpg", "jpg_blurred", variant_of=item["file"])

    with open(OUT / "manifest.jsonl", "w", encoding="utf-8") as f:
        for row in manifest:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")
    print(f"manifest: {len(manifest)} entries -> {OUT / 'manifest.jsonl'}")


if __name__ == "__main__":
    main()
