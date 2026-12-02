"""Shared synthetic test factories with fully qualified defaults."""
from __future__ import annotations

from datetime import date

from training.synthetic.models import (
    Applicant,
    Certification,
    Education,
    Experience,
    Extra,
    Job,
    SkillItem,
)


def make_profile(**overrides) -> dict:
    """Return an LLM-facing profile dict in the `render_profile` shape."""
    defaults = {
        "id": "app_0001",
        "person": {
            "full_name": "Maria Cristina D. Villanueva",
            "email": "maria.villanueva@example.com",
            "phone": "0917-555-1234",
            "city": "Makati",
            "birthdate": "May 12, 1998",
            "civil_status": "Single",
        },
        "education": [
            {
                "degree": "BS in Hospitality Management",
                "school": "Bayview Institute of Hospitality",
                "level": "bachelors",
                "start_year": 2015,
                "end_year": 2019,
                "status": "graduated",
            }
        ],
        "experience": [
            {
                "title": "Front Desk Associate",
                "employer": "Azure Palm Suites",
                "city": "Makati",
                "role_family": "front_office",
                "start": "January 2022",
                "end": "June 2025",
                "duty_hints": ["Handled guest check-in and check-out"],
            }
        ],
        "skills": [
            {"name": "Front Office Operations", "written_as": "front desk operations"},
            {"name": "Guest Relations", "written_as": "guest engagement"},
            {"name": "Reservations", "written_as": "booking management"},
        ],
        "certifications": [
            {"name": "TESDA Front Office NC II", "issuer": "TESDA", "year": 2020}
        ],
        "extras": [{"kind": "award", "text": "Employee of the Month", "year": 2023}],
        "style": {
            "section_names": {
                "experience": "Work Experience",
                "education": "Education",
                "skills": "Skills",
                "certifications": "Certifications",
                "personal_details": "Personal Information",
            },
            "tone": "formal",
            "length": "medium",
            "language_mix": "english",
            "include_objective": True,
            "include_personal_details": True,
            "typo_level": "none",
            "date_format": "month_year",
            "name_format": "full",
        },
    }
    defaults.update(overrides)
    return defaults


def clean_sections(profile: dict) -> list[dict]:
    """Return a valid reply carrying every required fact and nothing invented."""
    person = profile["person"]
    names = profile["style"]["section_names"]

    contact = [person["full_name"], person["email"], person["phone"]]
    sections = [
        {"heading": "Contact", "lines": contact},
        {"heading": "Professional Summary", "lines": ["Detail-oriented hospitality professional."]},
    ]

    education_lines = []
    for edu in profile["education"]:
        education_lines.extend([edu["degree"], edu["school"], str(edu["start_year"])])
        if edu["end_year"] is not None:
            education_lines.append(str(edu["end_year"]))
    sections.append(
        {"heading": names.get("education") or "Education", "lines": education_lines}
    )

    experience_lines = []
    for exp in profile["experience"]:
        experience_lines.extend([exp["title"], exp["employer"], exp["city"], exp["start"]])
        if exp["end"] and exp["end"].strip().lower() != "present":
            experience_lines.append(exp["end"])
    sections.append(
        {"heading": names.get("experience") or "Experience", "lines": experience_lines}
    )

    sections.append(
        {
            "heading": names.get("skills") or "Skills",
            "lines": [item["written_as"] for item in profile["skills"]],
        }
    )

    cert_lines = []
    for cert in profile["certifications"]:
        cert_lines.extend([cert["name"], cert["issuer"], str(cert["year"])])
    if cert_lines:
        sections.append(
            {"heading": names.get("certifications") or "Certifications", "lines": cert_lines}
        )

    extra_lines = []
    for extra in profile["extras"]:
        extra_lines.extend([extra["text"], str(extra["year"])])
    if extra_lines:
        sections.append({"heading": "Awards & Projects", "lines": extra_lines})

    if profile["style"]["include_personal_details"]:
        sections.append(
            {
                "heading": names.get("personal_details") or "Personal Information",
                "lines": [person["birthdate"], person["civil_status"], person["city"]],
            }
        )

    return sections


def make_job(**overrides) -> Job:
    """Return a valid hospitality Job with fully qualified defaults."""
    defaults = {
        "job_id": "FO-TEST",
        "title": "Front Desk Receptionist",
        "role_family": "front_office",
        "required_skills": ("Front Office Operations", "Guest Relations", "Reservations"),
        "min_education": "bachelors",
        "min_experience_years": 2.0,
        "required_certifications": ("TESDA Front Office NC II",),
    }
    defaults.update(overrides)
    return Job(**defaults)


def make_applicant(**overrides) -> Applicant:
    """Return a clean Applicant satisfying `make_job()` defaults."""
    defaults = {
        "applicant_id": "app_0001",
        "background": "hrm_or_tourism_degree",
        "first_name": "Elena",
        "middle_name": "Santos",
        "last_name": "Reyes",
        "email": "elena.reyes@example.com",
        "phone": "0917-555-1234",
        "city": "Makati",
        "birthdate": date(1998, 5, 12),
        "civil_status": "Single",
        "education": (
            Education(
                degree="BS in Hospitality Management",
                school="Bayview Institute of Hospitality",
                level="bachelors",
                start_year=2015,
                end_year=2019,
                status="graduated",
            ),
        ),
        "experience": (
            Experience(
                title="Front Desk Associate",
                employer="Azure Palm Suites",
                city="Makati",
                role_family="front_office",
                start=date(2022, 1, 1),
                end=date(2025, 6, 1),
                duty_hints=("Handled guest check-in and check-out",),
            ),
        ),
        "skills": (
            SkillItem("Front Office Operations", "Front Office Operations", True),
            SkillItem("Guest Relations", "Guest Relations", True),
            SkillItem("Reservations", "Reservations", True),
        ),
        "certifications": (
            Certification("TESDA Front Office NC II", "TESDA", 2020),
        ),
        "extras": (),
    }
    defaults.update(overrides)
    return Applicant(**defaults)
