/**
 * Form component for creating or editing a single assessment question.
 * Mirrors the position question bank shape: title, category, scenario,
 * exactly four options, and a zero-based correct index.
 */

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import type { AssessmentQuestionInput } from "@/lib/api";

export type QuestionFormData = AssessmentQuestionInput;

interface AssessmentQuestionFormProps {
  initialData?: Partial<QuestionFormData>;
  onSubmit: (data: QuestionFormData) => void | Promise<void>;
  onCancel: () => void;
  submitLabel?: string;
  isSubmitting?: boolean;
}

export function AssessmentQuestionForm({
  initialData,
  onSubmit,
  onCancel,
  submitLabel = "Save Question",
  isSubmitting = false,
}: AssessmentQuestionFormProps) {
  const [formData, setFormData] = useState<QuestionFormData>({
    title: initialData?.title || "",
    category: initialData?.category || "Role Knowledge",
    scenario: initialData?.scenario || "",
    options:
      initialData?.options?.length === 4 ? [...initialData.options] : ["", "", "", ""],
    correct_index: initialData?.correct_index ?? 0,
    points: Number(initialData?.points ?? 20),
    is_active: initialData?.is_active !== undefined ? initialData.is_active : true,
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit({
      ...formData,
      category: formData.category?.trim() || "Role Knowledge",
      scenario: formData.scenario?.trim() ? formData.scenario : null,
    });
  };

  const updateOption = (index: number, value: string) => {
    const newOptions = [...formData.options];
    newOptions[index] = value;
    setFormData((prev) => ({ ...prev, options: newOptions }));
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1">
        <Label className="text-xs">Question Title</Label>
        <Textarea
          value={formData.title}
          onChange={(e) => setFormData((prev) => ({ ...prev, title: e.target.value }))}
          className="text-xs min-h-[80px]"
          placeholder="Short label describing what the question tests..."
          required
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <Label className="text-xs">Category</Label>
          <Input
            value={formData.category || ""}
            onChange={(e) => setFormData((prev) => ({ ...prev, category: e.target.value }))}
            className="text-xs"
            placeholder="e.g. Guest Service"
          />
        </div>

        <div className="space-y-1">
          <Label className="text-xs">Points</Label>
          <Input
            type="number"
            min={0}
            max={100}
            step={0.5}
            value={formData.points ?? 20}
            onChange={(e) =>
              setFormData((prev) => ({ ...prev, points: Number(e.target.value) || 0 }))
            }
            className="text-xs"
          />
        </div>

        <div className="flex items-end gap-2 pb-1">
          <Label className="text-xs">Active</Label>
          <Switch
            checked={formData.is_active ?? true}
            onCheckedChange={(v) => setFormData((prev) => ({ ...prev, is_active: v }))}
          />
        </div>
      </div>

      <div className="space-y-1">
        <Label className="text-xs">Scenario</Label>
        <Textarea
          value={formData.scenario || ""}
          onChange={(e) => setFormData((prev) => ({ ...prev, scenario: e.target.value }))}
          className="text-xs min-h-[80px]"
          placeholder="Workplace situation the applicant would face..."
        />
      </div>

      <div className="space-y-2 pt-2 border-t border-border/50">
        <Label className="text-xs font-semibold">Answer Options</Label>
        <div className="space-y-2">
          {formData.options.map((option, index) => (
            <div key={index} className="flex items-center gap-2">
              <span className="w-5 text-xs text-muted-foreground">{index + 1}.</span>
              <Input
                value={option}
                onChange={(e) => updateOption(index, e.target.value)}
                className="text-xs flex-1"
                placeholder={`Option ${index + 1}`}
                required
              />
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-1">
        <Label className="text-xs">Correct Answer</Label>
        <Select
          value={String(formData.correct_index)}
          onValueChange={(v) =>
            setFormData((prev) => ({ ...prev, correct_index: Number(v) }))
          }
        >
          <SelectTrigger className="text-xs">
            <SelectValue placeholder="Select correct option" />
          </SelectTrigger>
          <SelectContent>
            {formData.options.map((option, index) => (
              <SelectItem key={index} value={String(index)}>
                Option {index + 1}
                {option.trim() ? `: ${option}` : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex justify-end gap-2 pt-2 border-t border-border/50">
        <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Saving..." : submitLabel}
        </Button>
      </div>
    </form>
  );
}
