import { useState } from "react";
import { Check, Copy, Play } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NLP_BASE_URL } from "@/lib/api";

export type NlpTestField = {
  key: string;
  label: string;
  kind: "text" | "json" | "number" | "file";
  rows?: number;
  placeholder?: string;
  defaultValue?: string;
  required?: boolean;
};

export type NlpTestConsoleProps = {
  title: string;
  description: string;
  endpoint: string;
  fields: NlpTestField[];
  accept?: string;
};

/**
 * Dev-only console: send one NLP service's inputs to its own endpoint and
 * print the raw JSON reply. No response schema, so new service fields never
 * break a page.
 */
export function NlpTestConsole({ title, description, endpoint, fields, accept }: NlpTestConsoleProps) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(fields.map((f) => [f.key, f.defaultValue ?? ""])),
  );
  const [files, setFiles] = useState<Record<string, File | null>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);

  const buildBody = (): FormData | Record<string, unknown> | null => {
    const errors: Record<string, string> = {};
    const hasFile = fields.some((f) => f.kind === "file");

    if (hasFile) {
      const fd = new FormData();
      for (const f of fields) {
        if (f.kind === "file") {
          const file = files[f.key];
          if (file) fd.append(f.key, file);
          continue;
        }
        const raw = (values[f.key] ?? "").trim();
        if (!raw) continue;
        if (f.kind === "json") {
          try {
            fd.append(f.key, JSON.stringify(JSON.parse(raw)));
          } catch {
            errors[f.key] = "Invalid JSON";
          }
        } else {
          fd.append(f.key, raw);
        }
      }
      if (Object.keys(errors).length) {
        setFieldErrors(errors);
        return null;
      }
      return fd;
    }

    const body: Record<string, unknown> = {};
    for (const f of fields) {
      const raw = (values[f.key] ?? "").trim();
      // Empty optional fields are omitted so the service default applies.
      if (!raw) continue;
      if (f.kind === "json") {
        try {
          body[f.key] = JSON.parse(raw);
        } catch {
          errors[f.key] = "Invalid JSON";
        }
      } else if (f.kind === "number") {
        const parsed = Number(raw);
        if (Number.isFinite(parsed)) body[f.key] = parsed;
        else errors[f.key] = "Invalid number";
      } else {
        body[f.key] = raw;
      }
    }
    if (Object.keys(errors).length) {
      setFieldErrors(errors);
      return null;
    }
    return body;
  };

  const run = async () => {
    if (running) return;
    setFieldErrors({});
    setResult(null);
    setError(null);
    setElapsed(null);
    setCopied(false);

    const body = buildBody();
    if (body === null) return;

    setRunning(true);
    const started = performance.now();
    try {
      const isForm = body instanceof FormData;
      const response = await fetch(`${NLP_BASE_URL}${endpoint}`, {
        method: "POST",
        body: isForm ? body : JSON.stringify(body),
        headers: isForm
          ? { Accept: "application/json" }
          : { "Content-Type": "application/json", Accept: "application/json" },
      });
      setElapsed(Math.round(performance.now() - started));
      if (!response.ok) {
        const text = await response.text().catch(() => "");
        setError(`HTTP ${response.status}${text ? `\n${text}` : ""}`);
        return;
      }
      const json = await response.json();
      setResult(JSON.stringify(json, null, 2));
    } catch {
      setError(`Could not reach ${NLP_BASE_URL}${endpoint}. Start the NLP service and try again.`);
    } finally {
      setRunning(false);
    }
  };

  const copy = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result);
      setCopied(true);
    } catch {
      setError("Clipboard is unavailable in this browser.");
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <h1 className="font-display text-3xl font-semibold">{title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{description}</p>
      <p className="mt-1 font-mono text-[11px] text-muted-foreground">
        POST {NLP_BASE_URL}
        {endpoint}
      </p>

      <Card className="mt-6 border-border/70">
        <CardContent className="space-y-4 p-4">
          {fields.map((field) => (
            <div key={field.key} className="space-y-1">
              <label className="text-xs font-medium" htmlFor={`nlp-field-${field.key}`}>
                {field.label}
                {field.required && <span className="text-destructive"> *</span>}
              </label>

              {field.kind === "file" ? (
                <Input
                  id={`nlp-field-${field.key}`}
                  type="file"
                  accept={accept}
                  onChange={(e) => setFiles((prev) => ({ ...prev, [field.key]: e.target.files?.[0] ?? null }))}
                />
              ) : field.kind === "number" ? (
                <Input
                  id={`nlp-field-${field.key}`}
                  type="number"
                  placeholder={field.placeholder}
                  value={values[field.key] ?? ""}
                  onChange={(e) => setValues((prev) => ({ ...prev, [field.key]: e.target.value }))}
                />
              ) : (
                <Textarea
                  id={`nlp-field-${field.key}`}
                  rows={field.rows ?? (field.kind === "json" ? 8 : 6)}
                  placeholder={field.placeholder}
                  value={values[field.key] ?? ""}
                  onChange={(e) => setValues((prev) => ({ ...prev, [field.key]: e.target.value }))}
                  className={field.kind === "json" ? "font-mono text-xs" : undefined}
                />
              )}

              {fieldErrors[field.key] && (
                <p className="text-xs text-destructive">{fieldErrors[field.key]}</p>
              )}
            </div>
          ))}

          <div className="flex items-center gap-2">
            <Button onClick={run} disabled={running}>
              <Play className="mr-1 h-4 w-4" />
              {running ? "Running…" : "Run"}
            </Button>
            {elapsed !== null && (
              <span className="text-xs text-muted-foreground">{elapsed} ms</span>
            )}
          </div>
        </CardContent>
      </Card>

      {error && (
        <Card className="mt-4 border-destructive/50 bg-destructive/5">
          <CardContent className="p-4">
            <p className="whitespace-pre-wrap font-mono text-xs text-destructive">{error}</p>
          </CardContent>
        </Card>
      )}

      {result && (
        <Card className="mt-4 border-border/70">
          <CardContent className="p-4">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs font-medium">Result</p>
              <Button variant="outline" size="sm" onClick={copy}>
                {copied ? <Check className="mr-1 h-3 w-3" /> : <Copy className="mr-1 h-3 w-3" />}
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
            <pre className="max-h-[32rem] overflow-auto whitespace-pre-wrap rounded bg-muted/60 p-3 font-mono text-xs">
              {result}
            </pre>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
