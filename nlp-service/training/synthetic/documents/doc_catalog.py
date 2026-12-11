"""Pools, presets, and fictional names for supporting documents."""
from __future__ import annotations

from dataclasses import dataclass

DOC_KINDS: tuple[str, ...] = ("diploma", "tor", "credential", "coe")

SCORER_TYPE: dict[str, str] = {
    "diploma": "Certificate",
    "tor": "Certificate",
    "credential": "Credential",
    "coe": "COE",
}

TONES: tuple[str, ...] = ("formal", "warm", "terse")
LANGUAGE_MIXES: tuple[str, ...] = ("english", "filipino_english")

DOC_LAYOUT_POOLS: dict[str, dict[str, tuple[str, ...]]] = {
    "diploma": {
        "train": ("diploma_classic", "diploma_left_band"),
        "dev": ("diploma_minimal",),
        "test": ("diploma_ornate",),
    },
    "tor": {
        "train": ("tor_standard",),
        "dev": ("tor_compact",),
        "test": ("tor_banded",),
    },
    "credential": {
        "train": ("cred_banner", "cred_plain"),
        "dev": ("cred_card",),
        "test": ("cred_wide",),
    },
    "coe": {
        "train": ("coe_letterhead", "coe_plain"),
        "dev": ("coe_compact",),
        "test": ("coe_bordered",),
    },
}

DOC_FORMAT_WEIGHTS: dict[str, float] = {
    "native_pdf": 0.35,
    "scanned_pdf": 0.35,
    "phone_photo": 0.30,
}

DOC_QUALITY_WEIGHTS: dict[str, float] = {
    "clean": 0.40,
    "mild": 0.25,
    "medium": 0.20,
    "heavy": 0.15,
}

PHOTO_EXTENSION_WEIGHTS: dict[str, float] = {
    "jpg": 0.80,
    "png": 0.15,
    "heic": 0.05,
}


@dataclass(frozen=True)
class Signatory:
    """Fictional person who signs one document kind."""

    name: str
    title_by_kind: dict[str, str]


SIGNATORIES: dict[str, tuple[Signatory, ...]] = {
    "train": (
        Signatory(
            "Aurelio Manansala",
            {
                "diploma": "Registrar",
                "tor": "Registrar",
                "credential": "Training Director",
                "coe": "Human Resources Manager",
            },
        ),
        Signatory(
            "Beatrix Villamor",
            {
                "diploma": "Registrar",
                "tor": "Registrar",
                "credential": "Training Director",
                "coe": "Human Resources Manager",
            },
        ),
        Signatory(
            "Crisanto Lubiano",
            {
                "diploma": "Registrar",
                "tor": "Registrar",
                "credential": "Training Director",
                "coe": "Human Resources Manager",
            },
        ),
        Signatory(
            "Dahlia Escaño",
            {
                "diploma": "Registrar",
                "tor": "Registrar",
                "credential": "Training Director",
                "coe": "Human Resources Manager",
            },
        ),
    ),
    "dev": (
        Signatory(
            "Emiliano Tordesillas",
            {
                "diploma": "Registrar",
                "tor": "Registrar",
                "credential": "Training Director",
                "coe": "Human Resources Manager",
            },
        ),
        Signatory(
            "Faraona Magsaysay",
            {
                "diploma": "Registrar",
                "tor": "Registrar",
                "credential": "Training Director",
                "coe": "Human Resources Manager",
            },
        ),
        Signatory(
            "Gervasio Alcantara",
            {
                "diploma": "Registrar",
                "tor": "Registrar",
                "credential": "Training Director",
                "coe": "Human Resources Manager",
            },
        ),
        Signatory(
            "Henrietta Balagtas",
            {
                "diploma": "Registrar",
                "tor": "Registrar",
                "credential": "Training Director",
                "coe": "Human Resources Manager",
            },
        ),
    ),
    "test": (
        Signatory(
            "Isidro Kalaw",
            {
                "diploma": "Registrar",
                "tor": "Registrar",
                "credential": "Training Director",
                "coe": "Human Resources Manager",
            },
        ),
        Signatory(
            "Jacinta Montemayor",
            {
                "diploma": "Registrar",
                "tor": "Registrar",
                "credential": "Training Director",
                "coe": "Human Resources Manager",
            },
        ),
        Signatory(
            "Kaarlo Buenafe",
            {
                "diploma": "Registrar",
                "tor": "Registrar",
                "credential": "Training Director",
                "coe": "Human Resources Manager",
            },
        ),
        Signatory(
            "Leonila Pinatubo",
            {
                "diploma": "Registrar",
                "tor": "Registrar",
                "credential": "Training Director",
                "coe": "Human Resources Manager",
            },
        ),
    ),
}

FICTIONAL_ISSUERS: tuple[str, ...] = (
    "Banaue Skills Advancement Center",
    "Cebu Hospitality Craft School",
    "Davao Service Excellence Institute",
    "Ilocos Culinary Training House",
    "Laguna Facilities Skills Center",
    "Mindanao Guest Care Academy",
)

# Training certificates that no generated resume claims, for `unclaimed_extra`.
UNRELATED_CERTIFICATIONS: tuple[str, ...] = (
    "Guest Service Excellence Training",
    "Food Safety and Hygiene Training",
    "Basic Life Support Training",
    "Workplace Communication Workshop",
)

DEGREE_ABBREVIATIONS: dict[str, str] = {
    "Senior High School Diploma (TVL - Home Economics)": "SHS TVL-HE",
    "Senior High School Diploma (ABM Strand)": "SHS ABM",
    "Senior High School Diploma (GAS Strand)": "SHS GAS",
    "BS in Hospitality Management": "BSHM",
    "BS in Tourism Management": "BSTM",
    "BS in Hotel and Restaurant Administration": "BSHRA",
    "BS in Business Administration": "BSBA",
    "BS in Accountancy": "BSA",
    "BS in Psychology": "BS Psych",
    "BA in Communication Arts": "BA Comm",
    "BS in Information Technology": "BSIT",
    "BS in Elementary Education": "BSEEd",
}

TOR_SUBJECTS: tuple[tuple[str, str, int], ...] = (
    ("HOSP 101", "Foundations of Guest Service", 3),
    ("HOSP 102", "Front Office Procedures", 3),
    ("HOSP 201", "Housekeeping Operations", 3),
    ("HOSP 202", "Food and Beverage Service", 4),
    ("HOSP 203", "Kitchen Sanitation and Safety", 3),
    ("TOUR 101", "Philippine Tourism Geography", 3),
    ("TOUR 201", "Travel Desk Coordination", 3),
    ("BUS 101", "Workplace Communication", 3),
    ("BUS 102", "Basic Accounting for Service Firms", 3),
    ("FAC 201", "Building Fixture Maintenance", 4),
)

DOC_TITLES: dict[str, tuple[str, ...]] = {
    "diploma": ("Diploma", "Certificate of Graduation", "Academic Diploma"),
    "tor": ("Transcript of Records", "Academic Transcript", "Student Transcript"),
    "credential": (
        "Certificate of Completion",
        "Training Certificate",
        "Certificate of Training",
    ),
    "coe": (
        "Certificate of Employment",
        "Employment Certificate",
        "Certificate of Service",
    ),
}

LETTERHEAD_STREETS: tuple[str, ...] = (
    "7 Sampaguita Lane",
    "14 Kalachuchi Street",
    "23 Ilang-Ilang Avenue",
    "5 Dalisay Court",
    "31 Mabini Circle",
    "9 Amihan Drive",
    "18 Bagwis Street",
    "2 Ligaya Lane",
)

# Shared by the wording validator (Task 5). Kept here so catalog text can be
# checked before the wording module exists.
FORBIDDEN_PHRASES: tuple[str, ...] = (
    "republic of the philippines",
    "technical education and skills development",
    "commission on higher education",
    "department of education",
    "department of labor",
    "tesda",
    "ched",
    "deped",
    "dole",
    "notary",
    "notarized",
    "seal",
    "registrar general",
    "official",
    "authentic",
    "genuine",
    "certified true copy",
)
