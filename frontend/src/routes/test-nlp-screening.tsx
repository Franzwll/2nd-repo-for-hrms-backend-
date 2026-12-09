import { createFileRoute } from "@tanstack/react-router";

import { NlpTestConsole } from "@/components/nlp-test-console";

export const Route = createFileRoute("/test-nlp-screening")({
  component: Page,
});

function Page() {
  return (
    <NlpTestConsole
      title="Screening classification"
      description="Re-runs only the classification stage on a stored profile and validation. No OCR, no extraction. Paste the Profile Builder page result as 'profile' and 'validation'."
      endpoint="/screening/reclassify"
      fields={[
        {
          key: "profile",
          label: "Profile JSON",
          kind: "json",
          rows: 10,
          required: true,
          placeholder: '{"personal_information": {...}, "education": [], "work_experience": [], "skills": [], "certifications": [], "estimated_years_experience": 0}',
        },
        {
          key: "validation",
          label: "Validation JSON",
          kind: "json",
          rows: 8,
          required: true,
          placeholder: '{"skill_analysis": {"recognized": [], "unrecognized": []}, "missing_information": [], "credential_analysis": []}',
        },
        {
          key: "requirements",
          label: "Requirements JSON",
          kind: "json",
          rows: 8,
          required: true,
          placeholder: '{"title": "...", "required_skills": [], "preferred_skills": [], "education_level": "...", "experience_level": "1 year"}',
        },
        {
          key: "open_jobs",
          label: "Open jobs (optional)",
          kind: "json",
          rows: 4,
          placeholder: '[{"job_post_id": 1, "title": "...", "required_skills": []}]',
        },
        {
          key: "document_verifications",
          label: "Document verifications (optional)",
          kind: "json",
          rows: 4,
          placeholder: '[{"applicant_document_id": 1, "doc_type": "COE", "verification_status": "VERIFIED"}]',
        },
        {
          key: "screening_settings",
          label: "Screening settings (optional)",
          kind: "json",
          rows: 4,
          placeholder: '{"weights": {"skills": 0.4, "experience": 0.3, "education": 0.2, "certifications": 0.1}, "passing_score": 75, "required_skills_coverage_min": 0.6}',
        },
      ]}
    />
  );
}
