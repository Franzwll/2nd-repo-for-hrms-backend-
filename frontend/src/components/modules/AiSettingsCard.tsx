import { useEffect, useState } from "react";
import { RefreshCw, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { settingsApi, type AiFeatureKey, type AiFeatureUsage, type AiModelUsage } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

// One plain sentence per feature: what it is, where users see it.
const FEATURES: { key: AiFeatureKey; name: string; help: string }[] = [
  { key: "landing_chatbot", name: "Landing page chatbot", help: "Chat on the public careers page for applicants." },
  { key: "ess_chatbot", name: "ESS chatbot", help: "Chat inside the employee portal." },
  { key: "job_post", name: "Generate with AI (job post)", help: "AI draft button in the Job Post Builder." },
  { key: "assessment_questions", name: "AI question generator", help: "AI questions for position assessments." },
];

type Draft = Record<AiFeatureKey, { enabled: boolean; daily_limit: number }>;

const byKey = (list: AiFeatureUsage[]) =>
  Object.fromEntries(list.map((f) => [f.key, f])) as Record<AiFeatureKey, AiFeatureUsage>;

export function AiSettingsCard() {
  const [usage, setUsage] = useState<Record<AiFeatureKey, AiFeatureUsage> | null>(null);
  const [models, setModels] = useState<AiModelUsage[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saved, setSaved] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = (await settingsApi.getAiUsage()).data;
      const list = data.features;
      setModels(data.models ?? []);
      const next = Object.fromEntries(
        list.map((f) => [f.key, { enabled: f.enabled, daily_limit: f.daily_limit }]),
      ) as Draft;
      setUsage(byKey(list));
      setDraft(next);
      setSaved(JSON.stringify(next));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load AI settings.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const dirty = draft !== null && saved !== "" && JSON.stringify(draft) !== saved;

  const save = async () => {
    if (!draft || saving) return;
    setSaving(true);
    try {
      await settingsApi.upsert("ai", draft);
      setSaved(JSON.stringify(draft));
      toast.success("AI settings saved.");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save AI settings.");
    } finally {
      setSaving(false);
    }
  };

  const edit = (key: AiFeatureKey, patch: Partial<Draft[AiFeatureKey]>) =>
    setDraft((d) => (d ? { ...d, [key]: { ...d[key], ...patch } } : d));

  return (
    <Card className="h-full rounded-xl border-border/60 bg-card shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      <CardContent className="flex h-full flex-col p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-display text-base font-bold">
              <Sparkles className="h-4.5 w-4.5 text-primary" /> AI Features
            </h2>
          </div>
          <Button variant="ghost" size="sm" className="h-8 shrink-0 text-xs" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={cn("mr-1.5 h-3.5 w-3.5", loading && "animate-spin")} />
            Refresh
          </Button>
        </div>

        {loading && !usage && <p className="mt-4 text-sm text-muted-foreground">Loading…</p>}
        {error && <p className="mt-4 text-sm text-destructive">{error}</p>}

        {usage && draft && (
          <>
            {models.length > 0 && (
              <div className="mt-3 rounded-lg border border-border/60 bg-muted/20 px-3.5 py-2.5">
                <p className="text-xs font-medium text-muted-foreground">Model usage today</p>
                <ul className="mt-1.5 space-y-1">
                  {models.map((m) => (
                    <li key={`${m.provider ?? ""}|${m.model}`} className="flex flex-wrap items-baseline justify-between gap-x-3 text-xs">
                      <span className="font-mono">
                        {m.provider ? `${m.provider} · ` : ""}
                        {m.model}
                      </span>
                      <span className="text-muted-foreground">
                        {m.calls_today.toLocaleString()} calls
                        {m.tokens_today > 0 ? ` · ${m.tokens_today.toLocaleString()} tokens` : ""}
                        {m.failures_today > 0 ? ` · ${m.failures_today} failed` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="mt-3 divide-y divide-border/60">
              {FEATURES.map(({ key, name, help }) => {
                const f = usage[key];
                const d = draft[key];
                return (
                  <div key={key} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                    <div className="min-w-44 flex-1">
                      <p className="text-sm font-medium">{name}</p>
                      <p className="text-xs text-muted-foreground">{help}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {f.used_today} used today
                        {f.failures_today > 0 ? ` · ${f.failures_today} failed` : ""}
                        {!f.configured ? " · Not set up on server" : ""}
                        {f.blocked === "daily_limit" ? " · Limit reached" : ""}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <Label htmlFor={`ai-limit-${key}`} className="text-xs text-muted-foreground">
                        Daily limit
                      </Label>
                      <Input
                        id={`ai-limit-${key}`}
                        type="number"
                        min={0}
                        className="h-8 w-20 text-right"
                        value={d.daily_limit}
                        disabled={!d.enabled}
                        onChange={(e) =>
                          edit(key, { daily_limit: Math.max(0, Math.floor(Number(e.target.value) || 0)) })
                        }
                      />
                      <span className="w-14 text-[11px] text-muted-foreground">0 = no limit</span>
                    </div>

                    <Switch
                      checked={d.enabled}
                      onCheckedChange={(v) => edit(key, { enabled: v })}
                      aria-label={name}
                    />
                  </div>
                );
              })}
            </div>

            <div className="mt-auto flex items-center justify-end gap-2 border-t border-border/60 pt-3">
              {dirty && <span className="mr-auto text-xs text-muted-foreground">Unsaved changes</span>}
              <Button size="sm" disabled={!dirty || saving} onClick={() => void save()}>
                {saving ? "Saving…" : "Save changes"}
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
