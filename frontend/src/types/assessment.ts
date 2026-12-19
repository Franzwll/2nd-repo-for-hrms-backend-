/**
 * TypeScript types for Position-Based Assessment Bank feature.
 * Matches the Laravel backend API responses.
 */

export type QuestionType = 'multiple_choice' | 'true_false' | 'identification';

export type QuestionCategory = 'technical' | 'behavioral' | 'situational' | 'general';

export type QuestionDifficulty = 'easy' | 'medium' | 'hard';

export interface AssessmentQuestion {
  id: number;
  position_id: number;
  question_text: string;
  question_type: QuestionType;
  options: string[] | null;
  correct_answer: string;
  category: QuestionCategory;
  difficulty: QuestionDifficulty;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  position?: {
    position_id: number;
    position_code: string;
    title: string;
  };
}

export interface AssessmentQuestionFormData {
  question_text: string;
  question_type: QuestionType;
  options?: string[];
  correct_answer: string;
  category: QuestionCategory;
  difficulty: QuestionDifficulty;
  is_active: boolean;
}

export interface GenerateQuestionsRequest {
  job_post_id?: number;
  job_description?: string;
  categories: QuestionCategory[];
  difficulties: QuestionDifficulty[];
  total_questions: number;
}

export interface GenerateQuestionsResponse {
  success: boolean;
  questions_generated: number;
  questions: AssessmentQuestion[];
}

export interface BulkCreateRequest {
  questions: Omit<AssessmentQuestionFormData, 'is_active'>[];
}

export interface BulkCreateResponse {
  success: boolean;
  created_count: number;
  questions: AssessmentQuestion[];
}

export interface AssessmentQuestionsResponse {
  data: AssessmentQuestion[];
  meta?: {
    current_page: number;
    per_page: number;
    total: number;
    last_page: number;
  };
}
