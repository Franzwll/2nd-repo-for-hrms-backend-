# Assessment Question AI Generation

## Overview

The system generates scenario-based assessment questions for positions using AI, grounded strictly in the position's job post content.

## Endpoint

```
POST /api/v1/positions/{position}/assessment-questions/generate
```

**Permission:** Core HCM:Edit

**Request:**
```json
{
  "count": 10  // 5-20, default 10
}
```

**Success Response (200):**
```json
{
  "message": "Draft questions generated.",
  "questions": [
    {
      "title": "Handling Guest Complaints",
      "category": "Guest Service",
      "scenario": "A guest is upset about noise. What do you do?",
      "options": ["Ignore", "Move room", "Argue", "Call security"],
      "correct_index": 1,
      "points": 20.0
    }
  ],
  "generated_by": "gemini",
  "via": {
    "service": "Google Gemini",
    "model": "gemini-3.5-flash-lite"
  }
}
```

**Error Responses:**

**422 - No Job Post:**
```json
{
  "message": "Publish a job post for this position first — the AI drafts questions from its responsibilities and skills.",
  "code": "no_job_post"
}
```

**422 - Empty Job Post:**
```json
{
  "message": "The job post has no usable content. Add responsibilities, qualifications, or skills first.",
  "code": "empty_job_post"
}
```

**422 - No Provider:**
```json
{
  "message": "No AI provider is configured. Check CHAT_GROQ_API_KEY, CHAT_OPENROUTER_API_KEY, or GEMINI_API_KEY.",
  "code": "no_provider"
}
```

**422 - All Providers Failed:**
```json
{
  "message": "{provider message}",
  "code": "{failure code}"
}
```

## Grounding Text

The AI prompt is built from the most recent (non-deleted) job post for the position:

- Position title, department, level
- Job post summary
- Job post description
- Responsibilities (array)
- Qualifications (array)
- Skills (array)

## AI Prompt Structure

1. Context: "You are an instructional designer for Oxford Suites Makati..."
2. Task: Create N scenario-based questions for [Position]
3. Categories: Generate 3-5 role-appropriate category names first
4. Requirements:
   - Title: short label (max 80 chars)
   - Category: one of the generated categories
   - Scenario: realistic workplace situation (2-3 sentences)
   - Options: 4 plausible choices
   - Correct index: 0-3
   - Ground strictly in job post
   - No "all of the above"
   - Professional Philippine English

## Provider Chain

Same chain as LMS quiz generation and job post builder:

1. **Groq** (`CHAT_GROQ_API_KEY`, `CHAT_GROQ_MODEL`)
2. **OpenRouter** (`CHAT_OPENROUTER_API_KEY`, `CHAT_OPENROUTER_MODEL`)
3. **Google Gemini** (`GEMINI_API_KEY`, `GEMINI_MODEL`)
4. **Google Gemini (fallback)** (`GEMINI_FALLBACK_API_KEY`, `GEMINI_FALLBACK_MODEL`)

**Budget:** 45 seconds per generation (configurable via `ESS_LMS_QUIZ_BUDGET`)

**Cooldowns:** Provider-specific based on failure type:
- Daily quota: 1800s
- Rate limit: 65s
- Overloaded: 45s
- Auth error: 3600s
- Model error: 3600s
- Request error: 300s
- Network: 20s

## Validation

Generated questions are validated before returning:

1. **Title** required, max 190 chars
2. **Category** max 80 chars (defaults to "Role Knowledge")
3. **Scenario** optional
4. **Options** exactly 4, distinct, non-empty strings
5. **Correct index** 0-3
6. **Points** 0-100 (defaults to 20)

Invalid questions are dropped. If fewer than 3 valid questions remain, the generation fails.

## Differences from LMS Quiz Generation

| Feature | LMS Quiz | Assessment Questions |
|---------|----------|---------------------|
| Fallback | Deterministic cloze bank | No fallback (422 error) |
| Output shape | `{id, question, options, correct_index, explanation}` | `{title, category, scenario, options, correct_index, points}` |
| ID assignment | Service assigns 1-based IDs | DB assigns on insert |
| Explanation field | Included | Not included (no storage) |
| Categories | None | AI generates 3-5, tags each question |
| Grounding | Handbook text | Job post fields |

## Usage Flow

1. HR creates a position in Core HCM
2. HR publishes a job post with responsibilities and skills
3. HR opens Edit Position → Assessment Questions
4. HR clicks "Generate with AI"
5. HR reviews draft questions
6. HR edits titles, scenarios, options, categories as needed
7. HR clicks "Save all" to commit to the bank
8. Assessment invites now draw from this bank

## Example Categories

**Restaurant Server:**
- Guest Service
- Food Safety & Sanitation
- Menu & Service Knowledge
- Teamwork
- Problem Solving

**Line Cook:**
- Food Preparation
- Kitchen Safety
- Equipment Operation
- Menu Knowledge
- Sanitation Standards

**Housekeeping Attendant:**
- Room Cleaning
- Guest Privacy
- Safety & Sanitation
- Supply Management
- Quality Standards

## Implementation

**Service:** `App\Services\AssessmentQuestionGenerator`  
**Base:** Extends `App\Services\LmsQuizGenerator`  
**Entry point:** `forPosition(Position $position, int $count)`

**Key methods:**
- `buildGroundingText()` - Extracts job post fields
- `buildAssessmentPrompt()` - Constructs AI prompt
- `normalizeQuestions()` - Validates and shapes output
- `providerChain()` - Inherited, tries providers in order

**No cloze fallback** - Unlike LMS quiz generation, assessment questions return an error when all AI providers fail, forcing manual question entry instead of falling back to automatically generated cloze items.
