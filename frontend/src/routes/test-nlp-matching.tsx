import { createFileRoute } from "@tanstack/react-router";

import { NlpTestConsole } from "@/components/nlp-test-console";

export const Route = createFileRoute("/test-nlp-matching")({
  component: Page,
});

function Page() {
  return (
    <NlpTestConsole
      title="Matching"
      description="Parses job requirements, then scores the profile component by component. Paste the Profile Builder page result as 'profile' and 'validation'."
      endpoint="/debug/match"
      fields={[
        {
          key: "profile",
          label: "Profile JSON",
          kind: "json",
          rows: 10,
          required: true,
          placeholder: '{"personal_information": {...}, "education": [], "skills": [], "certifications": [], "estimated_years_experience": 0}',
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
          key: "weights",
          label: "Weights override (optional)",
          kind: "json",
          rows: 3,
          placeholder: '{"skills": 0.4, "experience": 0.3, "education": 0.2, "certifications": 0.1}',
        },
      ]}
    />
  );
}
