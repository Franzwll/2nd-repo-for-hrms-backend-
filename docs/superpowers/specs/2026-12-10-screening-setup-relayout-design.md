# Screening Setup Relayout — Design

## Intent

Make each Screening Setup tab in Recruitment Management easy to understand
and easy to read: purpose first, then controls, then grouped content.
Layout, labels, and hierarchy only — no logic, API, or data changes.

## Current state found

- Dialog: `frontend/src/components/modules/RecruitmentManagement.tsx:10202`
  (title + NLP status + 4 tabs). Dialog description is screen-reader-only.
- Templates: `RequirementTemplateManager` (`RecruitmentManagement.tsx:2375`).
  Search/filter/count/New in one cramped row; requirement chips inline with
  unexplained `✓`/`+`; editor dialog is one long form.
- Scoring: inline in dialog (`:10272`). "Configuration scope" selector card,
  criteria weights (left), thresholds (right), sticky save footer.
- Reference Data: `ScreeningReferenceManager`
  (`ApplicantManagement.tsx:4362`). Search + Add entry, non-clickable count
  badges, one grouped table (Canonical value | Aliases | Active | Actions).
  Bulk upload + sample download hidden inside Add/Edit dialog (`:4813`).
- Reported: `ReportedEntitiesManager` (`RecruitmentManagement.tsx:428`).
  Pending cards mix term, type select, aliases, actions; Handled list
  silently truncated to 10 (`:590`).

## Approach chosen: A — clarify in place

Rejected: B guided step flow (hides free navigation, bigger change);
C master–detail panels (largest rewrite, risks editor dialogs).

## Per-tab design

Shared pattern for every tab, top to bottom:

1. Purpose line — one plain sentence what this tab does.
2. Toolbar — search/filter left, primary action right.
3. Grouped cards/table — one idea per card, labeled groups.
4. Legends where symbols are used; empty states with a call to action.

### Templates

- Header row: title + purpose ("Reusable resume requirements per position"),
  `New template` button top-right.
- Toolbar row: search, position filter, "N of M templates".
- Card: name, position badge, labeled Active/Inactive switch; requirements
  grouped by type as labeled rows (`Skills: …`, `Education: …;`).
- Legend line above list: "✓ in screening vocabulary · + tap to add".
- Editor dialog: numbered sections — 1 Basics (name/position/description),
  2 Requirements by type.

### Scoring

- "Configuration scope" → "Applies to" (General / one position), kept as
  first card with existing helper text and Reset-to-general action.
- Left column: Criteria weights; total-weight bar showing
  `Total: N%` (green at 100%, red otherwise) replaces plain total row.
- Right column: "Thresholds" → "Pass / fail rules". Each rule keeps its
  slider and gets a plain-English sentence under it.
- Live example line under the rules using current slider values, e.g.
  "Example: score 75% + skills coverage 80% → Pass".
- Sticky save footer unchanged; disabled state already explains itself via
  the total-weight bar.

### Reference Data

- Header purpose: "Words screening recognizes in resumes".
- Count badges become clickable type filter chips (All + 5 types); active
  chip highlighted; table shows only the selected type's group.
- Table headers renamed: `Canonical value` → `Main term`,
  `Aliases` → `Also called (aliases)`. Active switch and icon actions stay.
- Move Bulk upload + Download sample from editor dialog to main toolbar as
  secondary actions, with one-line format hint. Editor dialog keeps
  Add/Edit only.
- Add/Edit dialog: relabel fields to match table ("Main term",
  "Also called (aliases) — other spellings of the same term").

### Reported

- Header purpose: "Flagged from screening results — add to vocabulary or
  dismiss", pending count badge kept.
- Pending card in numbered steps: 1 Term + source/applicant/date,
  2 "Classify as" type selector, 3 optional aliases,
  4 actions — `Add to vocabulary` (primary) and `Dismiss` separated.
- Handled section: collapsed by default behind a toggle showing count;
  rows keep status + Undo; remove silent 10-row truncation (show all when
  expanded).
- Empty state keeps existing guidance text.

## Scope / non-goals

- In scope: JSX structure, labels, legends, chip filtering state in
  Reference Data, bulk-upload button relocation, Handled collapse state.
- Non-goals: no API/backend changes, no new dependencies, no scoring or
  template logic changes, tab order unchanged
  (Templates, Scoring, Reference Data, Reported).

## Verification

- `npm run build` in `frontend/` passes.
- Manual check: each tab purpose line visible; Reference chips filter;
  bulk upload reachable without opening editor; Reported Handled expands
  fully; Scoring example line updates with sliders.
