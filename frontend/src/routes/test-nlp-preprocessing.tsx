import { createFileRoute } from "@tanstack/react-router";

import { NlpTestConsole } from "@/components/nlp-test-console";

export const Route = createFileRoute("/test-nlp-preprocessing")({
  component: Page,
});

function Page() {
  return (
    <NlpTestConsole
      title="Preprocessing"
      description="Cleans raw text (whitespace, ligatures, mojibake, OCR repairs). This is the first stage of the pipeline."
      endpoint="/debug/preprocess"
      fields={[
        {
          key: "text",
          label: "Raw text",
          kind: "text",
          rows: 12,
          required: true,
          placeholder: "Paste raw extracted resume text here.",
        },
      ]}
    />
  );
}
