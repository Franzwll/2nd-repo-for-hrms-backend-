/**
 * AI-powered question generator for assessment banks.
 * The backend drafts questions from the position's latest job post, so the UI
 * only chooses how many questions to generate. Drafts are saved by the parent.
 */

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Sparkles } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";

interface AssessmentQuestionGeneratorProps {
  onGenerate: (params: { count: number }) => Promise<void>;
  onCancel: () => void;
  isGenerating?: boolean;
}

export function AssessmentQuestionGenerator({
  onGenerate,
  onCancel,
  isGenerating = false,
}: AssessmentQuestionGeneratorProps) {
  const [totalQuestions, setTotalQuestions] = useState(10);

  const handleGenerate = async () => {
    await onGenerate({ count: totalQuestions });
  };

  const canGenerate = totalQuestions >= 5 && totalQuestions <= 20;

  return (
    <div className="space-y-4">
      <Alert>
        <Sparkles className="h-4 w-4" />
        <AlertDescription className="text-xs">
          Generate assessment questions from this position's latest job post. Questions are
          saved to the position's bank, where you can edit or deactivate them.
        </AlertDescription>
      </Alert>

      <div className="space-y-1">
        <Label className="text-xs">Number of Questions</Label>
        <Input
          type="number"
          min={5}
          max={20}
          value={totalQuestions}
          onChange={(e) => setTotalQuestions(parseInt(e.target.value) || 10)}
          className="text-xs"
        />
        <p className="text-[10px] text-muted-foreground">
          Between 5 and 20 questions per generation
        </p>
      </div>

      <div className="pt-2 border-t border-border/50">
        <div className="flex items-center gap-2 text-xs text-muted-foreground mb-3">
          <span>Generating:</span>
          <Badge variant="secondary" className="text-xs">
            {totalQuestions} questions
          </Badge>
        </div>

        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            disabled={isGenerating}
            className="flex-1"
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={handleGenerate}
            disabled={!canGenerate || isGenerating}
            className="flex-1"
          >
            {isGenerating ? (
              <>Generating...</>
            ) : (
              <>
                <Sparkles className="h-4 w-4 mr-2" />
                Generate Questions
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
