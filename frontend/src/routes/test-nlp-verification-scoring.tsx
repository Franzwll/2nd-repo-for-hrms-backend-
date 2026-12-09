import { createFileRoute } from "@tanstack/react-router";

import { NlpTestConsole } from "@/components/nlp-test-console";

export const Route = createFileRoute("/test-nlp-verification-scoring")({
  component: Page,
});

function Page() {
  return (
    <NlpTestConsole
      title="Verification scoring"
      description="Aggregates supporting-document evidence and blends it into a resume match score. Evidence can only reward, never subtract."
      endpoint="/debug/verification-score"
      fields={[
        {
          key: "document_verifications",
          label: "Document verifications JSON",
          kind: "json",
          rows: 10,
          required: true,
          placeholder:
            '[{"applicant_document_id": 1, "doc_type": "COE", "verification_status": "VERIFIED", "verification_result": {"checks": {}}}]',
        },
        {
          key: "match_score",
          label: "Resume match score (optional)",
          kind: "number",
          placeholder: "80",
        },
      ]}
    />
  );
}
