import { createFileRoute } from "@tanstack/react-router";

import { NlpTestConsole } from "@/components/nlp-test-console";

export const Route = createFileRoute("/test-nlp-credential-verification")({
  component: Page,
});

function Page() {
  return (
    <NlpTestConsole
      title="Credential verification"
      description="Runs the automated timeline and credential coherence checks. Paste the Profile Builder profile and the Entity Extraction result."
      endpoint="/debug/credentials"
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
          key: "extraction",
          label: "Extraction JSON",
          kind: "json",
          rows: 10,
          required: true,
          placeholder:
            '{"name": "...", "emails": ["..."], "phones": ["..."], "education": [], "work_history": [], "estimated_years_experience": 0}',
        },
      ]}
    />
  );
}
