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
