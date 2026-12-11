# Screening Setup Relayout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Relayout all 4 Screening Setup tabs (Templates, Scoring, Reference Data, Reported) so each reads purpose → toolbar → grouped content, with plain labels and legends — layout/labels only.

**Architecture:** Existing components stay in place (`RequirementTemplateManager`, `ReportedEntitiesManager` in `RecruitmentManagement.tsx`; Scoring inline in same file; `ScreeningReferenceManager` in `ApplicantManagement.tsx`). No API, props, or state-logic changes except two local UI states: Reference type-filter chip, Reported Handled collapse.

**Tech Stack:** React + Tailwind/shadcn (existing), lucide-react icons already imported.

**Spec:** `docs/superpowers/specs/2026-12-10-screening-setup-relayout-design.md`

## Global Constraints

- No backend/API changes. No new dependencies.
- Tab order unchanged: Templates, Scoring, Reference Data, Reported.
- Existing handlers/props untouched: `onUseTemplate`, `onToggleActive`, bulk parse/upload fns, promote/dismiss/undo.
- Copy rules: purpose lines and renames exactly as in spec
  ("Applies to", "Pass / fail rules", "Main term", "Also called (aliases)").

## Review Focus

- Reference chip filter with active search text: both filters must combine (chip = type, search = text); expected: searching still narrows within selected type.
- Bulk upload moved to toolbar: file input drag/drop handlers must keep working after relocation; expected: upload + sample download still fire.
- Reported Handled collapse: `handled.slice(0, 10)` truncation removed; expected: expanded list shows every handled row with Undo.
- Scoring example line: values must track `passing`/`coverageMin` sliders live; expected: sentence updates on drag.
- Templates grouped rows: entity types with zero items must not render empty labels; expected: card with no requirements still shows "No requirements yet."

---

### Task 1: Templates tab

**Files:**
- Modify: `frontend/src/components/modules/RecruitmentManagement.tsx:2685-2852` (list render), `:2852-3140` (editor dialog sections)

**Interfaces:**
- Consumes: existing `RequirementTemplateManager` props/state unchanged.
- Produces: nothing for later tasks.

- [ ] **Step 1:** Add header row above toolbar: title "Requirement Templates", purpose "Reusable resume requirements per position", keep `New template` button here (remove from toolbar row).
- [ ] **Step 2:** Toolbar row keeps search + position filter + "N of M templates" count.
- [ ] **Step 3:** Add legend line above list: "✓ in screening vocabulary · + tap to add".
- [ ] **Step 4:** Card requirements: render one labeled row per entity type with items (`Skills: badges…`), skipping empty types; keep existing ✓/`+` badge behavior and handlers. Keep "No requirements yet." when `items.length === 0`.
- [ ] **Step 5:** Editor dialog: wrap Basics fields in section "1 · Basics", requirement entities in "2 · Requirements by type" (headings only, fields unchanged).
- [ ] **Step 6: Verify** — `npm run build` in `frontend/` passes; grep `Requirement Templates` purpose line present.

### Task 2: Scoring tab

**Files:**
- Modify: `frontend/src/components/modules/RecruitmentManagement.tsx:10272-10443`

**Interfaces:**
- Consumes: existing `criteria`, `passing`, `coverageMin`, `totalWeight` state unchanged.
- Produces: nothing for later tasks.

- [ ] **Step 1:** Scope card heading "Configuration scope" → "Applies to"; helper text unchanged.
- [ ] **Step 2:** Replace plain total-weight row with total bar: label `Total: {totalWeight}%`, filled portion width `${totalWeight}%`, green at 100 / red otherwise (keep existing color condition logic).
- [ ] **Step 3:** Heading "Thresholds" → "Pass / fail rules"; under each slider add plain sentence (passing: "A resume needs {passing}% or higher to pass."; coverage: "Must match at least {coverageMin}% of required skills.").
- [ ] **Step 4:** Add live example line under the rules: "Example — a resume scoring {passing}% with {coverageMin}% skill coverage just passes." Values bind to the two slider states, no new state.
- [ ] **Step 5: Verify** — build passes; grep "Pass / fail rules" present.

### Task 3: Reference Data tab

**Files:**
- Modify: `frontend/src/components/modules/ApplicantManagement.tsx:4362-4920` (`ScreeningReferenceManager`)

**Interfaces:**
- Consumes: existing `grouped`, `counts`, `handleBulkUpload`, `downloadBulkSample`, editor state.
- Produces: nothing for later tasks.

- [ ] **Step 1:** Add `typeFilter` state (`"all" | ScreeningRefType`, default `"all"`). Chips row: All + 5 types with counts from existing `counts`; click sets filter; active chip highlighted. Non-clickable badges row removed/replaced by chips.
- [ ] **Step 2:** Table body: when `typeFilter !== "all"`, render only that type's group (existing `SCREENING_TYPE_ORDER.flatMap` logic filtered); search text filter in `grouped` unchanged.
- [ ] **Step 3:** Purpose line above toolbar: "Words screening recognizes in resumes".
- [ ] **Step 4:** Move bulk-upload controls (file input + drag/drop + Download sample, currently `:4813-4845` inside editor) into main toolbar next to `Add entry`. Editor dialog keeps Add/Edit only. Handlers unchanged.
- [ ] **Step 5:** Table headers: "Canonical value" → "Main term", "Aliases" → "Also called (aliases)". Editor labels match: "Main term", "Also called (aliases)" with short helper "Other spellings of the same term."
- [ ] **Step 6: Verify** — build passes; grep "Words screening recognizes" present; bulk handler appears once.

### Task 4: Reported tab

**Files:**
- Modify: `frontend/src/components/modules/RecruitmentManagement.tsx:428-630` (`ReportedEntitiesManager`)

**Interfaces:**
- Consumes: existing `pending`, `handled`, `promote`, `dismiss`, `undo`, drafts state.
- Produces: nothing for later tasks.

- [ ] **Step 1:** Add purpose line under heading: "Flagged from screening results — add to vocabulary or dismiss."
- [ ] **Step 2:** Pending card steps with small numbered labels: "1 · {value}" block (term + source line), "2 · Classify as" above type select, "3 · Aliases (optional)" above alias input, "4 ·" actions row: `Add to vocabulary` primary, `Dismiss` outline separated (margin-left auto / gap).
- [ ] **Step 3:** Handled: add `handledOpen` state (default false); header row becomes toggle button "Handled (N)" with chevron; body renders `handled.map(...)` (remove `.slice(0, 10)`); Undo buttons unchanged.
- [ ] **Step 4:** Empty state text unchanged.
- [ ] **Step 5: Verify** — build passes; grep "Classify as" present; no `slice(0, 10)` remains in component.

### Task 5: Final verification

- [ ] **Step 1:** `npm run build` in `frontend/` — passes.
- [ ] **Step 2:** `npx tsc --noEmit` filtered to the two modified files — no errors.
- [ ] **Step 3:** Manual smoke (dev server): open Screening Setup, walk 4 tabs; Reference chip filters; bulk upload button visible on main tab; Reported Handled expands fully; Scoring example text present.
