import { createFileRoute } from "@tanstack/react-router";

import { NlpTestConsole } from "@/components/nlp-test-console";

export const Route = createFileRoute("/test-nlp-profile-builder")({
  component: Page,
});

function Page() {
  return (
    <NlpTestConsole
      title="Profile builder"
      description="Builds the standardized profile from an extraction result, then runs validation. Paste the Entity Extraction page result as 'extraction'."
      endpoint="/debug/profile"
      fields={[
        {
          key: "extraction",
          label: "Extraction JSON",
          kind: "json",
          rows: 12,
          required: true,
          placeholder:
            '{"name": "...", "emails": ["..."], "phones": ["..."], "skills_raw": [], "education": [], "work_history": [], "estimated_years_experience": 0}',
        },
        {
          key: "required_information",
          label: "Required information (optional)",
          kind: "json",
          rows: 3,
          placeholder: '["name", "email", "phone"]',
        },
      ]}
    />
  );
}
