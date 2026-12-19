"""Guards around score arithmetic and the document-evidence status label.

1. HR-supplied weights are percentages or fractions; whatever the caller sends,
   the maximum possible score stays 100.
2. A document set with no usable evidence is NOT "still being verified".
"""
import unittest

from app import config
from app.services import matching, pipeline, verification_scoring as vs

PROFILE = {
    "personal_information": {},
    "education": ["Bachelor of Science in Hospitality Management"],
    "skills": ["Customer Service"],
    "certifications": ["Food Safety"],
    "estimated_years_experience": 5.0,
    "job_roles": {"recognized": ["Cook"], "unrecognized": []},
}

VALIDATION = {
    "skill_analysis": {"recognized": ["Customer Service"], "missing_required": []},
    "credential_analysis": [{"required": "Food Safety", "status": "RECOGNIZED"}],
    "missing_information": [],
    "credential_issues": [],
}

REQUIREMENTS = {
    "job_post_id": 1,
    "title": "Cook",
    "required_skills": ["Customer Service"],
    "preferred_skills": [],
    "education_level": "High School",
    "experience_level": "1-2 Years",
    "min_years_experience": 1,
    "required_certifications": ["Food Safety"],
    "required_information": [],
}


class WeightNormalizationTest(unittest.TestCase):
    def test_weights_summing_to_110_cannot_score_above_100(self):
        result = matching.match_profile_to_requirements(
            PROFILE, VALIDATION, REQUIREMENTS,
            {"skills": 50, "experience": 30, "education": 20, "certifications": 10},
        )

        self.assertLessEqual(result["match_score"], 100.0)
        self.assertAlmostEqual(
            sum(component["weight"] for component in result["score_breakdown"].values()),
            1.0,
            places=6,
        )

    def test_all_disabled_weights_score_zero(self):
        result = matching.match_profile_to_requirements(
            PROFILE, VALIDATION, REQUIREMENTS,
            {"skills": 0, "experience": 0, "education": 0, "certifications": 0},
        )

        self.assertEqual(result["match_score"], 0.0)


class EvidenceStatusTest(unittest.TestCase):
    def test_unusable_documents_are_not_reported_as_pending(self):
        aggregate = vs.aggregate_document_verifications([
            {"applicant_document_id": 1, "doc_type": "Others", "verification_status": "VERIFIED"},
        ])

        self.assertEqual(aggregate["status"], config.EVIDENCE_NOT_PROVIDED)

    def test_pending_document_still_reports_pending(self):
        aggregate = vs.aggregate_document_verifications([
            {"applicant_document_id": 2, "doc_type": "COE", "verification_status": "PENDING"},
        ])

        self.assertEqual(aggregate["status"], config.EVIDENCE_PENDING)


class NoRequirementsTest(unittest.TestCase):
    """A score against an empty requirement set means nothing."""

    RESUME = """JUAN DELA CRUZ
juan@example.com | 09171234567

WORK EXPERIENCE
Cook | Hotel A | January 2020 - Present

EDUCATION
Bachelor of Science in Hospitality Management

CERTIFICATIONS
Food Safety
"""

    JOB = {
        "job_post_id": 1,
        "title": "Cook",
        "required_skills": ["Food Safety"],
        "preferred_skills": [],
        "education_level": "High School",
        "experience_level": "1-2 Years",
        "min_years_experience": 1,
        "required_certifications": ["Food Safety"],
        "required_information": [],
    }

    def test_no_job_attached_is_not_perfect(self):
        result = pipeline.analyze_resume_text(self.RESUME, None, None)

        self.assertNotEqual(result["screening_status"], config.CLASS_PERFECT)

    def test_real_job_still_reaches_perfect(self):
        result = pipeline.analyze_resume_text(self.RESUME, self.JOB, None)

        self.assertEqual(result["screening_status"], config.CLASS_PERFECT)


if __name__ == "__main__":
    unittest.main()
