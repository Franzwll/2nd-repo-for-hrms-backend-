import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Check, Loader2, Play, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  devApi,
  type DevNlpAccuracyRun,
  type DevServiceEntry,
  type DevServiceTestRun,
} from "@/lib/api";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/test-services")({
  component: Page,
});

function useElapsed(running: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [running]);
  return now;
}

function accuracyTone(accuracy: number | null) {
  if (accuracy === null) return "border-border bg-muted/40 text-muted-foreground";
  if (accuracy >= 100) return "border-success/40 bg-success/10 text-success";
  if (accuracy >= 50) return "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400";
  return "border-destructive/40 bg-destructive/10 text-destructive";
}

function Page() {
  const [services, setServices] = useState<DevServiceEntry[]>([]);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Record<string, DevServiceTestRun>>({});
  const [runningKey, setRunningKey] = useState<string | null>(null);
  const [runAllActive, setRunAllActive] = useState(false);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const now = useElapsed(runningKey !== null);

  const [extractionScope, setExtractionScope] = useState("primary");
  const [extractionRun, setExtractionRun] = useState<DevNlpAccuracyRun | null>(null);
  const [extractionRunning, setExtractionRunning] = useState(false);
  const [screeningMode, setScreeningMode] = useState("both");
  const [screeningRun, setScreeningRun] = useState<DevNlpAccuracyRun | null>(null);
  const [screeningRunning, setScreeningRunning] = useState(false);
  const [nlpError, setNlpError] = useState<string | null>(null);

  useEffect(() => {
    devApi
      .services()
      .then((res) => setServices(res.data.services))
      .catch((e) =>
        setLoadError(
          e instanceof Error
            ? `${e.message} (the tester API only responds in local/testing environments)`
            : "Could not load the service catalog.",
        ),
      );
  }, []);

  const filtered = useMemo(
    () =>
      services.filter(
        (s) =>
          s.label.toLowerCase().includes(query.toLowerCase()) ||
          s.service_file.toLowerCase().includes(query.toLowerCase()),
      ),
    [services, query],
  );

  const tested = Object.values(results);
  const overallAccuracy =
    tested.length > 0
      ? Math.round((tested.reduce((sum, r) => sum + r.passed, 0) / Math.max(1, tested.reduce((sum, r) => sum + r.total, 0))) * 100)
      : null;

  const runOne = async (entry: DevServiceEntry) => {
    if (runningKey) return;
    setRunningKey(entry.key);
    setStartedAt(Date.now());
    setLoadError(null);
    try {
      const res = await devApi.runService(entry.key);
      setResults((prev) => ({ ...prev, [entry.key]: res.data }));
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Run failed.");
    } finally {
      setRunningKey(null);
      setStartedAt(null);
    }
  };

  const runAll = async () => {
    if (runningKey || runAllActive) return;
    setRunAllActive(true);
    for (const entry of filtered) {
      if (entry.tester_files.length === 0) continue;
      setRunningKey(entry.key);
      setStartedAt(Date.now());
      try {
        const res = await devApi.runService(entry.key);
        setResults((prev) => ({ ...prev, [entry.key]: res.data }));
      } catch {
        // keep going; the row stays untested
      }
    }
    setRunningKey(null);
    setStartedAt(null);
    setRunAllActive(false);
  };

  const runExtraction = async () => {
    if (extractionRunning) return;
    setExtractionRunning(true);
    setNlpError(null);
    try {
      const res = await devApi.runNlpAccuracy({ checker: "extraction", scope: extractionScope });
      setExtractionRun(res.data);
    } catch (e) {
      setNlpError(e instanceof Error ? e.message : "NLP accuracy run failed.");
      setExtractionRun(null);
    } finally {
      setExtractionRunning(false);
    }
  };

  const runScreening = async () => {
    if (screeningRunning) return;
    setScreeningRunning(true);
    setNlpError(null);
    try {
      const res = await devApi.runNlpAccuracy({ checker: "screening", mode: screeningMode });
      setScreeningRun(res.data);
    } catch (e) {
      setNlpError(e instanceof Error ? e.message : "NLP accuracy run failed.");
      setScreeningRun(null);
    } finally {
      setScreeningRunning(false);
    }
  };

  const extraction = extractionRun?.report;
  const screening = screeningRun?.report;

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="font-display text-3xl font-semibold">Service tester</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Accuracy per service. Backend rows run the real PHPUnit tester for that service.
        The NLP section runs your real pipeline over dataset_v2 — no mocks.
      </p>

      {loadError && (
        <Card className="mt-4 border-destructive/50 bg-destructive/5">
          <CardContent className="p-4">
            <p className="whitespace-pre-wrap font-mono text-xs text-destructive">{loadError}</p>
          </CardContent>
        </Card>
      )}

      <Card className="mt-6 border-border/70">
        <CardContent className="space-y-4 p-4">
          <div className="flex flex-wrap items-center gap-3">
            <Input
              placeholder="Filter services…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="max-w-xs"
            />
            <p className="text-sm text-muted-foreground">
              {services.length} services · {tested.length} tested
              {overallAccuracy !== null && (
                <>
                  {" · "}
                  <span className="font-semibold text-foreground">{overallAccuracy}%</span> overall
                </>
              )}
            </p>
            <Button
              variant="outline"
              className="ml-auto cursor-pointer"
              disabled={runningKey !== null || runAllActive || filtered.length === 0}
              onClick={() => void runAll()}
            >
              <Play className="mr-1 h-4 w-4" />
              {runAllActive ? "Running all…" : "Run all"}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            DB-backed services take ~1 minute each (test database reseeds per run).
          </p>

          <div className="space-y-2">
            {filtered.map((entry) => {
              const result = results[entry.key];
              const isRunning = runningKey === entry.key;
              const elapsed = isRunning && startedAt ? Math.round((now - startedAt) / 1000) : null;
              return (
                <div key={entry.key} className="rounded-lg border border-border p-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{entry.label}</p>
                      <p className="truncate font-mono text-[11px] text-muted-foreground">
                        {entry.service_file}
                        {entry.tester_files.length > 0 && <> · {entry.tester_files.join(", ")}</>}
                      </p>
                    </div>
                    <span
                      className={cn(
                        "inline-flex rounded-full border px-2 py-0.5 text-[0.68rem] font-medium tabular-nums",
                        accuracyTone(result ? result.accuracy : null),
                      )}
                    >
                      {result ? `${result.accuracy}% · ${result.passed}/${result.total}` : "not run"}
                    </span>
                    <Button
                      size="sm"
                      disabled={runningKey !== null || entry.tester_files.length === 0}
                      onClick={() => void runOne(entry)}
                    >
                      {isRunning ? (
                        <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                      ) : (
                        <Play className="mr-1 h-4 w-4" />
                      )}
                      {isRunning ? (elapsed !== null ? `${elapsed}s` : "Running…") : "Run"}
                    </Button>
                  </div>

                  {entry.tester_files.length === 0 && (
                    <p className="mt-1 text-xs text-destructive">No tester registered for this service.</p>
                  )}

                  {result && (
                    <ul className="mt-2 space-y-1 border-t border-border pt-2">
                      {result.tests.map((test, i) => (
                        <li key={`${test.name}-${i}`} className="flex items-start gap-2 text-xs">
                          {test.status === "passed" ? (
                            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
                          ) : test.status === "skipped" ? (
                            <span className="mt-0.5 inline-block h-3.5 w-3.5 shrink-0 text-center text-muted-foreground">–</span>
                          ) : (
                            <X className="mt-0.5 h-3.5 w-3.5 shrink-0 text-destructive" />
                          )}
                          <span className="min-w-0 flex-1">
                            <span className="font-mono">{test.name}</span>
                            {test.message && (
                              <span className="block truncate text-destructive" title={test.message}>
                                {test.message}
                              </span>
                            )}
                          </span>
                          <span className="tabular-nums text-muted-foreground">{test.duration_ms} ms</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
            {filtered.length === 0 && !loadError && (
              <p className="text-sm text-muted-foreground">No services match.</p>
            )}
          </div>
        </CardContent>
      </Card>

      <h2 className="mt-10 font-display text-2xl font-semibold">Real NLP accuracy</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Runs the live pipeline (spaCy + OCR + scoring) over the server-side dataset_v2 files.
        Extraction over all 72 files takes several minutes.
      </p>
      {nlpError && (
        <Card className="mt-4 border-destructive/50 bg-destructive/5">
          <CardContent className="p-4">
            <p className="whitespace-pre-wrap font-mono text-xs text-destructive">{nlpError}</p>
          </CardContent>
        </Card>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card className="border-border/70">
          <CardContent className="space-y-4 p-4">
            <div>
              <p className="text-sm font-semibold">Extraction accuracy</p>
              <p className="text-xs text-muted-foreground">
                Text recall + name/email/phone survival per file format.
              </p>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1">
                <Label htmlFor="extraction-scope">Scope</Label>
                <select
                  id="extraction-scope"
                  className="h-9 rounded-md border border-border bg-background px-2 text-sm"
                  value={extractionScope}
                  onChange={(e) => setExtractionScope(e.target.value)}
                >
                  <option value="primary">Primary 10 files</option>
                  <option value="variants">Variants 62 files</option>
                  <option value="all">All 72 files</option>
                </select>
              </div>
              <Button disabled={extractionRunning} onClick={() => void runExtraction()}>
                {extractionRunning ? (
                  <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                ) : (
                  <Play className="mr-1 h-4 w-4" />
                )}
                {extractionRunning ? "Running (minutes)…" : "Run extraction"}
              </Button>
              {extractionRun && (
                <span className="text-xs tabular-nums text-muted-foreground">
                  {Math.round(extractionRun.duration_ms / 1000)}s
                </span>
              )}
            </div>

            {extraction?.overall && (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {Object.entries(extraction.overall as Record<string, { value: number; count: number }>).map(
                  ([key, stat]) => (
                    <div key={key} className="rounded-lg border border-border p-3 text-center">
                      <p className="text-lg font-semibold tabular-nums">
                        {Math.round(stat.value * 1000) / 10}%
                      </p>
                      <p className="text-xs capitalize text-muted-foreground">
                        {key} · {stat.count} files
                      </p>
                    </div>
                  ),
                )}
              </div>
            )}

            {Array.isArray(extraction?.results) && (
              <ul className="max-h-80 space-y-1 overflow-y-auto pr-1">
                {(extraction.results as any[]).map((r) => (
                  <li key={r.file} className="flex items-center gap-2 text-xs">
                    <span
                      className={cn(
                        "w-14 shrink-0 text-right font-semibold tabular-nums",
                        r.recall >= 0.98 ? "text-success" : "text-destructive",
                      )}
                    >
                      {Math.round(r.recall * 100)}%
                    </span>
                    <span className="min-w-0 flex-1 truncate font-mono">{r.file}</span>
                    <span className="shrink-0 text-muted-foreground">{r.method}</span>
                  </li>
                ))}
              </ul>
            )}
            {Array.isArray(extraction?.failures) && extraction.failures.length > 0 && (
              <p className="text-xs text-destructive">
                {(extraction.failures as any[]).length} extraction failures — see terminal evaluator for details.
              </p>
            )}
          </CardContent>
        </Card>

        <Card className="border-border/70">
          <CardContent className="space-y-4 p-4">
            <div>
              <p className="text-sm font-semibold">Scoring + verification accuracy</p>
              <p className="text-xs text-muted-foreground">
                Strong/weak bands and document verdicts against manifest expectations.
              </p>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1">
                <Label htmlFor="screening-mode">Reference mode</Label>
                <select
                  id="screening-mode"
                  className="h-9 rounded-md border border-border bg-background px-2 text-sm"
                  value={screeningMode}
                  onChange={(e) => setScreeningMode(e.target.value)}
                >
                  <option value="both">Both (bundled + DB)</option>
                  <option value="bundled">Bundled seed only</option>
                  <option value="db">DB reference only</option>
                </select>
              </div>
              <Button disabled={screeningRunning} onClick={() => void runScreening()}>
                {screeningRunning ? (
                  <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                ) : (
                  <Play className="mr-1 h-4 w-4" />
                )}
                {screeningRunning ? "Running (minutes)…" : "Run scoring"}
              </Button>
              {screeningRun && (
                <span className="text-xs tabular-nums text-muted-foreground">
                  {Math.round(screeningRun.duration_ms / 1000)}s
                </span>
              )}
            </div>

            {screening?.modes &&
              Object.values(screening.modes as Record<string, any>).map((modeResult: any) => (
                <div key={modeResult.mode} className="space-y-2">
                  <p className="flex items-center gap-2 text-sm font-medium">
                    {modeResult.mode}
                    <span
                      className={cn(
                        "inline-flex rounded-full border px-2 py-0.5 text-[0.68rem] font-medium",
                        modeResult.pass
                          ? "border-success/40 bg-success/10 text-success"
                          : "border-destructive/40 bg-destructive/10 text-destructive",
                      )}
                    >
                      {modeResult.pass ? "PASS" : "FAIL"}
                    </span>
                  </p>
                  <ul className="space-y-1">
                    {(modeResult.resumes as any[]).map((r) => (
                      <li key={r.file} className="flex items-center gap-2 text-xs">
                        <span className="w-12 shrink-0 text-right font-semibold tabular-nums">
                          {r.match_score ?? "—"}
                        </span>
                        <span className="min-w-0 flex-1 truncate font-mono">{r.file}</span>
                        <span className="shrink-0 text-muted-foreground">
                          {r.screening_status ?? r.error ?? ""}
                        </span>
                      </li>
                    ))}
                    {(modeResult.documents as any[]).map((d) => (
                      <li key={d.file} className="flex items-center gap-2 text-xs">
                        <span className="w-12 shrink-0 text-right font-semibold">
                          {d.verification_status === "VERIFIED" ? "✓" : d.verification_status === "DISCREPANCY_FOUND" ? "✗" : "?"}
                        </span>
                        <span className="min-w-0 flex-1 truncate font-mono">{d.file}</span>
                        <span className="shrink-0 text-muted-foreground">
                          expected {d.expected_verdict}
                        </span>
                      </li>
                    ))}
                  </ul>
                  {(modeResult.failures as string[]).map((f) => (
                    <p key={f} className="text-xs text-destructive">
                      {f}
                    </p>
                  ))}
                </div>
              ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
