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
1. Include every fact in PROFILE exactly as written: names, email, phone,
   schools, degrees, employers, titles, cities, dates, skills, certifications,
   awards. Do not rename, reformat, abbreviate, or omit any of them.
2. Do not add any employer, school, degree, certification, license, skill,
   year, or date that is not in PROFILE.
3. You write only the prose: the objective, the duty descriptions, and the
   wording around the facts.
4. Follow STYLE for section headings, tone, length, and language mix.
5. Typos are allowed only inside your own sentences, never inside a listed fact.
6. If include_personal_details is false, omit that section.

PROFILE:
{profile_json}

STYLE:
{style_json}"""


def build_user_prompt(profile: dict) -> str:
    """Render the user prompt from a profile, hiding the id and the style block."""
    profile_body = {key: value for key, value in profile.items() if key not in ("id", "style")}
    return USER_PROMPT_TEMPLATE.format(
        profile_json=json.dumps(profile_body, ensure_ascii=False, indent=2),
        style_json=json.dumps(profile["style"], ensure_ascii=False, indent=2),
    )
