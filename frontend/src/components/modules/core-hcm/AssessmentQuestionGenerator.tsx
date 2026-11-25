/**
 * AI-powered question generator for assessment banks.
 * Uses job post or job description to generate questions via backend OpenAI integration.
 */

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Sparkles, AlertCircle } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import type { QuestionCategory, QuestionDifficulty } from "@/lib/api";

interface JobPost {
  job_post_id: number;
  title: string;
  department?: string;
  description?: string;
}

interface AssessmentQuestionGeneratorProps {
  positionId: number;
  positionTitle: string;
  jobPosts: JobPost[];
  onGenerate: (params: {
    job_post_id?: number | undefined;
    job_description?: string | undefined;
    categories: QuestionCategory[];
    difficulties: QuestionDifficulty[];
    total_questions: number;
  }) => Promise<void>;
  onCancel: () => void;
  isGenerating?: boolean;
}

export function AssessmentQuestionGenerator({
  positionId,
  positionTitle,
  jobPosts,
  onGenerate,
  onCancel,
  isGenerating = false,
}: AssessmentQuestionGeneratorProps) {
  const [sourceType, setSourceType] = useState<"job_post" | "custom">("job_post");
  const [selectedJobPostId, setSelectedJobPostId] = useState<number | undefined>(
    jobPosts[0]?.job_post_id
  );
  const [customDescription, setCustomDescription] = useState("");
  const [totalQuestions, setTotalQuestions] = useState(10);
  
  // Category selections
  const [includeTechnical, setIncludeTechnical] = useState(true);
  const [includeBehavioral, setIncludeBehavioral] = useState(true);
  const [includeSituational, setIncludeSituational] = useState(true);
  const [includeGeneral, setIncludeGeneral] = useState(false);
  
  // Difficulty selections
  const [includeEasy, setIncludeEasy] = useState(true);
  const [includeMedium, setIncludeMedium] = useState(true);
  const [includeHard, setIncludeHard] = useState(false);

  const handleGenerate = async () => {
    const categories: QuestionCategory[] = [];
    if (includeTechnical) categories.push("technical");
    if (includeBehavioral) categories.push("behavioral");
    if (includeSituational) categories.push("situational");
    if (includeGeneral) categories.push("general");

    const difficulties: QuestionDifficulty[] = [];
    if (includeEasy) difficulties.push("easy");
    if (includeMedium) difficulties.push("medium");
    if (includeHard) difficulties.push("hard");

    if (categories.length === 0 || difficulties.length === 0) {
      return;
    }

    await onGenerate({
      job_post_id: sourceType === "job_post" ? selectedJobPostId : undefined,
      job_description: sourceType === "custom" ? customDescription : undefined,
      categories,
      difficulties,
      total_questions: totalQuestions,
    });
  };

  const selectedCategories = [
    includeTechnical && "Technical",
    includeBehavioral && "Behavioral",
    includeSituational && "Situational",
    includeGeneral && "General",
  ].filter(Boolean);

  const selectedDifficulties = [
    includeEasy && "Easy",
    includeMedium && "Medium",
    includeHard && "Hard",
  ].filter(Boolean);

  const canGenerate =
    selectedCategories.length > 0 &&
    selectedDifficulties.length > 0 &&
    totalQuestions > 0 &&
    totalQuestions <= 50 &&
    (sourceType === "job_post" ? selectedJobPostId : customDescription.trim().length > 0);

  return (
    <div className="space-y-4">
      <Alert>
        <Sparkles className="h-4 w-4" />
        <AlertDescription className="text-xs">
          Generate assessment questions using AI based on job post requirements or custom job
          description. Questions are automatically saved to the position's question bank.
        </AlertDescription>
      </Alert>

      <div className="space-y-1">
        <Label className="text-xs">Source</Label>
        <Select
          value={sourceType}
          onValueChange={(v: "job_post" | "custom") => setSourceType(v)}
        >
          <SelectTrigger className="text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="job_post">From Job Post</SelectItem>
            <SelectItem value="custom">Custom Job Description</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {sourceType === "job_post" ? (
        <div className="space-y-1">
          <Label className="text-xs">Select Job Post</Label>
          {jobPosts.length > 0 ? (
            <Select
              value={selectedJobPostId?.toString() ?? ""}
              onValueChange={(v) => setSelectedJobPostId(parseInt(v))}
            >
              <SelectTrigger className="text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {jobPosts.map((post) => (
                  <SelectItem key={post.job_post_id} value={post.job_post_id.toString()}>
                    {post.title} {post.department && `(${post.department})`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription className="text-xs">
                No job posts found for this position. Create a job post first or use custom
                description.
              </AlertDescription>
            </Alert>
          )}
        </div>
      ) : (
        <div className="space-y-1">
          <Label className="text-xs">Job Description</Label>
          <Textarea
            value={customDescription}
            onChange={(e) => setCustomDescription(e.target.value)}
            className="text-xs min-h-[120px]"
            placeholder="Enter job description, requirements, and responsibilities..."
          />
          <p className="text-[10px] text-muted-foreground">
            Provide details about the role to help AI generate relevant questions.
          </p>
        </div>
      )}

      <div className="space-y-1">
        <Label className="text-xs">Number of Questions</Label>
        <Input
          type="number"
          min={1}
          max={50}
          value={totalQuestions}
          onChange={(e) => setTotalQuestions(parseInt(e.target.value) || 10)}
          className="text-xs"
        />
        <p className="text-[10px] text-muted-foreground">Maximum 50 questions per generation</p>
      </div>

      <div className="space-y-2 pt-2 border-t border-border/50">
        <Label className="text-xs font-semibold">Question Categories</Label>
        <div className="grid grid-cols-2 gap-2">
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={includeTechnical}
              onChange={(e) => setIncludeTechnical(e.target.checked)}
              className="rounded"
            />
            Technical
          </label>
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={includeBehavioral}
              onChange={(e) => setIncludeBehavioral(e.target.checked)}
              className="rounded"
            />
            Behavioral
          </label>
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={includeSituational}
              onChange={(e) => setIncludeSituational(e.target.checked)}
              className="rounded"
            />
            Situational
          </label>
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={includeGeneral}
              onChange={(e) => setIncludeGeneral(e.target.checked)}
              className="rounded"
            />
            General
          </label>
        </div>
      </div>

      <div className="space-y-2 pt-2 border-t border-border/50">
        <Label className="text-xs font-semibold">Difficulty Levels</Label>
        <div className="grid grid-cols-3 gap-2">
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={includeEasy}
              onChange={(e) => setIncludeEasy(e.target.checked)}
              className="rounded"
            />
            Easy
          </label>
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={includeMedium}
              onChange={(e) => setIncludeMedium(e.target.checked)}
              className="rounded"
            />
            Medium
          </label>
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={includeHard}
              onChange={(e) => setIncludeHard(e.target.checked)}
              className="rounded"
            />
            Hard
          </label>
        </div>
      </div>

      <div className="pt-2 border-t border-border/50">
        <div className="flex items-center gap-2 text-xs text-muted-foreground mb-3">
          <span>Generating:</span>
          <Badge variant="secondary" className="text-xs">
            {totalQuestions} questions
          </Badge>
          {selectedCategories.length > 0 && (
            <>
              <span>•</span>
              {selectedCategories.map((cat, idx) => (
                <Badge key={idx} variant="outline" className="text-xs">
                  {cat}
                </Badge>
              ))}
            </>
          )}
          {selectedDifficulties.length > 0 && (
            <>
              <span>•</span>
              {selectedDifficulties.map((diff, idx) => (
                <Badge key={idx} variant="outline" className="text-xs">
                  {diff}
                </Badge>
              ))}
            </>
          )}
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
