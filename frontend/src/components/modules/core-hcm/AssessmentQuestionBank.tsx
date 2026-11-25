/**
 * Assessment Question Bank management for a position.
 * Lists, creates, edits, and deletes questions.
 */

import { useState, useEffect, useMemo } from "react";
import { toast } from "sonner";
import {
  ClipboardList,
  Plus,
  Sparkles,
  Pencil,
  Trash2,
  Search,
  Eye,
  EyeOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TablePagination } from "@/components/ui/table-pagination";
import { usePagination } from "@/hooks/usePagination";
import { AssessmentQuestionForm, type QuestionFormData } from "./AssessmentQuestionForm";
import { AssessmentQuestionGenerator } from "./AssessmentQuestionGenerator";
import { assessmentQuestionsApi, type ApiAssessmentQuestion } from "@/lib/api";
import { Skeleton } from "@/components/ui/skeleton";

interface AssessmentQuestionBankProps {
  positionId: number;
  positionTitle: string;
  /** Available job posts for this position to generate questions from */
  jobPosts?: Array<{
    job_post_id: number;
    title: string;
    department?: string;
    description?: string;
  }>;
}

export function AssessmentQuestionBank({
  positionId,
  positionTitle,
  jobPosts = [],
}: AssessmentQuestionBankProps) {
  const [questions, setQuestions] = useState<ApiAssessmentQuestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [difficultyFilter, setDifficultyFilter] = useState<string>("all");
  const [activeFilter, setActiveFilter] = useState<string>("all");

  // Dialog states
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [showEditDialog, setShowEditDialog] = useState(false);
  const [showGeneratorDialog, setShowGeneratorDialog] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<ApiAssessmentQuestion | null>(null);
  const [deletingQuestion, setDeletingQuestion] = useState<ApiAssessmentQuestion | null>(null);

  // Loading states
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);

  // Fetch questions
  const fetchQuestions = async () => {
    try {
      setLoading(true);
      const response = await assessmentQuestionsApi.list(positionId);
      setQuestions(response.data);
    } catch (error: any) {
      toast.error("Failed to load questions", {
        description: error.message,
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchQuestions();
  }, [positionId]);

  // Filter questions
  const filteredQuestions = useMemo(() => {
    return questions.filter((q) => {
      const matchesSearch =
        !searchQuery ||
        q.question_text.toLowerCase().includes(searchQuery.toLowerCase()) ||
        q.correct_answer.toLowerCase().includes(searchQuery.toLowerCase());

      const matchesCategory = categoryFilter === "all" || q.category === categoryFilter;
      const matchesDifficulty = difficultyFilter === "all" || q.difficulty === difficultyFilter;
      const matchesActive =
        activeFilter === "all" ||
        (activeFilter === "active" && q.is_active) ||
        (activeFilter === "inactive" && !q.is_active);

      return matchesSearch && matchesCategory && matchesDifficulty && matchesActive;
    });
  }, [questions, searchQuery, categoryFilter, difficultyFilter, activeFilter]);

  const pagination = usePagination(filteredQuestions);

  // Handle create
  const handleCreate = async (data: QuestionFormData) => {
    try {
      setIsSubmitting(true);
      const response = await assessmentQuestionsApi.create(positionId, data);
      setQuestions((prev) => [...prev, response.data]);
      setShowAddDialog(false);
      toast.success("Question created successfully");
    } catch (error: any) {
      toast.error("Failed to create question", {
        description: error.message,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle update
  const handleUpdate = async (data: QuestionFormData) => {
    if (!editingQuestion) return;

    try {
      setIsSubmitting(true);
      const response = await assessmentQuestionsApi.update(editingQuestion.id, data);
      setQuestions((prev) =>
        prev.map((q) => (q.id === editingQuestion.id ? response.data : q))
      );
      setShowEditDialog(false);
      setEditingQuestion(null);
      toast.success("Question updated successfully");
    } catch (error: any) {
      toast.error("Failed to update question", {
        description: error.message,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle delete
  const handleDelete = async () => {
    if (!deletingQuestion) return;

    try {
      await assessmentQuestionsApi.delete(deletingQuestion.id);
      setQuestions((prev) => prev.filter((q) => q.id !== deletingQuestion.id));
      setDeletingQuestion(null);
      toast.success("Question deleted successfully");
    } catch (error: any) {
      toast.error("Failed to delete question", {
        description: error.message,
      });
    }
  };

  // Handle AI generation
  const handleGenerate = async (params: {
    job_post_id?: number | undefined;
    job_description?: string | undefined;
    categories: any[];
    difficulties: any[];
    total_questions: number;
  }) => {
    try {
      setIsGenerating(true);
      const response = await assessmentQuestionsApi.generate(positionId, params);
      setQuestions((prev) => [...prev, ...response.questions]);
      setShowGeneratorDialog(false);
      toast.success(`Generated ${response.questions_generated} questions successfully`);
    } catch (error: any) {
      toast.error("Failed to generate questions", {
        description: error.message,
      });
    } finally {
      setIsGenerating(false);
    }
  };

  const stats = useMemo(() => {
    return {
      total: questions.length,
      active: questions.filter((q) => q.is_active).length,
      byCategory: {
        technical: questions.filter((q) => q.category === "technical").length,
        behavioral: questions.filter((q) => q.category === "behavioral").length,
        situational: questions.filter((q) => q.category === "situational").length,
        general: questions.filter((q) => q.category === "general").length,
      },
      byDifficulty: {
        easy: questions.filter((q) => q.difficulty === "easy").length,
        medium: questions.filter((q) => q.difficulty === "medium").length,
        hard: questions.filter((q) => q.difficulty === "hard").length,
      },
    };
  }, [questions]);

  return (
    <div className="space-y-4">
      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Total Questions</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.total}</div>
            <p className="text-xs text-muted-foreground">{stats.active} active</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">By Category</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-1 text-xs">
              <div className="flex justify-between">
                <span>Technical:</span>
                <span className="font-medium">{stats.byCategory.technical}</span>
              </div>
              <div className="flex justify-between">
                <span>Behavioral:</span>
                <span className="font-medium">{stats.byCategory.behavioral}</span>
              </div>
              <div className="flex justify-between">
                <span>Situational:</span>
                <span className="font-medium">{stats.byCategory.situational}</span>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">By Difficulty</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-1 text-xs">
              <div className="flex justify-between">
                <span>Easy:</span>
                <span className="font-medium">{stats.byDifficulty.easy}</span>
              </div>
              <div className="flex justify-between">
                <span>Medium:</span>
                <span className="font-medium">{stats.byDifficulty.medium}</span>
              </div>
              <div className="flex justify-between">
                <span>Hard:</span>
                <span className="font-medium">{stats.byDifficulty.hard}</span>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="bg-gradient-to-br from-primary/5 to-primary/10">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-primary" />
              AI Generator
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Button
              onClick={() => setShowGeneratorDialog(true)}
              variant="secondary"
              size="sm"
              className="w-full text-xs"
            >
              <Sparkles className="h-3 w-3 mr-1" />
              Generate Questions
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Filters and Actions */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <ClipboardList className="h-5 w-5" />
                Question Bank for {positionTitle}
              </CardTitle>
              <CardDescription className="text-xs">
                Manage assessment questions for this position
              </CardDescription>
            </div>
            <Button onClick={() => setShowAddDialog(true)} size="sm">
              <Plus className="h-4 w-4 mr-1" />
              Add Question
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Filters */}
          <div className="flex flex-wrap gap-2">
            <div className="flex-1 min-w-[200px] relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search questions..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 text-xs"
              />
            </div>
            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger className="w-[140px] text-xs">
                <SelectValue placeholder="Category" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Categories</SelectItem>
                <SelectItem value="technical">Technical</SelectItem>
                <SelectItem value="behavioral">Behavioral</SelectItem>
                <SelectItem value="situational">Situational</SelectItem>
                <SelectItem value="general">General</SelectItem>
              </SelectContent>
            </Select>
            <Select value={difficultyFilter} onValueChange={setDifficultyFilter}>
              <SelectTrigger className="w-[140px] text-xs">
                <SelectValue placeholder="Difficulty" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Difficulties</SelectItem>
                <SelectItem value="easy">Easy</SelectItem>
                <SelectItem value="medium">Medium</SelectItem>
                <SelectItem value="hard">Hard</SelectItem>
              </SelectContent>
            </Select>
            <Select value={activeFilter} onValueChange={setActiveFilter}>
              <SelectTrigger className="w-[120px] text-xs">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Status</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="inactive">Inactive</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Questions Table */}
          {loading ? (
            <div className="space-y-2">
              {[...Array(5)].map((_, i) => (
                <Skeleton key={i} className="h-16 w-full" />
              ))}
            </div>
          ) : filteredQuestions.length === 0 ? (
            <div className="text-center py-12 text-sm text-muted-foreground">
              <ClipboardList className="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p>No questions found</p>
              <p className="text-xs mt-1">
                {questions.length === 0
                  ? "Add your first question or use AI to generate questions"
                  : "Try adjusting your filters"}
              </p>
            </div>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[40%]">Question</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Difficulty</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pagination.pageItems.map((question: ApiAssessmentQuestion) => (
                    <TableRow key={question.id}>
                      <TableCell className="text-xs">
                        <div className="line-clamp-2">{question.question_text}</div>
                      </TableCell>
                      <TableCell className="text-xs">
                        <Badge variant="outline" className="text-[10px]">
                          {question.question_type === "multiple_choice"
                            ? "Multiple Choice"
                            : question.question_type === "true_false"
                              ? "True/False"
                              : "Identification"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs capitalize">
                        {question.category}
                      </TableCell>
                      <TableCell className="text-xs">
                        <Badge
                          variant={
                            question.difficulty === "easy"
                              ? "secondary"
                              : question.difficulty === "hard"
                                ? "destructive"
                                : "default"
                          }
                          className="text-[10px]"
                        >
                          {question.difficulty}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {question.is_active ? (
                          <Badge variant="default" className="text-[10px]">
                            <Eye className="h-3 w-3 mr-1" />
                            Active
                          </Badge>
                        ) : (
                          <Badge variant="secondary" className="text-[10px]">
                            <EyeOff className="h-3 w-3 mr-1" />
                            Inactive
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setEditingQuestion(question);
                              setShowEditDialog(true);
                            }}
                          >
                            <Pencil className="h-3 w-3" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setDeletingQuestion(question)}
                          >
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>

              <TablePagination
                page={pagination.page}
                pageCount={pagination.pageCount}
                from={pagination.from}
                to={pagination.to}
                total={pagination.total}
                onPageChange={pagination.setPage}
              />
            </>
          )}
        </CardContent>
      </Card>

      {/* Add Question Dialog */}
      <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Add New Question</DialogTitle>
            <DialogDescription>
              Create a new assessment question for {positionTitle}
            </DialogDescription>
          </DialogHeader>
          <AssessmentQuestionForm
            onSubmit={handleCreate}
            onCancel={() => setShowAddDialog(false)}
            isSubmitting={isSubmitting}
          />
        </DialogContent>
      </Dialog>

      {/* Edit Question Dialog */}
      <Dialog
        open={showEditDialog}
        onOpenChange={(open) => {
          setShowEditDialog(open);
          if (!open) setEditingQuestion(null);
        }}
      >
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Edit Question</DialogTitle>
            <DialogDescription>Update the assessment question details</DialogDescription>
          </DialogHeader>
          {editingQuestion && (
            <AssessmentQuestionForm
              initialData={{
                question_text: editingQuestion.question_text,
                question_type: editingQuestion.question_type,
                options: editingQuestion.options || [],
                correct_answer: editingQuestion.correct_answer,
                category: editingQuestion.category,
                difficulty: editingQuestion.difficulty,
                is_active: editingQuestion.is_active,
              }}
              onSubmit={handleUpdate}
              onCancel={() => {
                setShowEditDialog(false);
                setEditingQuestion(null);
              }}
              submitLabel="Update Question"
              isSubmitting={isSubmitting}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* AI Generator Dialog */}
      <Dialog open={showGeneratorDialog} onOpenChange={setShowGeneratorDialog}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-primary" />
              AI Question Generator
            </DialogTitle>
            <DialogDescription>
              Generate assessment questions using AI for {positionTitle}
            </DialogDescription>
          </DialogHeader>
          <AssessmentQuestionGenerator
            positionId={positionId}
            positionTitle={positionTitle}
            jobPosts={jobPosts}
            onGenerate={handleGenerate}
            onCancel={() => setShowGeneratorDialog(false)}
            isGenerating={isGenerating}
          />
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog
        open={!!deletingQuestion}
        onOpenChange={(open) => !open && setDeletingQuestion(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Question</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this question? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setDeletingQuestion(null)}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
