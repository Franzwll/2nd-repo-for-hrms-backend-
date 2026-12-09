import { createFileRoute } from "@tanstack/react-router";

import { NlpTestConsole } from "@/components/nlp-test-console";

export const Route = createFileRoute("/test-nlp-text-extraction")({
  component: Page,
});

function Page() {
  return (
    <NlpTestConsole
      title="Text extraction"
      description="Reads text from a file (PDF, DOCX, TXT or image OCR). This is the input stage of the pipeline."
      endpoint="/extract-document"
      accept=".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp,.bmp,.gif,.tiff,.tif,.txt"
      fields={[{ key: "file", label: "File", kind: "file", required: true }]}
    />
  );
}
