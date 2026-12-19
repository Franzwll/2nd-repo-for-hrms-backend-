import { createFileRoute } from "@tanstack/react-router";

import { NlpTestConsole } from "@/components/nlp-test-console";

export const Route = createFileRoute("/test-nlp-entity-extraction")({
  component: Page,
});

function Page() {
  return (
    <NlpTestConsole
      title="Entity extraction"
      description="Runs preprocessing, then spaCy NER and regex extraction. Paste this result into the Profile Builder page as 'extraction'."
      endpoint="/ner/extract-entities"
      fields={[
        {
          key: "text",
          label: "Resume text",
          kind: "text",
          rows: 12,
          required: true,
          placeholder: "Paste resume text here.",
        },
      ]}
    />
  );
}
