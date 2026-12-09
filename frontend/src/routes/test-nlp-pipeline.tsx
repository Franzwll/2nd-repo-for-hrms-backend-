import { createFileRoute } from "@tanstack/react-router";

import { NlpTestConsole } from "@/components/nlp-test-console";

export const Route = createFileRoute("/test-nlp-pipeline")({
  component: Page,
});

function Page() {
  return (
    <NlpTestConsole
      title="Full pipeline"
      description="Runs the whole chain on raw text: preprocess, extract, build profile, validate, verify credentials, then classify."
      endpoint="/screening/analyze-text"
      fields={[
        {
          key: "text",
          label: "Resume text",
          kind: "text",
          rows: 12,
          required: true,
          placeholder: "Paste resume text here.",
        },
        {
          key: "requirements",
          label: "Requirements JSON (optional)",
          kind: "json",
          rows: 8,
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
      ]}
    />
  );
}
