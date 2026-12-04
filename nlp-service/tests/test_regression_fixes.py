"""Regression tests for the four logic fixes:

1. Unrecognized skills are not certification evidence.
2. Seniority check reads the real dict-shaped job_roles.
3. Alternative jobs are scored with the same reference-data aliases.
4. Reference scan matches skill names with non-word edges ("C++").
"""
import unittest
from unittest import mock

from app.services import credential_verification as cv
from app.services import profile_builder as pb
from app.services import screening
from app.services.entity_extraction import EntityExtractor


class CertificationEvidenceTest(unittest.TestCase):
    def test_unrecognized_skill_does_not_satisfy_required_certification(self):
        profile = {"certifications": [], "skills": [], "unrecognized_skills": ["Food Safety"]}
        validation = {
            "credential_issues": [],
            "skill_analysis": {"recognized": [], "unrecognized": ["Food Safety"]},
        }

        result = pb.analyze_with_certifications(profile, validation, ["Food Safety"], {})

        row = result["credential_analysis"][0]
        self.assertEqual(row["status"], "MISSING")


class SeniorityCheckTest(unittest.TestCase):
    def test_dict_job_roles_are_checked(self):
        profile = {"job_roles": {"recognized": ["Executive Chef"]}, "estimated_years_experience": 1.0}
        extraction = {"work_history": [], "job_titles_raw": []}

        flags = cv._check_seniority_experience_mismatch(profile, extraction)

        self.assertTrue(any(f["check"] == "seniority_experience_mismatch" for f in flags))


class AlternativeJobReferencesTest(unittest.TestCase):
    def test_alternative_jobs_receive_reference_mapping(self):
        references = ({"Cooking": []}, {"Cook": []}, {"TESDA Cookery NC II": []})
        seen = {}

        def fake_parse(job, refs=None):
            seen["refs"] = refs
            return {
                "job_post_id": job.get("job_post_id"),
                "title": job.get("title"),
                "required_skills": [],
                "preferred_skills": [],
                "education_level": None,
                "experience_level": None,
                "min_years_experience": 0,
                "required_certifications": [],
                "required_information": [],
            }

        with mock.patch.object(screening.matching, "parse_requirements", fake_parse):
            screening.evaluate_alternative_jobs(
                {}, {}, [{"job_post_id": 2, "title": "Cook"}], references=references
            )

        self.assertIs(seen["refs"], references)


class NonWordSkillTest(unittest.TestCase):
    def test_cpp_matches_reference_scan(self):
        extractor = EntityExtractor()

        skills = extractor._extract_skills("I write C++ daily.", {}, {"C++": []})

        self.assertIn("C++", skills)


class CertificationAndEducationExtractionTest(unittest.TestCase):
    def test_certification_with_role_word_is_not_dropped(self):
        from app.services import reference_data as rd

        extractor = EntityExtractor()
        text = "CERTIFICATIONS\nServSafe Food Protection Manager Certification (2021)"
        certs = extractor._extract_certifications(
            text,
            {"certifications": "ServSafe Food Protection Manager Certification (2021)"},
            rd.certifications_reference(),
        )
        self.assertIn("ServSafe Certification", certs)

    def test_generic_manager_certification_without_alias_is_kept(self):
        extractor = EntityExtractor()
        certs = extractor._extract_certifications(
            "CERTIFICATIONS\nHospitality Manager Certification (2024)",
            {"certifications": "Hospitality Manager Certification (2024)"},
            {},
        )
        self.assertEqual(certs, ["Hospitality Manager Certification"])

    def test_vocational_tesda_course_is_extracted_and_merged_tail_is_stripped(self):
        extractor = EntityExtractor()
        voc_edu = extractor._extract_education(
            "EDUCATION\nVocational / TESDA Culinary Course, 2019",
            {"education": "Vocational / TESDA Culinary Course, 2019"},
        )
        self.assertTrue(
            any("vocational" in e.lower() and "culinary course" in e.lower() for e in voc_edu),
            f"expected Vocational / TESDA Culinary Course, got {voc_edu}",
        )

        merged_edu = extractor._extract_education(
            "EDUCATION\nBachelor of Science in Restaurant Management TESDA National Certificate I",
            {"education": "Bachelor of Science in Restaurant Management TESDA National Certificate I"},
        )
        self.assertEqual(merged_edu, ["Bachelor of Science in Restaurant Management"])

    def test_current_year_token_is_excluded_from_job_titles(self):
        from datetime import date

        extractor = EntityExtractor()
        year = str(date.today().year)
        titles, _, _ = extractor._extract_titles_and_orgs(
            f"EXPERIENCE\n{year}\nLine Cook | Hotel A | Jan {year} - Present",
            {"experience": f"{year}\nLine Cook | Hotel A | Jan {year} - Present"},
            "",
            {"Line Cook": ["line cook"]},
        )
        self.assertNotIn(year, titles)


class CertificationRoleWordTest(unittest.TestCase):
    """A role word alone must not decide that a line is a job title.

    "Food Safety Manager" is a credential; "Assistant Restaurant Manager" and
    "Floor Supervisor" are titles leaking in from the experience section.
    """

    def _certs(self, line):
        extractor = EntityExtractor()
        return extractor._extract_certifications(
            f"CERTIFICATIONS\n{line}\n", {"certifications": line}, {}
        )

    def test_domain_qualified_role_word_is_kept(self):
        self.assertEqual(self._certs("Food Safety Manager"), ["Food Safety Manager"])

    def test_title_leaks_are_still_rejected(self):
        for line in (
            "Assistant Restaurant Manager",
            "Floor Supervisor",
            "Bartender & Mixologist",
        ):
            with self.subTest(line=line):
                self.assertEqual(self._certs(line), [])


class DateRangeAndAnalyzeTextSettingsTest(unittest.TestCase):
    def test_two_years_with_present_uses_current_year_and_month(self):
        from datetime import date

        parsed = cv.parse_date_range("2021 - Present (est. 2024)")
        self.assertTrue(parsed["is_current"])
        self.assertEqual(parsed["end"], "present")
        self.assertEqual(parsed["end_year"], date.today().year)
        self.assertEqual(parsed["end_month"], date.today().month)

    def test_analyze_text_honors_screening_settings_and_lifespan(self):
        from fastapi.testclient import TestClient
        from app.main import app

        resume = (
            "JUAN DELA CRUZ\njuan@example.com | 09171234567\n"
            "WORK EXPERIENCE\nLine Cook | Hotel A | Jan 2022 - Present\n"
            "SKILLS\nFood Safety, Knife Skills, HACCP\n"
            "EDUCATION\nVocational / TESDA Culinary Course, 2019\n"
        )
        requirements = {
            "job_post_id": 1,
            "title": "Line Cook",
            "required_skills": ["Food Safety", "Knife Skills", "HACCP", "Plating"],
            "preferred_skills": [],
            "education_level": "Vocational / TESDA",
            "experience_level": "1-2 Years",
            "required_certifications": [],
            "required_information": ["name", "email", "phone"],
        }
        with TestClient(app) as client:
            health = client.get("/health")
            self.assertEqual(health.status_code, 200)
            resp = client.post(
                "/screening/analyze-text",
                json={
                    "text": resume,
                    "requirements": requirements,
                    "screening_settings": {
                        "passing_score": 95.0,
                        "required_skills_coverage_min": 0.6,
                    },
                },
            )
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertTrue(body["success"])
        self.assertEqual(body["match_score"], 90.0)
        self.assertEqual(body["screening_status"], "NOT_FITTED_TO_JOB")


if __name__ == "__main__":
    unittest.main()
