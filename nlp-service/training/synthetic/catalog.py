"""Catalog of hospitality jobs, backgrounds, skills, and fictional data pools."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date

from training.synthetic.models import Job, Outcome

REFERENCE_DATE = date(2026, 12, 1)

OUTCOMES: tuple[Outcome, ...] = (
    "PERFECT_FOR_THE_JOB",
    "FIT_FOR_OTHER_JOB",
    "NOT_FITTED_TO_JOB",
    "INVALID_CREDENTIAL",
)

EDU_RANK: dict[str, int] = {
    "none": 0,
    "senior_high_school": 1,
    "vocational": 2,
    "associate": 3,
    "bachelors": 4,
}

ROLE_FAMILIES: tuple[str, ...] = (
    "front_office",
    "fb_service",
    "kitchen",
    "housekeeping",
    "admin_hr",
    "engineering",
    "security",
)


@dataclass(frozen=True)
class BackgroundSpec:
    """Applicant career/education archetype constraints."""

    education_level: str
    years_min: float
    years_max: float
    related_experience: bool


BACKGROUNDS: dict[str, BackgroundSpec] = {
    "senior_high_school_grad": BackgroundSpec("senior_high_school", 0, 3, True),
    "tesda_only": BackgroundSpec("vocational", 0, 4, True),
    "hrm_or_tourism_degree": BackgroundSpec("bachelors", 0, 6, True),
    "unrelated_degree": BackgroundSpec("bachelors", 0, 5, False),
    "undergraduate": BackgroundSpec("bachelors", 0, 3, True),
    "fresh_grad": BackgroundSpec("bachelors", 0, 0, True),
    "supervisor": BackgroundSpec("associate", 4, 10, True),
    "career_shifter": BackgroundSpec("bachelors", 3, 8, False),
}

QUIRKS: tuple[str, ...] = (
    "employment_gap",
    "job_hopping",
    "overseas_experience",
    "unrecognized_skills",
)

DEFECT_KINDS: tuple[str, ...] = (
    "malformed_phone",
    "malformed_email",
    "overlapping_jobs",
    "future_dated_entry",
)

JOBS: tuple[Job, ...] = (
    Job(
        job_id="FO-JR",
        title="Front Desk Receptionist",
        role_family="front_office",
        required_skills=(
            "Front Office Operations",
            "Check-in / Check-out",
            "Guest Relations",
            "Property Management Systems",
        ),
        min_education="senior_high_school",
        min_experience_years=0.0,
        required_certifications=("TESDA Front Office NC II",),
    ),
    Job(
        job_id="FO-SR",
        title="Front Office Supervisor",
        role_family="front_office",
        required_skills=(
            "Front Office Operations",
            "Reservations",
            "Night Audit Procedures",
            "Revenue Management Support",
            "Team Leadership",
        ),
        min_education="associate",
        min_experience_years=3.0,
        required_certifications=("TESDA Front Office NC II",),
    ),
    Job(
        job_id="FB-JR",
        title="Restaurant Server",
        role_family="fb_service",
        required_skills=(
            "Table Service",
            "Order Taking",
            "POS Systems",
            "Customer Service",
        ),
        min_education="senior_high_school",
        min_experience_years=0.0,
        required_certifications=("TESDA Food and Beverage Services NC II",),
    ),
    Job(
        job_id="FB-SR",
        title="Banquet Operations Supervisor",
        role_family="fb_service",
        required_skills=(
            "Banquet Service",
            "Fine Dining Service",
            "Restaurant Operations Management",
            "Cost Reporting",
            "Team Leadership",
        ),
        min_education="associate",
        min_experience_years=3.0,
        required_certifications=("TESDA Food and Beverage Services NC II",),
    ),
    Job(
        job_id="KC-JR",
        title="Line Cook",
        role_family="kitchen",
        required_skills=(
            "Hot Kitchen",
            "Knife Skills",
            "Mise en Place",
            "Food Safety",
        ),
        min_education="vocational",
        min_experience_years=0.0,
        required_certifications=("TESDA Cookery NC II",),
    ),
    Job(
        job_id="KC-SR",
        title="Sous Chef",
        role_family="kitchen",
        required_skills=(
            "Culinary Operations",
            "HACCP",
            "Plating",
            "Inventory Control",
            "Scheduling",
        ),
        min_education="associate",
        min_experience_years=4.0,
        required_certifications=("TESDA Cookery NC II",),
    ),
    Job(
        job_id="HK-JR",
        title="Housekeeping Attendant",
        role_family="housekeeping",
        required_skills=(
            "Room Turnover",
            "Linen Handling",
            "Public Area Cleaning",
            "Chemical Safety",
        ),
        min_education="senior_high_school",
        min_experience_years=0.0,
        required_certifications=("TESDA Housekeeping NC II",),
    ),
    Job(
        job_id="HK-SR",
        title="Housekeeping Supervisor",
        role_family="housekeeping",
        required_skills=(
            "Housekeeping Operations",
            "Housekeeping and Room Inspection",
            "Laundry Operations and Quality Control",
            "Room Status Coordination",
        ),
        min_education="vocational",
        min_experience_years=3.0,
        required_certifications=("TESDA Housekeeping NC II",),
    ),
    Job(
        job_id="HR-JR",
        title="HR Assistant",
        role_family="admin_hr",
        required_skills=(
            "Recruitment Support",
            "Records Documentation",
            "Confidentiality",
            "MS Office",
        ),
        min_education="bachelors",
        min_experience_years=0.0,
        required_certifications=("Data Privacy and Information Security Training",),
    ),
    Job(
        job_id="HR-SR",
        title="HR & Payroll Coordinator",
        role_family="admin_hr",
        required_skills=(
            "Payroll Support",
            "Training Program Development",
            "Auditing and Compliance",
            "Operational Planning",
        ),
        min_education="bachelors",
        min_experience_years=3.0,
        required_certifications=("Basic Occupational Safety and Health Training",),
    ),
    Job(
        job_id="EN-JR",
        title="Maintenance Technician",
        role_family="engineering",
        required_skills=(
            "Facility Maintenance",
            "Technical and Plumbing Maintenance",
            "Safety Compliance",
            "Problem Solving",
        ),
        min_education="vocational",
        min_experience_years=1.0,
        required_certifications=("TESDA Electrical Installation and Maintenance NC II",),
    ),
    Job(
        job_id="EN-SR",
        title="Facilities Maintenance Supervisor",
        role_family="engineering",
        required_skills=(
            "Facility Maintenance",
            "Cost Tracking",
            "Procurement Support",
            "Cross-Department Coordination",
            "Team Leadership",
        ),
        min_education="associate",
        min_experience_years=4.0,
        required_certifications=("TESDA Electrical Installation and Maintenance NC II",),
    ),
    Job(
        job_id="SE-JR",
        title="Hotel Security Officer",
        role_family="security",
        required_skills=(
            "Safety Compliance",
            "Communication",
            "Problem Resolution",
            "Records Documentation",
        ),
        min_education="senior_high_school",
        min_experience_years=0.0,
        required_certifications=("Security Services NC II",),
    ),
    Job(
        job_id="SE-SR",
        title="Security Shift Supervisor",
        role_family="security",
        required_skills=(
            "Safety Compliance",
            "Auditing and Compliance",
            "Complaint Handling",
            "Confidentiality",
            "Team Leadership",
        ),
        min_education="associate",
        min_experience_years=4.0,
        required_certifications=("Security Services NC II",),
    ),
)

# Each required skill includes at least one non-dictionary wording plus optional aliases.
SKILL_VARIANTS: dict[str, tuple[str, ...]] = {
    "Front Office Operations": ("front desk operations", "lobby desk counter coverage"),
    "Check-in / Check-out": ("check-in", "guest registration and keycard issuance"),
    "Guest Relations": ("guest engagement", "visitor hospitality rapport"),
    "Property Management Systems": ("opera pms", "hotel folio software tools"),
    "Reservations": ("booking management", "room allotment desk logging"),
    "Night Audit Procedures": ("night audit", "overnight ledger closing"),
    "Revenue Management Support": ("rate parity", "yield tier tracking"),
    "Team Leadership": ("shift supervision", "crew shift guidance"),
    "Table Service": ("dining room service", "plated meal pacing"),
    "Order Taking": ("taking orders", "tableside ticket capture"),
    "POS Systems": ("micros pos", "counter terminal ringing"),
    "Customer Service": ("guest service", "warm hospitality manners"),
    "Banquet Service": ("banquet operations", "ballroom function setup"),
    "Fine Dining Service": ("fine dining", "tasting course etiquette"),
    "Restaurant Operations Management": ("f&b operations", "dining outlet oversight"),
    "Cost Reporting": ("f&b cost control", "outlay margin summaries"),
    "Hot Kitchen": ("line cooking", "wok and range cooking"),
    "Knife Skills": ("knife handling", "butchery and julienne cuts"),
    "Mise en Place": ("station setup", "pre-shift ingredient staging"),
    "Food Safety": ("food hygiene", "chilled storage discipline"),
    "Culinary Operations": ("menu preparation", "back-of-house batch cooking"),
    "HACCP": ("haccp compliance", "critical hazard temperature logs"),
    "Plating": ("food plating", "garnishing and pass inspection"),
    "Inventory Control": ("stock control", "storeroom par monitoring"),
    "Scheduling": ("shift scheduling", "weekly roster drafting"),
    "Room Turnover": ("guestroom cleaning", "bed linen stripping and reset"),
    "Linen Handling": ("linen management", "terry sorting and pressing"),
    "Public Area Cleaning": ("public area maintenance", "hallway and restroom upkeep"),
    "Chemical Safety": ("cleaning chemical handling", "diluent labeling adherence"),
    "Housekeeping Operations": ("housekeeping procedures", "floor attendant routing"),
    "Housekeeping and Room Inspection": ("room inspection", "suite readiness sign-off"),
    "Laundry Operations and Quality Control": ("laundry quality control", "wash cycle garment vetting"),
    "Room Status Coordination": ("vacant dirty status updates", "turnover board tracking"),
    "Recruitment Support": ("sourcing and screening", "applicant interview lining"),
    "Records Documentation": ("201 files", "staff dossier archiving"),
    "Confidentiality": ("data privacy", "sensitive file discretion"),
    "MS Office": ("spreadsheets", "document drafting and workbook sheets"),
    "Payroll Support": ("payroll processing", "biweekly attendance tallying"),
    "Training Program Development": ("new hire workshop outline drafting", "onboarding curriculum design"),
    "Auditing and Compliance": ("internal auditing", "policy checklist verification"),
    "Operational Planning": ("branch workflow mapping", "quarterly staffing forecasts"),
    "Facility Maintenance": ("preventive maintenance", "building fixture upkeep"),
    "Technical and Plumbing Maintenance": ("plumbing repair", "pipework and valve servicing"),
    "Safety Compliance": ("workplace safety", "hazard sign-off adherence"),
    "Problem Solving": ("troubleshooting", "root-cause fault fixing"),
    "Cost Tracking": ("spare-part outlay logging", "repair budget ledgering"),
    "Procurement Support": ("vendor coordination", "hardware supply sourcing"),
    "Cross-Department Coordination": ("inter-unit handoff alignment", "inter-team dispatch"),
    "Communication": ("verbal communication", "clear radio and spoken briefing"),
    "Problem Resolution": ("incident de-escalation", "dispute settlement"),
    "Complaint Handling": ("service recovery", "dissatisfied patron remediation"),
    "Cash Handling": ("cashiering", "till float balancing"),
    "Mixology": ("cocktail preparation", "shaker and pour craft"),
    "Coffee Preparation": ("espresso extraction", "steamed milk pouring"),
    "Upselling": ("suggestive selling", "premium add-on pitching"),
}

UNRECOGNIZED_SKILL_POOL: tuple[str, ...] = (
    "Valet Key Tagging",
    "Pool Deck Towel Tally",
    "Luggage Cart Dispatch",
    "Banquet Chafing Fuel Setup",
    "Keycard Magnetics Reset",
    "Ice Machine Descaling",
    "Lobby Fragrance Diffusion",
    "VIP Fruit Basket Assembly",
    "Turn-Down Mint Placement",
    "Service Elevator Etiquette",
    "Lost and Found Tag Logging",
    "Shuttle Van Manifesting",
    "Coat Check Numbering",
    "Breakfast Buffet Refill Pacing",
)

CERT_LIKE_DUTIES: tuple[str, ...] = (
    "Completed in-house Sanitation Awareness Briefing for kitchen helpers",
    "Attended property Fire Exit Drill and Warden Orientation",
    "Participated in Annual Guest Privacy Refresher Workshop",
    "Trained junior staff on Emergency Medical Kit restocking",
    "Led weekly Food Allergy Handling huddle for banquet stewards",
    "Completed internal Forklift and Pallet Jack Yard Walkthrough",
)

OVERSEAS_EMPLOYERS: tuple[str, ...] = (
    "Coral Crown Cruise Lines",
    "Al Maha Dunes Resort Dubai",
    "Marina Bay Meridian Inn",
    "Aegean Star Passenger Ferry",
    "Doha Pearl Plaza Hotel",
    "Nordic Fjord Voyages",
)

DEGREES: dict[str, tuple[str, ...]] = {
    "senior_high_school": (
        "Senior High School Diploma (TVL - Home Economics)",
        "Senior High School Diploma (ABM Strand)",
        "Senior High School Diploma (GAS Strand)",
    ),
    "vocational": (
        "Certificate in Hospitality Operations",
        "Diploma in Commercial Cookery & Stewarding",
        "Certificate in Building Trades & Maintenance",
    ),
    "associate": (
        "Associate in Hotel and Restaurant Management",
        "Associate in Tourism and Front Office Operations",
        "Associate in Industrial Facility Technology",
    ),
    "bachelors": (
        "BS in Hospitality Management",
        "BS in Tourism Management",
        "BS in Hotel and Restaurant Administration",
        "BS in Business Administration",
    ),
}

UNRELATED_DEGREES: tuple[str, ...] = (
    "BS in Accountancy",
    "BS in Psychology",
    "BA in Communication Arts",
    "BS in Information Technology",
    "BS in Elementary Education",
)

TESDA_CERTIFICATIONS: tuple[str, ...] = (
    "TESDA Front Office NC II",
    "TESDA Food and Beverage Services NC II",
    "TESDA Cookery NC II",
    "TESDA Housekeeping NC II",
    "TESDA Bartending NC II",
    "TESDA Bread and Pastry Production NC II",
    "TESDA Electrical Installation and Maintenance NC II",
    "Security Services NC II",
)

FIRST_NAMES: tuple[str, ...] = (
    "Alonzo", "Bianca", "Camille", "Danilo", "Elena", "Francis", "Giselle", "Hector",
    "Iñigo", "Jasmine", "Kristoffer", "Lourdes", "Marisol", "Niño", "Oliver", "Patricia",
    "Rafael", "Clarissa", "Teodoro", "Valerie", "Wilfredo", "Yolanda", "Zandro", "Arlene",
    "Benedict", "Corazon", "Derrick", "Estela", "Federico", "Glenda", "Hernan", "Imelda",
    "Jericho", "Katrina", "Leandro", "Melinda", "Nestor", "Ophelia", "Percival", "Rosario",
    "Sotero", "Teresita", "Ulysses", "Veronica", "Wenceslao", "Ximena", "Yñigo", "Zenaida",
)

MIDDLE_NAMES: tuple[str, ...] = (
    "Abad", "Bautista", "Castillo", "Dizon", "Evangelista", "Flores", "Garcia", "Hernandez",
    "Ignacio", "Jimenez", "Katigbak", "Lazaro", "Mendoza", "Navarro", "Ocampo", "Pascual",
    "Quizon", "Ramos", "Salazar", "Tolentino", "Urbano", "Valdez", "Zamora", "Pangilinan",
)

LAST_NAMES: tuple[str, ...] = (
    "Acosta", "Buenaventura", "Cabrera", "Delos Reyes", "Enriquez", "Fajardo", "Galang",
    "Hidalgo", "Ilagan", "Jocson", "Lacson", "Magbanua", "Natividad", "Ortega", "Peña",
    "Quiambao", "Rosales", "Sarmiento", "Tiongson", "Umali", "Villanueva", "Yabut",
    "Zobel", "Alcaraz", "Balagtas", "Castañeda", "De Guzman", "Escobar", "Ferrer",
    "Guevara", "Ibañez", "Jaramillo", "Kasilag", "Ledesma", "Macaraeg", "Nuñez",
    "Osorio", "Panganiban", "Quintos", "Regalado", "Soriano", "Tagle", "Uson", "Velasco",
    "Yap", "Zaragosa", "Bañez", "Cariño",
)

CITIES: tuple[str, ...] = (
    "Makati",
    "Taguig",
    "Pasig",
    "Quezon City",
    "Manila",
    "Mandaluyong",
    "Pasay",
    "Parañaque",
    "Muntinlupa",
    "Cebu City",
    "Davao City",
    "Iloilo City",
    "Baguio",
    "Tagaytay",
)

SCHOOLS: tuple[str, ...] = (
    "Bayview Institute of Hospitality",
    "Lakan Culinary & Hotel Academy",
    "Sierra Madre Technical College",
    "Poblacion Polytechnic Institute",
    "San Lorenzo Vocational Center",
    "Luzon Maritime & Tourism College",
    "Cordillera Heritage University",
    "Manila Bay Skills Foundation",
    "Southern Cross Technological School",
    "Katipunan Community College",
    "Sampaguita Valley High School",
    "Maharlika Trade & Service Institute",
)

EMPLOYERS: tuple[str, ...] = (
    "Azure Palm Suites",
    "Solstice Urban Hotel",
    "Harborlight Boutique Inn",
    "Veranda Verde Bistro",
    "Bayanihan Grand Pavilion",
    "Acacia Ridge Resort",
    "Casa Kalayaan Cafe",
    "Tamaraw Plaza Suites",
    "Kalakbay Heritage Inn",
    "Saffron Lantern Dining",
    "Pacific Crest Residences",
    "Banaue Breeze Lodge",
)

UNRELATED_EMPLOYERS: tuple[str, ...] = (
    "Northstar Retail Mart",
    "Agila Parcel Logistics",
    "Metroline BPO Center",
    "SariSari Fresh Distributors",
    "Sunbeam Hardware Depot",
    "Talon Telecom Support",
)

UNRELATED_TITLES: tuple[str, ...] = (
    "Customer Support Representative",
    "Retail Sales Associate",
    "Warehouse Inventory Clerk",
    "Data Entry Specialist",
    "Store Cashier",
    "Office Courier",
)

SECTION_NAME_OPTIONS: dict[str, tuple[str, ...]] = {
    "experience": ("Work Experience", "Employment History", "Professional Experience", "Experience"),
    "education": ("Education", "Educational Background", "Academic History"),
    "skills": ("Skills", "Core Competencies", "Key Skills", "Technical Skills"),
    "certifications": ("Certifications", "Licenses & Certifications", "Trainings & Certificates"),
    "personal_details": ("Personal Information", "Personal Details", "Contact & Personal Info"),
}

HELD_OUT_STYLE: tuple[str, str] = ("padded", "medium")

FORMAT_WEIGHTS: dict[str, float] = {
    "native_pdf": 0.40,
    "docx": 0.25,
    "scanned_pdf": 0.15,
    "phone_photo": 0.20,
}

TRAIN_LAYOUTS: tuple[str, ...] = (
    "single_column",
    "two_column_sidebar",
    "table_experience",
    "dense_compact",
    "docx_textboxes",
)

DEV_LAYOUTS: tuple[str, ...] = ("header_banner",)

TEST_LAYOUTS: tuple[str, ...] = ("timeline", "photo_placeholder")

DOCX_ONLY_LAYOUTS: frozenset[str] = frozenset({"docx_textboxes"})
