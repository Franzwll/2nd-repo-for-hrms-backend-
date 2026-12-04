/**
 * Guided NLP flow client. Calls the Python NLP service stage by stage so the
 * guided page can show every step between a file and the final score.
 * Direct calls to NLP_BASE_URL: no Laravel route sits in front of these.
 */

import { NLP_BASE_URL } from "@/lib/api";

/** No response schema: new service fields must not break the page. */
export type Json = any;
export type DocType = "COE" | "Certificate" | "Credential" | "Others";

async function send(path: string, init: RequestInit): Promise<Json> {
  const url = `${NLP_BASE_URL}${path}`;
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch {
    throw new Error(`Could not reach ${url}`);
  }
  const bodyText = await response.text().catch(() => "");
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}${bodyText ? `: ${bodyText}` : ""}`);
  }
  try {
    return JSON.parse(bodyText) as Json;
  } catch {
    throw new Error(`Expected JSON from ${url} but received something else`);
  }
}

function post(path: string, body: Json): Promise<Json> {
  return send(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
}

function postForm(path: string, form: FormData): Promise<Json> {
  return send(path, { method: "POST", body: form, headers: { Accept: "application/json" } });
}

export function classifyDocument(file: File): Promise<Json> {
  const form = new FormData();
  form.append("file", file);
  form.append("is_first", "false");
  return postForm("/classify-document", form);
}

export function extractDocumentText(file: File): Promise<Json> {
  const form = new FormData();
  form.append("file", file);
  return postForm("/extract-document", form);
}

export function cleanText(text: string): Promise<Json> {
  return post("/debug/preprocess", { text });
}

export function extractEntities(text: string): Promise<Json> {
  return post("/debug/extract", { text });
}

export function buildProfile(extraction: Json): Promise<Json> {
  return post("/debug/profile", { extraction });
}

export function checkCredentials(profile: Json, extraction: Json): Promise<Json> {
  return post("/debug/credentials", { profile, extraction });
}

export function scoreResume(profile: Json, validation: Json, requirements: Json): Promise<Json> {
  return post("/debug/match", { profile, validation, requirements });
}

export function verifyDocument(
  text: string,
  docType: DocType,
  profile: Json,
): Promise<Json> {
  return post("/debug/document-verification", { text, doc_type: docType, profile });
}

export function finalDecision(
  profile: Json,
  validation: Json,
  requirements: Json,
  documentVerifications: Json[],
): Promise<Json> {
  return post("/screening/reclassify", {
    profile,
    validation,
    requirements,
    document_verifications: documentVerifications,
  });
}
