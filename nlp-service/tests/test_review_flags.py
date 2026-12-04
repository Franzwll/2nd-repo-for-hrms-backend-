"""Every review flag must be an object, not a bare string.

`profile_builder.validate()` emits dicts ({type, detail, note}) and the API
contract types `review_flags` as a list of objects, so the credential
verification merge in the pipeline must produce the same shape.
"""
import unittest

from app.services import pipeline

# Two overlapping full-time roles trigger the timeline_overlap WARNING.
OVERLAP_RESUME = """JUAN DELA CRUZ
juan@example.com | 09171234567

WORK EXPERIENCE
Head Chef | Hotel A | January 2018 - December 2021
Sous Chef | Hotel B | March 2020 - June 2022

EDUCATION
Bachelor of Science in Hospitality Management
"""


class ReviewFlagShapeTest(unittest.TestCase):
    def test_credential_verification_flag_is_an_object(self):
        result = pipeline.analyze_resume_text(OVERLAP_RESUME, None, None)

        flags = result["validation"]["review_flags"]
        self.assertTrue(flags, "expected the timeline overlap to raise a review flag")
        for flag in flags:
            self.assertIsInstance(flag, dict, f"bare string flag: {flag!r}")
            self.assertIn("type", flag)
            self.assertIn("detail", flag)

    def test_credential_verification_flag_keeps_severity(self):
        result = pipeline.analyze_resume_text(OVERLAP_RESUME, None, None)

        verification_flags = [
            f for f in result["validation"]["review_flags"]
            if f.get("type") == "CREDENTIAL_VERIFICATION"
        ]
        self.assertTrue(verification_flags)
        self.assertEqual(verification_flags[0]["severity"], "WARNING")


if __name__ == "__main__":
    unittest.main()
