"""System and user prompts for resume generation."""
from __future__ import annotations

import json

SYSTEM_PROMPT = (
    "You write realistic resumes for a software test dataset. All people and "
    "organizations are fictional. Reply with valid JSON only, in this shape:\n"
    '{"sections": [{"heading": "...", "lines": ["...", "..."]}]}'
)

USER_PROMPT_TEMPLATE = """Write a resume for the applicant below.

RULES
1. Include every resume fact in PROFILE exactly as written: schools, degrees,
   employers, titles, cities, dates, skills, certifications, awards, projects,
   and any person fields in PROFILE. Do not rename, reformat, abbreviate, or
   omit any of them.
2. Some facts look wrong or oddly formatted on purpose. Copy them exactly, character for character, even if they look like typos. Never fix, reorder, or reformat them.
3. Do not add any employer, school, degree, certification, license, skill,
   year, or date that is not in PROFILE.
4. Do not write the applicant's name, email, or phone number (or any Contact
   section or placeholders); the script inserts them.
5. Skills section: list only the skills in PROFILE, with no descriptions after them.
6. You write only the prose: the objective, the duty descriptions, and the
   wording around the facts.
7. Follow STYLE for section headings, tone, length, and language mix.
8. Typos are allowed only inside your own sentences, never inside a listed fact.
9. If include_personal_details is false, omit that section.
10. PROFILE key names and level values (bachelors, vocational, associate, undergraduate, senior_high_school) are internal labels. Never print a key name or a level value. Write the degree name only, with its years.

PROFILE:
{profile_json}

STYLE:
{style_json}"""


def _prompt_profile(profile: dict) -> dict:
    """Drop script-owned contact lines, canonical skill aliases, id, and style."""
    include_pd = profile["style"]["include_personal_details"]
    body: dict = {}
    for key, value in profile.items():
        if key in ("id", "style"):
            continue
        if key == "person":
            if include_pd:
                body["person"] = {
                    "city": value.get("city"),
                    "birthdate": value.get("birthdate"),
                    "marital_status": value.get("civil_status"),
                }
            continue
        if key == "education":
            body["education"] = [
                {
                    "degree": edu["degree"],
                    "school": edu["school"],
                    "years": (
                        f"{edu['start_year']} to {edu['end_year']}"
                        if edu["end_year"] is not None
                        else f"{edu['start_year']} to present"
                    ),
                }
                for edu in value
            ]
            continue
        if key == "experience":
            body["experience"] = [
                {
                    "title": exp["title"],
                    "employer": exp["employer"],
                    "city": exp["city"],
                    "start": exp["start"],
                    "end": exp["end"],
                    "responsibilities": exp["duty_hints"],
                }
                for exp in value
            ]
            continue
        if key == "skills":
            body["skills"] = [
                item["written_as"] if isinstance(item, dict) else item
                for item in value
            ]
            continue
        body[key] = value
    return body


def build_user_prompt(profile: dict) -> str:
    """Render the user prompt from a profile, hiding the id and the style block."""
    profile_body = _prompt_profile(profile)
    return USER_PROMPT_TEMPLATE.format(
        profile_json=json.dumps(profile_body, ensure_ascii=False, indent=2),
        style_json=json.dumps(profile["style"], ensure_ascii=False, indent=2),
    )
