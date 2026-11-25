/**
 * Form component for creating or editing a single assessment question.
 */

import { useState, useEffect } from "react";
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
import { X, Plus } from "lucide-react";
import type { QuestionType, QuestionCategory, QuestionDifficulty } from "@/lib/api";

export interface QuestionFormData {
  question_text: string;
  question_type: QuestionType;
  options: string[];
  correct_answer: string;
  category: QuestionCategory;
  difficulty: QuestionDifficulty;
  is_active: boolean;
}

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
    question_text: initialData?.question_text || "",
    question_type: initialData?.question_type || "multiple_choice",
    options: initialData?.options || ["", "", "", ""],
    correct_answer: initialData?.correct_answer || "",
    category: initialData?.category || "technical",
    difficulty: initialData?.difficulty || "medium",
    is_active: initialData?.is_active !== undefined ? initialData.is_active : true,
  });

  // Update options array when question type changes
  useEffect(() => {
    if (formData.question_type === "multiple_choice" && formData.options.length < 2) {
      setFormData((prev) => ({ ...prev, options: ["", "", "", ""] }));
    } else if (formData.question_type === "true_false") {
      setFormData((prev) => ({ ...prev, options: ["True", "False"] }));
    } else if (formData.question_type === "identification") {
      setFormData((prev) => ({ ...prev, options: [] }));
    }
  }, [formData.question_type]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    // Filter out empty options for multiple choice
    const cleanedData = {
      ...formData,
      options:
        formData.question_type === "multiple_choice"
          ? formData.options.filter((opt) => opt.trim() !== "")
          : formData.question_type === "true_false"
            ? ["True", "False"]
            : [],
    };

    onSubmit(cleanedData);
  };

  const updateOption = (index: number, value: string) => {
    const newOptions = [...formData.options];
    newOptions[index] = value;
    setFormData((prev) => ({ ...prev, options: newOptions }));
  };

  const addOption = () => {
    if (formData.options.length < 6) {
      setFormData((prev) => ({ ...prev, options: [...prev.options, ""] }));
    }
  };

  const removeOption = (index: number) => {
    if (formData.options.length > 2) {
      const newOptions = formData.options.filter((_, i) => i !== index);
      setFormData((prev) => ({ ...prev, options: newOptions }));
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1">
        <Label className="text-xs">Question Text</Label>
        <Textarea
          value={formData.question_text}
          onChange={(e) =>
            setFormData((prev) => ({ ...prev, question_text: e.target.value }))
          }
          className="text-xs min-h-[100px]"
          placeholder="Enter the question..."
          required
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label className="text-xs">Question Type</Label>
          <Select
            value={formData.question_type}
            onValueChange={(v: QuestionType) =>
              setFormData((prev) => ({ ...prev, question_type: v }))
            }
          >
            <SelectTrigger className="text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="multiple_choice">Multiple Choice</SelectItem>
              <SelectItem value="true_false">True/False</SelectItem>
              <SelectItem value="identification">Identification</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <Label className="text-xs">Category</Label>
          <Select
            value={formData.category}
            onValueChange={(v: QuestionCategory) =>
              setFormData((prev) => ({ ...prev, category: v }))
            }
          >
            <SelectTrigger className="text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="technical">Technical</SelectItem>
              <SelectItem value="behavioral">Behavioral</SelectItem>
              <SelectItem value="situational">Situational</SelectItem>
              <SelectItem value="general">General</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-1">
        <Label className="text-xs">Difficulty</Label>
        <Select
          value={formData.difficulty}
          onValueChange={(v: QuestionDifficulty) =>
            setFormData((prev) => ({ ...prev, difficulty: v }))
          }
        >
          <SelectTrigger className="text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="easy">Easy</SelectItem>
            <SelectItem value="medium">Medium</SelectItem>
            <SelectItem value="hard">Hard</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Options section - only show for multiple choice and true/false */}
      {formData.question_type !== "identification" && (
        <div className="space-y-2 pt-2 border-t border-border/50">
          <Label className="text-xs font-semibold">Answer Options</Label>
          <div className="space-y-2">
            {formData.options.map((option, index) => (
              <div key={index} className="flex items-center gap-2">
                <Input
                  value={option}
                  onChange={(e) => updateOption(index, e.target.value)}
                  className="text-xs flex-1"
                  placeholder={`Option ${index + 1}`}
                  required={formData.question_type !== "identification"}
                  disabled={formData.question_type === "true_false"}
                />
                {formData.question_type === "multiple_choice" &&
                  formData.options.length > 2 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => removeOption(index)}
                      className="h-8 w-8 p-0"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  )}
              </div>
            ))}
          </div>
          {formData.question_type === "multiple_choice" &&
            formData.options.length < 6 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addOption}
                className="text-xs"
              >
                <Plus className="h-3 w-3 mr-1" />
                Add Option
              </Button>
            )}
        </div>
      )}

      <div className="space-y-1">
        <Label className="text-xs">Correct Answer</Label>
        {formData.question_type === "multiple_choice" ? (
          <Select
            value={formData.correct_answer}
            onValueChange={(v) =>
              setFormData((prev) => ({ ...prev, correct_answer: v }))
            }
          >
            <SelectTrigger className="text-xs">
              <SelectValue placeholder="Select correct answer" />
            </SelectTrigger>
            <SelectContent>
              {formData.options
                .filter((opt) => opt.trim() !== "")
                .map((option, idx) => (
                  <SelectItem key={idx} value={option}>
                    {option}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        ) : formData.question_type === "true_false" ? (
          <Select
            value={formData.correct_answer}
            onValueChange={(v) =>
              setFormData((prev) => ({ ...prev, correct_answer: v }))
            }
          >
            <SelectTrigger className="text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="True">True</SelectItem>
              <SelectItem value="False">False</SelectItem>
            </SelectContent>
          </Select>
        ) : (
          <Input
            value={formData.correct_answer}
            onChange={(e) =>
              setFormData((prev) => ({ ...prev, correct_answer: e.target.value }))
            }
            className="text-xs"
            placeholder="Enter the correct answer"
            required
          />
        )}
      </div>

      <div className="flex items-center justify-between pt-2 border-t border-border/50">
        <div className="flex items-center gap-2">
          <Label className="text-xs">Active</Label>
          <Switch
            checked={formData.is_active}
            onCheckedChange={(v) =>
              setFormData((prev) => ({ ...prev, is_active: v }))
            }
          />
        </div>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Saving..." : submitLabel}
          </Button>
        </div>
      </div>
    </form>
  );
}
