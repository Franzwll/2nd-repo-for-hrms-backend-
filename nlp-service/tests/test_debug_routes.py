"""Smoke tests for the per-service debug routes used by the test pages."""
import unittest

from fastapi.testclient import TestClient

from app.main import app

EXTRACTION = {
    "name": "Juan Dela Cruz",
    "emails": ["juan@example.com"],
    "phones": ["09171234567"],
    "skills_raw": ["Customer Service"],
    "job_titles_raw": ["Front Desk Agent"],
    "certifications_raw": [],
    "education": ["Bachelor of Science in Hospitality Management"],
    "work_history": [],
    "estimated_years_experience": 3,
}

PROFILE = {
    "personal_information": {"name": "Juan Dela Cruz", "email": "juan@example.com", "phone": "09171234567"},
    "education": ["Bachelor of Science in Hospitality Management"],
    "work_experience": [],
    "skills": ["Customer Service"],
    "certifications": [],
    "estimated_years_experience": 3,
}

VALIDATION = {
    "skill_analysis": {"recognized": ["Customer Service"], "unrecognized": []},
    "missing_information": [],
    "credential_analysis": [],
}

REQUIREMENTS = {
    "title": "Front Desk Agent",
    "required_skills": ["Customer Service"],
    "preferred_skills": [],
    "education_level": "Bachelor's Degree",
    "experience_level": "1 year",
}


class DebugRoutesTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app)

    def test_preprocess_returns_cleaned_text(self):
        response = self.client.post("/debug/preprocess", json={"text": "JUAN  DELA\n\nCRUZ"})
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertTrue(body["success"])
        self.assertIn("cleaned_text", body)

    def test_profile_returns_profile_and_validation(self):
        response = self.client.post(
            "/debug/profile",
            json={"extraction": EXTRACTION, "required_information": None, "reference_data": None},
        )
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertTrue(body["success"])
        self.assertEqual(body["profile"]["personal_information"]["email"], "juan@example.com")
        self.assertIn("missing_information", body["validation"])

    def test_match_returns_score_breakdown(self):
        response = self.client.post(
            "/debug/match",
            json={
                "profile": PROFILE,
                "validation": VALIDATION,
                "requirements": REQUIREMENTS,
                "reference_data": None,
                "weights": None,
                "required_coverage_min": None,
            },
        )
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertTrue(body["success"])
        self.assertIn("match_score", body["match"])
        self.assertIn("score_breakdown", body["match"])

    def test_credentials_returns_verification(self):
        response = self.client.post(
            "/debug/credentials",
            json={"profile": PROFILE, "extraction": EXTRACTION},
        )
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertTrue(body["success"])
        self.assertIn("warning_count", body["verification"])

    def test_verification_score_keeps_zero_match_score(self):
        response = self.client.post(
            "/debug/verification-score",
            json={
                "document_verifications": [
                    {
                        "applicant_document_id": 1,
                        "doc_type": "COE",
                        "verification_status": "VERIFIED",
                        "verification_result": {"checks": {}},
                    }
                ],
                "match_score": 0,
            },
        )
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertTrue(body["success"])
        self.assertEqual(body["resume_score"], 0.0)
        self.assertGreaterEqual(body["final_score"], 0.0)

    def test_verification_score_aggregates_documents(self):
        response = self.client.post(
            "/debug/verification-score",
            json={
                "document_verifications": [
                    {
                        "applicant_document_id": 1,
                        "doc_type": "COE",
                        "verification_status": "VERIFIED",
                        "verification_result": {"checks": {}},
                    }
                ],
                "match_score": 80.0,
            },
        )
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertTrue(body["success"])
        self.assertEqual(body["resume_score"], 80.0)
        self.assertIn("per_document", body["aggregate"])

    def test_extract_returns_full_extraction(self):
        response = self.client.post(
            "/debug/extract",
            json={"text": "JUAN DELA CRUZ\njuan@example.com\n09171234567\nSkills: Customer Service"},
        )
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertTrue(body["success"])
        self.assertIn("skills_raw", body)
        self.assertIn("emails", body)

    def test_document_verification_compares_claims(self):
        response = self.client.post(
            "/debug/document-verification",
            json={
                "text": "CERTIFICATE OF EMPLOYMENT\nJuan Dela Cruz\nFront Desk Agent\nOxford Suites\nJune 2022 - Present",
                "doc_type": "COE",
                "profile": PROFILE,
                "reference_data": None,
            },
        )
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertTrue(body["success"])
        self.assertIn("verification_status", body)
        self.assertIn("checks", body)
