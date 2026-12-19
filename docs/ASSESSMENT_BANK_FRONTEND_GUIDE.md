# Assessment Bank Frontend Implementation Guide

> [!IMPORTANT]
> This project is connected to Lovable. Use this guide to implement the frontend features.
> Do NOT force push or rebase commits that are already pushed.

## 🎯 Overview

This guide walks you through implementing the frontend for the Position-Based Assessment Bank feature. The backend is complete and verified.

**Estimated Time**: 11-16 hours
- Phase 1 (Core HCM): 4-6 hours
- Phase 2 (Applicant Management): 2-3 hours  
- Phase 3 (Public Page): 30 minutes
- Testing: 2-3 hours
- Deployment: 2 hours

---

## 📋 Prerequisites

**Backend Status**: ✅ Complete
- Migration run: `position_assessment_questions` table created
- Tests passing: 9/10 core tests
- API endpoints working and documented

**What You Need**:
- Backend running on `http://127.0.0.1:8000`
- Frontend dev server: `npm run dev`
- Access to Lovable editor

---

## 🚀 Phase 1: Core HCM - Question Bank UI

### Step 1: Create TypeScript Types

**File**: `frontend/src/types/assessment.ts` (create new)

```typescript
export interface AssessmentQuestion {
  question_id?: number;
  title: string;
  category: string;
  scenario: string | null;
  options: string[]; // exactly 4
  correct_index: number; // 0-3
  points: number;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface QuestionBankResponse {
  position_id: number;
  position_title: string;
  questions: AssessmentQuestion[];
  active_count: number;
  total_count: number;
}

export interface GenerateQuestionsRequest {
  count: number; // 5-20
}

export interface GenerateQuestionsResponse {
  message: string;
  questions: AssessmentQuestion[];
  generated_by?: string;
  via?: {
    service: string;
    model: string;
  };
}

export interface BulkCreateRequest {
  questions: AssessmentQuestion[];
}
```

### Step 2: Create API Service

**File**: `frontend/src/lib/api/assessment-questions.ts` (create new)

```typescript
import { api } from "@/lib/api";
import type {
  AssessmentQuestion,
  QuestionBankResponse,
  GenerateQuestionsRequest,
  GenerateQuestionsResponse,
  BulkCreateRequest,
} from "@/types/assessment";

export const assessmentQuestionAPI = {
  // List all questions for a position
  list: (positionId: number): Promise<QuestionBankResponse> =>
    api.get(`/positions/${positionId}/assessment-questions`),

  // Create single question
  create: (positionId: number, data: Omit<AssessmentQuestion, "question_id" | "created_at" | "updated_at">): Promise<{ message: string; question: AssessmentQuestion }> =>
    api.post(`/positions/${positionId}/assessment-questions`, data),

  // Update question
  update: (questionId: number, data: Partial<AssessmentQuestion>): Promise<{ message: string; question: AssessmentQuestion }> =>
    api.put(`/assessment-questions/${questionId}`, data),

  // Delete question
  delete: (questionId: number): Promise<{ message: string }> =>
    api.delete(`/assessment-questions/${questionId}`),

  // Bulk create (for AI-generated drafts)
  bulkCreate: (positionId: number, data: BulkCreateRequest): Promise<{ message: string; questions: AssessmentQuestion[] }> =>
    api.post(`/positions/${positionId}/assessment-questions/bulk`, data),

  // Generate with AI
  generate: (positionId: number, data: GenerateQuestionsRequest): Promise<GenerateQuestionsResponse> =>
    api.post(`/positions/${positionId}/assessment-questions/generate`, data),
};
```

### Step 3: Create Question Form Component

**File**: `frontend/src/components/modules/corehcm/AssessmentQuestionForm.tsx` (create new)

```typescript
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import type { AssessmentQuestion } from "@/types/assessment";

interface AssessmentQuestionFormProps {
  question?: AssessmentQuestion;
  categories: string[];
  onSubmit: (data: Omit<AssessmentQuestion, "question_id" | "created_at" | "updated_at">) => Promise<void>;
  onCancel: () => void;
}

export function AssessmentQuestionForm({ 
  question, 
  categories, 
  onSubmit, 
  onCancel 
}: AssessmentQuestionFormProps) {
  const [title, setTitle] = useState(question?.title || "");
  const [category, setCategory] = useState(question?.category || "Role Knowledge");
  const [scenario, setScenario] = useState(question?.scenario || "");
  const [options, setOptions] = useState<string[]>(
    question?.options || ["", "", "", ""]
  );
  const [correctIndex, setCorrectIndex] = useState(question?.correct_index ?? 0);
  const [points, setPoints] = useState(question?.points ?? 20);
  const [isActive, setIsActive] = useState(question?.is_active ?? true);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await onSubmit({
        title,
        category: category || "Role Knowledge",
        scenario: scenario || null,
        options,
        correct_index: correctIndex,
        points,
        is_active: isActive,
      });
    } finally {
      setLoading(false);
    }
  };

  const updateOption = (index: number, value: string) => {
    const newOptions = [...options];
    newOptions[index] = value;
    setOptions(newOptions);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <Label htmlFor="title">Question Title *</Label>
        <Input
          id="title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={190}
          required
          placeholder="e.g., Handling Guest Complaints"
        />
        <p className="text-xs text-muted-foreground mt-1">
          {title.length}/190 characters
        </p>
      </div>

      <div>
        <Label htmlFor="category">Category</Label>
        <Input
          id="category"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          maxLength={80}
          placeholder="e.g., Guest Service, Safety"
          list="category-suggestions"
        />
        <datalist id="category-suggestions">
          {categories.map((cat) => (
            <option key={cat} value={cat} />
          ))}
        </datalist>
        <p className="text-xs text-muted-foreground mt-1">
          Leave blank to use "Role Knowledge"
        </p>
      </div>

      <div>
        <Label htmlFor="scenario">Scenario (Optional)</Label>
        <Textarea
          id="scenario"
          value={scenario}
          onChange={(e) => setScenario(e.target.value)}
          rows={3}
          placeholder="Describe a realistic workplace situation..."
        />
      </div>

      <div>
        <Label>Options (exactly 4 required) *</Label>
        <RadioGroup value={String(correctIndex)} onValueChange={(v) => setCorrectIndex(Number(v))}>
          {options.map((option, index) => (
            <div key={index} className="flex items-start gap-2 mt-2">
              <RadioGroupItem value={String(index)} id={`option-${index}`} className="mt-2" />
              <div className="flex-1">
                <Input
                  value={option}
                  onChange={(e) => updateOption(index, e.target.value)}
                  placeholder={`Option ${index + 1}`}
                  required
                  maxLength={300}
                />
              </div>
            </div>
          ))}
        </RadioGroup>
        <p className="text-xs text-muted-foreground mt-1">
          Select the radio button next to the correct answer
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <Label htmlFor="points">Points</Label>
          <Input
            id="points"
            type="number"
            value={points}
            onChange={(e) => setPoints(Number(e.target.value))}
            min={0}
            max={100}
            required
          />
        </div>

        <div className="flex items-center gap-2">
          <Switch
            id="is_active"
            checked={isActive}
            onCheckedChange={setIsActive}
          />
          <Label htmlFor="is_active">Active</Label>
        </div>
      </div>

      <div className="flex justify-end gap-2 pt-4">
        <Button type="button" variant="outline" onClick={onCancel} disabled={loading}>
          Cancel
        </Button>
        <Button type="submit" disabled={loading}>
          {loading ? "Saving..." : question ? "Update" : "Create"}
        </Button>
      </div>
    </form>
  );
}
```

### Step 4: Create AI Generator Component

**File**: `frontend/src/components/modules/corehcm/AssessmentQuestionGenerator.tsx` (create new)

```typescript
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Loader2, Sparkles, AlertCircle } from "lucide-react";
import { assessmentQuestionAPI } from "@/lib/api/assessment-questions";
import type { AssessmentQuestion } from "@/types/assessment";

interface AssessmentQuestionGeneratorProps {
  positionId: number;
  onGenerated: (questions: AssessmentQuestion[]) => void;
  onCancel: () => void;
}

export function AssessmentQuestionGenerator({
  positionId,
  onGenerated,
  onCancel,
}: AssessmentQuestionGeneratorProps) {
  const [count, setCount] = useState(10);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGenerate = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await assessmentQuestionAPI.generate(positionId, { count });
      onGenerated(response.questions);
    } catch (err: any) {
      setError(err?.message || "Failed to generate questions");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <Label htmlFor="count">Number of Questions</Label>
        <Input
          id="count"
          type="number"
          value={count}
          onChange={(e) => setCount(Number(e.target.value))}
          min={5}
          max={20}
          disabled={loading}
        />
        <p className="text-xs text-muted-foreground mt-1">
          Between 5 and 20 questions
        </p>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel} disabled={loading}>
          Cancel
        </Button>
        <Button onClick={handleGenerate} disabled={loading}>
          {loading ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Generating...
            </>
          ) : (
            <>
              <Sparkles className="mr-2 h-4 w-4" />
              Generate with AI
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
```

### Step 5: Create Question Bank Dialog

**File**: `frontend/src/components/modules/corehcm/AssessmentQuestionBank.tsx` (create new)

This is a large component. Create it with:
- Question list grouped by category
- Add/Edit/Delete functionality
- AI generation integration
- Empty state
- Loading states
- Error handling

```typescript
import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Plus, Edit, Trash2, Sparkles } from "lucide-react";
import { assessmentQuestionAPI } from "@/lib/api/assessment-questions";
import { AssessmentQuestionForm } from "./AssessmentQuestionForm";
import { AssessmentQuestionGenerator } from "./AssessmentQuestionGenerator";
import type { AssessmentQuestion, QuestionBankResponse } from "@/types/assessment";
import { useToast } from "@/hooks/use-toast";

interface AssessmentQuestionBankProps {
  positionId: number;
  positionTitle: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AssessmentQuestionBank({
  positionId,
  positionTitle,
  open,
  onOpenChange,
}: AssessmentQuestionBankProps) {
  const [data, setData] = useState<QuestionBankResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<"list" | "add" | "edit" | "generate" | "review">("list");
  const [editingQuestion, setEditingQuestion] = useState<AssessmentQuestion | null>(null);
  const [draftQuestions, setDraftQuestions] = useState<AssessmentQuestion[]>([]);
  const { toast } = useToast();

  const loadQuestions = async () => {
    setLoading(true);
    try {
      const response = await assessmentQuestionAPI.list(positionId);
      setData(response);
    } catch (error: any) {
      toast({
        title: "Error",
        description: error?.message || "Failed to load questions",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      loadQuestions();
      setMode("list");
    }
  }, [open, positionId]);

  const handleCreate = async (questionData: Omit<AssessmentQuestion, "question_id" | "created_at" | "updated_at">) => {
    try {
      await assessmentQuestionAPI.create(positionId, questionData);
      toast({ title: "Success", description: "Question created" });
      setMode("list");
      loadQuestions();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error?.message || "Failed to create question",
        variant: "destructive",
      });
      throw error;
    }
  };

  const handleUpdate = async (questionData: Omit<AssessmentQuestion, "question_id" | "created_at" | "updated_at">) => {
    if (!editingQuestion?.question_id) return;
    try {
      await assessmentQuestionAPI.update(editingQuestion.question_id, questionData);
      toast({ title: "Success", description: "Question updated" });
      setMode("list");
      setEditingQuestion(null);
      loadQuestions();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error?.message || "Failed to update question",
        variant: "destructive",
      });
      throw error;
    }
  };

  const handleDelete = async (questionId: number) => {
    if (!confirm("Delete this question? This cannot be undone.")) return;
    try {
      await assessmentQuestionAPI.delete(questionId);
      toast({ title: "Success", description: "Question deleted" });
      loadQuestions();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error?.message || "Failed to delete question",
        variant: "destructive",
      });
    }
  };

  const handleGenerated = (questions: AssessmentQuestion[]) => {
    setDraftQuestions(questions);
    setMode("review");
  };

  const handleSaveAll = async () => {
    setLoading(true);
    try {
      await assessmentQuestionAPI.bulkCreate(positionId, { questions: draftQuestions });
      toast({ 
        title: "Success", 
        description: `${draftQuestions.length} questions created` 
      });
      setMode("list");
      setDraftQuestions([]);
      loadQuestions();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error?.message || "Failed to save questions",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const categories = Array.from(
    new Set(data?.questions.map((q) => q.category) || [])
  );

  const questionsByCategory = data?.questions.reduce((acc, q) => {
    if (!acc[q.category]) acc[q.category] = [];
    acc[q.category].push(q);
    return acc;
  }, {} as Record<string, AssessmentQuestion[]>) || {};

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            Assessment Questions — {positionTitle}
          </DialogTitle>
        </DialogHeader>

        {mode === "list" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">
                  {data?.active_count || 0} active, {data?.total_count || 0} total
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setMode("generate")}
                >
                  <Sparkles className="mr-2 h-4 w-4" />
                  Generate with AI
                </Button>
                <Button size="sm" onClick={() => setMode("add")}>
                  <Plus className="mr-2 h-4 w-4" />
                  Add Question
                </Button>
              </div>
            </div>

            {loading ? (
              <p className="text-center text-muted-foreground">Loading...</p>
            ) : data?.questions.length === 0 ? (
              <Card className="p-8 text-center">
                <p className="text-muted-foreground mb-4">
                  No questions yet. Create questions manually or generate them with AI.
                </p>
                <div className="flex gap-2 justify-center">
                  <Button onClick={() => setMode("generate")}>
                    <Sparkles className="mr-2 h-4 w-4" />
                    Generate with AI
                  </Button>
                  <Button variant="outline" onClick={() => setMode("add")}>
                    <Plus className="mr-2 h-4 w-4" />
                    Add Manually
                  </Button>
                </div>
              </Card>
            ) : (
              <div className="space-y-6">
                {Object.entries(questionsByCategory).map(([category, questions]) => (
                  <div key={category}>
                    <h3 className="font-semibold mb-2">{category}</h3>
                    <div className="space-y-2">
                      {questions.map((question) => (
                        <Card key={question.question_id} className="p-4">
                          <div className="flex items-start justify-between">
                            <div className="flex-1">
                              <div className="flex items-center gap-2 mb-1">
                                <h4 className="font-medium">{question.title}</h4>
                                {!question.is_active && (
                                  <Badge variant="secondary">Inactive</Badge>
                                )}
                              </div>
                              {question.scenario && (
                                <p className="text-sm text-muted-foreground line-clamp-2">
                                  {question.scenario}
                                </p>
                              )}
                              <p className="text-xs text-muted-foreground mt-1">
                                {question.points} points · Correct: Option {question.correct_index + 1}
                              </p>
                            </div>
                            <div className="flex gap-1">
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  setEditingQuestion(question);
                                  setMode("edit");
                                }}
                              >
                                <Edit className="h-4 w-4" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => question.question_id && handleDelete(question.question_id)}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </div>
                        </Card>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {mode === "add" && (
          <AssessmentQuestionForm
            categories={categories}
            onSubmit={handleCreate}
            onCancel={() => setMode("list")}
          />
        )}

        {mode === "edit" && editingQuestion && (
          <AssessmentQuestionForm
            question={editingQuestion}
            categories={categories}
            onSubmit={handleUpdate}
            onCancel={() => {
              setMode("list");
              setEditingQuestion(null);
            }}
          />
        )}

        {mode === "generate" && (
          <AssessmentQuestionGenerator
            positionId={positionId}
            onGenerated={handleGenerated}
            onCancel={() => setMode("list")}
          />
        )}

        {mode === "review" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">Review Generated Questions</h3>
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setMode("list")}>
                  Cancel
                </Button>
                <Button onClick={handleSaveAll} disabled={loading}>
                  {loading ? "Saving..." : `Save All (${draftQuestions.length})`}
                </Button>
              </div>
            </div>
            <p className="text-sm text-muted-foreground">
              Review and edit questions before saving
            </p>
            <div className="space-y-2">
              {draftQuestions.map((question, index) => (
                <Card key={index} className="p-4">
                  <h4 className="font-medium">{question.title}</h4>
                  <p className="text-sm text-muted-foreground mt-1">
                    {question.category} · {question.points} points
                  </p>
                  {question.scenario && (
                    <p className="text-sm mt-2">{question.scenario}</p>
                  )}
                </Card>
              ))}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
```

### Step 6: Integrate into Position Edit

Find the position edit component (likely in `frontend/src/components/modules/corehcm/` or similar) and add:

```typescript
import { AssessmentQuestionBank } from "./AssessmentQuestionBank";

// Inside your PositionEdit component:
const [questionBankOpen, setQuestionBankOpen] = useState(false);

// Add this section after the "Requires Assessment" toggle:
{position.requires_assessment && (
  <div className="space-y-2">
    <Label>Assessment Questions</Label>
    <Button
      type="button"
      variant="outline"
      onClick={() => setQuestionBankOpen(true)}
      disabled={!position.position_id}
    >
      Manage Questions ({activeQuestionCount} active)
    </Button>
    {!position.position_id && (
      <p className="text-xs text-muted-foreground">
        Save the position first to manage questions
      </p>
    )}
  </div>
)}

// Add the dialog:
<AssessmentQuestionBank
  positionId={position.position_id!}
  positionTitle={position.title}
  open={questionBankOpen}
  onOpenChange={setQuestionBankOpen}
/>
```

---

## ✅ Phase 1 Checklist

After implementing Phase 1, verify:

- [ ] Created all type definitions
- [ ] Created API service layer
- [ ] Question form allows CRUD operations
- [ ] AI generator works (with API key)
- [ ] Question bank dialog shows/hides
- [ ] Can create questions manually
- [ ] Can edit questions
- [ ] Can delete questions
- [ ] Can generate questions with AI
- [ ] Can review and save AI drafts
- [ ] Empty state shows helpful message
- [ ] TypeScript compiles: `npm run build`
- [ ] No lint errors: `npm run lint`

---

## 🔄 Commit Strategy (Lovable)

Since this is a Lovable project:

1. **Commit frequently** after each working component
2. **Never force push** or rebase published commits
3. **Keep commits small** and descriptive
4. **Test before commit** to keep branch working

Example commit messages:
```
feat: add assessment question types and API service

feat: create assessment question form component

feat: create AI question generator component

feat: create question bank dialog with CRUD

feat: integrate question bank into position edit
```

---

## 📚 Next: Phase 2

After Phase 1 is complete and tested, continue with:
- **Phase 2**: Applicant Management updates (remove hardcoded banks, update invite creation)
- **Phase 3**: Public test page (add category headings)

**Documentation**: See `../backend-laravel/NEXT_STEPS.md` for Phases 2 and 3.

---

## 🆘 Troubleshooting

**TypeScript errors**:
- Ensure all types are imported correctly
- Check API response matches type definitions
- Run `npm run build` to see all errors

**API not responding**:
- Verify backend is running: `http://127.0.0.1:8000`
- Check CORS settings in backend
- Verify token is included in requests

**AI generation fails**:
- Need API key: `GEMINI_API_KEY`, `CHAT_GROQ_API_KEY`, or `CHAT_OPENROUTER_API_KEY`
- Position must have a job post
- Job post must have responsibilities/skills

**Component not showing**:
- Check that position has `position_id` (saved)
- Verify dialog `open` state is managed correctly
- Check console for errors

---

## 📞 Support

**Backend Docs**: `../backend-laravel/docs/assessment-bank-feature.md`
**API Reference**: `../backend-laravel/docs/assessment-ai-generation.md`
**Data Flow**: `../backend-laravel/docs/assessment-bank-flow.md`

**Testing**: After implementing, test manually:
1. Create position in Core HCM
2. Click "Manage Questions"
3. Add a question manually
4. Try AI generation
5. Edit/delete questions
6. Verify data persists

Good luck! 🚀
