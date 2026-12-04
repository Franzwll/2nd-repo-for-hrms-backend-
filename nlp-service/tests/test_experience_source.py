"""Experience estimates must say whether they came from dated history.

A resume that only claims "over 20 years of experience" and lists no dated
employment has no evidence behind the number, so HR must see it flagged
instead of trusting it silently.
"""
import unittest

from app.services import entity_extraction, pipeline

CLAIM_ONLY_RESUME = """SYBIL FAWLTY
sybil@example.com | 09171234567

Hospitality professional with over 20 years of experience in hotel
front office operations and guest relations.
"""

DATED_RESUME = """JUAN DELA CRUZ
juan@example.com | 09171234567

WORK EXPERIENCE
Head Chef | Hotel A | January 2018 - December 2021
Sous Chef | Hotel B | June 2022 - Present

EDUCATION
Bachelor of Science in Hospitality Management
"""


class ExperienceSourceTest(unittest.TestCase):
    def test_claim_without_dates_is_marked_as_claimed(self):
        result = entity_extraction.get_extractor().extract(CLAIM_ONLY_RESUME, None)

        self.assertEqual(result["experience_source"], "claimed_phrase")
        self.assertEqual(result["estimated_years_experience"], 20.0)

    def test_dated_history_is_marked_as_dated(self):
        result = entity_extraction.get_extractor().extract(DATED_RESUME, None)

        self.assertEqual(result["experience_source"], "dated_history")


class UnverifiedClaimFlagTest(unittest.TestCase):
    def test_claim_only_resume_raises_review_flag(self):
        result = pipeline.analyze_resume_text(CLAIM_ONLY_RESUME, None, None)

        flags = result["validation"]["review_flags"]
        self.assertTrue(
            any(f.get("type") == "UNVERIFIED_EXPERIENCE_CLAIM" for f in flags),
            f"expected an unverified-experience flag, got {flags}",
        )

    def test_dated_resume_does_not_raise_review_flag(self):
        result = pipeline.analyze_resume_text(DATED_RESUME, None, None)

        flags = result["validation"]["review_flags"]
        self.assertFalse(
            any(f.get("type") == "UNVERIFIED_EXPERIENCE_CLAIM" for f in flags)
        )


if __name__ == "__main__":
    unittest.main()
