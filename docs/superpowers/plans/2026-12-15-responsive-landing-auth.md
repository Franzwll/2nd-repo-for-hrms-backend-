# Responsive Landing + Auth Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make home, jobs list, job detail, about, FAQ, contact, login, forgot-password, OTP and reset-password adapt cleanly at 360px–1440px, verified per task with Playwright MCP.

**Architecture:** Approach B from the spec — shared shell first (PublicShell nav, Chatbot, landing-sections), then page-by-page surgical Tailwind/CSS fixes, each task gated by a new static assertion in `check-responsive-primitives.mjs` (red → green) plus Playwright screenshots. No redesign; `lg`+ desktop visuals unchanged.

**Tech Stack:** TanStack Start, React 19, Tailwind CSS v4, Playwright MCP (verification only, existing devDependency `puppeteer` untouched).

**Spec:** `docs/superpowers/specs/2026-12-15-responsive-landing-auth-design.md`

## Global Constraints

- No portal pages (`/admin`, `/employee`, `/superadmin`), no backend changes, no new dependencies.
- Desktop (`lg` and up) visuals unchanged; every task that touches layout takes a 1440px after-screenshot and compares against `.playwright-mcp/responsive-before/`.
- Tap targets: named controls only (jobs drawer close, login show-password) reach ≥36px. Accepted residuals: chatbot feedback 20px (`Chatbot.tsx:296,306`), OTP resend text button (`otp.tsx:384-391`).
- Legal pages (`/terms`, `/privacy`, `/cookies`, `/support`) are verify-only; native defects there are observations, not fixes.
- The working tree has unrelated dirty files (nlp-service, deploy/). Every commit stages only that task's files by explicit path. Never `git add -A`.
- Global preloader overlays ~1.8s per full load (`components/ui/preloader.tsx`): always wait ≥2600ms after `goto` before screenshot or audit.

## Verification protocol (used by every task)

Dev server: `npm run dev -- --port 5173 --host 127.0.0.1` from `frontend/` (background shell).

Playwright MCP via `browser_run_code_unsafe`, one run per task:

- Phone/tablet contexts: `page.setViewportSize` + touch emulation — new context per run:
  `browser.newContext({ viewport:{width:360,height:740}, hasTouch:true, isMobile:true })`
  via `browser_run_code_unsafe` code receiving a fresh page from that context, or
  `media: "(hover: none)"` emulation where context creation is unavailable. Plain
  resize keeps `hover:hover` and the marquee touch caption never renders — a run
  without touch emulation does NOT verify Task 4.
- Widths per task as listed; desktop 1440×900 mouse context.
- After-screenshots to `.playwright-mcp/responsive-after/<route>-<width>.png`.
- Overflow audit (same evaluate as recon): flag elements with
  `rect.right > innerWidth+1.5 || rect.left < -1.5`, excluding elements inside an
  `overflow-hidden`/`overflow-x-auto` ancestor (decorative blur circles, parallax
  image, about timeline track are expected exclusions). Pass = zero page-level
  `documentElement.scrollWidth - innerWidth > 0` and zero non-excluded offenders.
- Static gate per task: `npm run check:responsive` from `frontend/` must print PASS
  for the task's new assertions and exit 0 with no FAIL lines.

OTP seeding (Task 9): before `goto /otp`, `sessionStorage.setItem("oxford_hrms_login",
JSON.stringify({login_token:"test", email:"user@example.com", expires_in:120,
mfa_method:"email_otp", issued_at:Date.now()}))` — re-seed immediately before each
`/otp` load; the 120s TTL expires mid-audit otherwise.

## Review Focus

- Touch caption covers poster/title at 360px portrait or landscape → Task 4 screenshot gate.
- Job-detail DOM restructure shifts desktop spacing → Task 6 1440px before/after comparison, revert clause.
- Chatbot panel taller than landscape phone viewport → Task 2 capture at 740×360.
- Backend down makes jobs pages pass on skeletons → Tasks 5–6 probe `:8000` first; intercept fixture if down.
- Turnstile widget overflows at 320px → Task 8 width check at 320px.

---

### Task 1: PublicShell nav breakpoint + footer padding

**Files:**
- Modify: `frontend/src/components/public/PublicShell.tsx` (nav:105, login:128, mobile controls:135, mobile menu:165, footer:200)
- Test: `frontend/scripts/check-responsive-primitives.mjs` (append assertions)

**Interfaces:**
- Consumes: nothing.
- Produces: inline nav visible from `md`; later tasks' screenshots rely on tablet header showing links.

- [ ] **Step 1: Add failing assertions** — append to `check-responsive-primitives.mjs`:
  `has("components/public/PublicShell.tsx", "hidden items-center gap-5 md:flex xl:gap-8", "PublicShell inline nav from md")` and
  `has("components/public/PublicShell.tsx", "py-12 md:py-16", "PublicShell footer padding scale")`.
- [ ] **Step 2: Run, verify FAIL** — `npm run check:responsive` → FAIL on both new lines.
- [ ] **Step 3: Implement** — nav class `hidden items-center gap-8 lg:flex` → `hidden items-center gap-5 md:flex xl:gap-8`; desktop Login wrapper `hidden lg:block` → `hidden md:block`; mobile controls `lg:hidden` → `md:hidden`; mobile menu `lg:hidden` → `md:hidden`; footer `py-16` → `py-12 md:py-16`.
- [ ] **Step 4: Run, verify PASS** — `npm run check:responsive` exit 0.
- [ ] **Step 5: Playwright** — `/` and `/jobs` at 360 (hamburger present, menu opens), 768 (inline links + Login visible, no hamburger), 1440 (unchanged vs before). Overflow audit pass.
- [ ] **Step 6: Commit** — `git add frontend/src/components/public/PublicShell.tsx frontend/scripts/check-responsive-primitives.mjs && git commit -m "fix(frontend): show landing nav from tablet width"`.

### Task 2: Chatbot trigger + panel fit

**Files:**
- Modify: `frontend/src/components/public/Chatbot.tsx:184,387-405`
- Test: `frontend/scripts/check-responsive-primitives.mjs`

**Interfaces:**
- Consumes: Task 1 header (pill must not fight the new `md` header row).
- Produces: icon-only phone launcher; height-capped panel used by all later screenshots.

- [ ] **Step 1: Add failing assertions** — `has("components/public/Chatbot.tsx", "h-[min(33rem,calc(100dvh-7rem))]", "Chatbot panel fits short viewports")` and `has("components/public/Chatbot.tsx", 'hidden sm:inline', "Chatbot label hidden on phone")`.
- [ ] **Step 2: Run, verify FAIL.**
- [ ] **Step 3: Implement** — panel class `h-[33rem]` → `h-[min(33rem,calc(100dvh-7rem))]`, `bottom-24` → `bottom-20 sm:bottom-24`; launcher closed-state classes: add `max-sm:h-12 max-sm:w-12 max-sm:px-0` equivalent via conditional (closed && phone is CSS-only: use `h-12 w-12 rounded-full px-0 sm:w-auto sm:px-5` when closed) and label span `text-sm` → `hidden sm:inline text-sm`. Keep `aria-label` as-is (already "Open careers assistant").
- [ ] **Step 4: Run, verify PASS.**
- [ ] **Step 5: Playwright** — `/faq` 360 portrait: pill is icon-only circle, FAQ text not covered beyond the circle; open panel fits. `/` at 740×360 landscape: panel top edge inside viewport. 1440: pill + label unchanged.
- [ ] **Step 6: Commit** — `git add frontend/src/components/public/Chatbot.tsx frontend/scripts/check-responsive-primitives.mjs && git commit -m "fix(frontend): compact chatbot launcher and viewport-fit panel on phone"`.

### Task 3: landing-sections spacing + hiring-process columns

**Files:**
- Modify: `frontend/src/components/public/landing-sections.tsx` (`py-20` sections, HiringProcess:230)
- Test: `frontend/scripts/check-responsive-primitives.mjs`

**Interfaces:**
- Consumes: Task 1 shell.
- Produces: section rhythm every later page screenshot assumes.

- [ ] **Step 1: Add failing assertion** — `has("components/public/landing-sections.tsx", "sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5", "HiringProcess tablet columns")`.
- [ ] **Step 2: Run, verify FAIL.**
- [ ] **Step 3: Implement** — all `py-20` on landing sections → `py-14 md:py-20`; HiringProcess grid `md:grid-cols-5` → `sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5`. Leave BenefitGrid/LifeAtOxford/Announcements grids (verified OK in recon) untouched.
- [ ] **Step 4: Run, verify PASS.**
- [ ] **Step 5: Playwright** — `/` 360/768/1440, scroll to HiringProcess: 768 shows 3 readable columns, no text squeeze; 1440 unchanged.
- [ ] **Step 6: Commit** — `git add frontend/src/components/public/landing-sections.tsx frontend/scripts/check-responsive-primitives.mjs && git commit -m "fix(frontend): tablet columns and phone section padding on landing sections"`.

### Task 4: Home marquee columns, touch caption, hero CTAs

**Files:**
- Modify: `frontend/src/routes/_landing/index.tsx` (style block:64-106, hero actions:119-135, featured section:143)
- Test: `frontend/scripts/check-responsive-primitives.mjs`

**Interfaces:**
- Consumes: Task 3 sections. Produces: `.oxford-marquee-overlay` + `.mq-detail` classes other home work may reference.

- [ ] **Step 1: Add failing assertions** — needles: `"--row-cols: 2"`, `"@media (hover: none)"`, `"prefers-reduced-motion"`, `"w-full sm:w-auto"` in `routes/_landing/index.tsx`.
- [ ] **Step 2: Run, verify FAIL.**
- [ ] **Step 3: Implement** —
  - CSS: default `--row-cols: 2`; `@media (min-width:480px){ --row-cols:3 }`; `@media (min-width:768px){ --row-cols:5 }` (existing 768 gap rule stays).
  - Add class `oxford-marquee-overlay` to the hover overlay div (index.tsx:238) and `mq-detail` to its two middle blocks (253-269). Add CSS: `@media (hover:none){ .oxford-marquee-overlay{opacity:1;background:linear-gradient(to top, rgb(0 0 0/.78), rgb(0 0 0/.25) 55%, transparent)} .oxford-marquee-overlay .mq-detail{display:none} .oxford-marquee-overlay *{color:#fff !important; border-color: rgb(255 255 255/.35) !important} }` scoped to overlay only.
  - `@media (prefers-reduced-motion: reduce){ .oxford-marquee-track-left{animation:none} }`.
  - Hero buttons: add `w-full sm:w-auto` to both `Button` classNames (121, 126-131); `asChild` forwards the class to the inner Link, so each button goes full-width on phone. Leave the actions wrapper unchanged.
  - Featured section `py-24` → `py-16 md:py-24`.
- [ ] **Step 4: Run, verify PASS.**
- [ ] **Step 5: Playwright (touch context mandatory)** — `/` 360 touch: 2 cards across, caption gradient readable, poster still visible, title legible; 768 touch: 5 across with caption; 1440 mouse: 5 across, hover overlay unchanged (capture hover state via `page.hover` on first card). Skeleton state: block `/api` route in the run and capture — skeleton cards follow `--row-cols`.
- [ ] **Step 6: Commit** — `git add frontend/src/routes/_landing/index.tsx frontend/scripts/check-responsive-primitives.mjs && git commit -m "fix(frontend): responsive featured-jobs marquee with touch captions"`.

### Task 5: Jobs list card + drawer touch polish

**Files:**
- Modify: `frontend/src/routes/_landing/jobs.index.tsx` (poster:400-406, card padding:410, drawer close:347-354, skeleton:380)
- Test: `frontend/scripts/check-responsive-primitives.mjs`

**Interfaces:**
- Consumes: probe result — Step 0 below decides real-data vs intercept verification for Tasks 5–6.

- [ ] **Step 0: Probe backend** — `curl http://127.0.0.1:8000/api/...` landing jobs endpoint (path per `landingApi.jobs` in `frontend/src/lib/api.ts`). If unreachable, verification in Step 5 uses Playwright `page.route` intercept returning one fixture job shaped by `mapJob` (`frontend/src/lib/landing.ts:120-160`); note "real-data check pending" in the commit body.
- [ ] **Step 1: Add failing assertions** — needles in `routes/_landing/jobs.index.tsx`: `"h-52 sm:h-full"`, `"p-4 sm:p-6"`, `"h-9 w-9 place-items-center"` (drawer close).
- [ ] **Step 2: Run, verify FAIL.**
- [ ] **Step 3: Implement** — poster img `h-auto max-h-64` → `h-52 sm:h-full sm:max-h-none`; skeleton poster `h-44` → `h-52 sm:h-44` to match; card content `p-6` → `p-4 sm:p-6`; drawer close button class `rounded-full p-1` → `grid h-9 w-9 place-items-center rounded-full hover:bg-muted`. Pagination (474-515) verified OK in recon — do not touch unless Step 5 shows a defect.
- [ ] **Step 4: Run, verify PASS.**
- [ ] **Step 5: Playwright** — `/jobs` 360/768/1440 (real or fixture data): card stacks, poster capped, Apply full-width on phone; open mobile Filters drawer at 360, close via X (tap target ≥36px measured by audit). Overflow pass.
- [ ] **Step 6: Commit** — `git add frontend/src/routes/_landing/jobs.index.tsx frontend/scripts/check-responsive-primitives.mjs && git commit -m "fix(frontend): phone-sized job cards and 36px drawer close target"`.

### Task 6: Job detail breakpoint + apply-form order on mobile

**Files:**
- Modify: `frontend/src/routes/_landing/jobs.$jobId.tsx` (grid:189, header block:193-219, details:222-286, aside:290)
- Test: `frontend/scripts/check-responsive-primitives.mjs`

**Interfaces:**
- Consumes: Task 5 probe/intercept decision.
- Produces: final DOM order header → aside → details (mobile form-first-after-title).

- [ ] **Step 1: Add failing assertions** — needles: `"lg:grid-cols-[1fr_400px]"` in `routes/_landing/jobs.$jobId.tsx`, and absence check: file must NOT contain `"md:grid-cols-[1fr_400px]"` (mirror the existing negative check pattern at check script:31-36).
- [ ] **Step 2: Run, verify FAIL.**
- [ ] **Step 3: Implement** — grid `md:grid-cols-[1fr_400px]` → `lg:grid-cols-[1fr_400px]`; restructure children: header block (193-219 incl. gold rule) becomes first child `min-w-0 lg:col-start-1`; aside becomes `lg:col-start-2 lg:row-start-1 lg:row-span-2 lg:sticky lg:top-24` (replace `md:sticky md:top-24`); details block becomes third child `min-w-0 lg:col-start-1`. DOM order: header, aside, details. Desktop visual must match before-screenshot; if 1440 comparison shows moved spacing, revert restructure and keep breakpoint-only change, recording why in commit body.
- [ ] **Step 4: Run, verify PASS.**
- [ ] **Step 5: Playwright** — job detail (real id from `/jobs` or fixture intercept) at 360: apply form directly after title/poster, before Description; 768: single column, full-width text (no 272px squeeze); 1440: two-column identical to before (`responsive-before` has no detail shot — capture before-state first at Step 0 equivalent: screenshot current detail before editing).
- [ ] **Step 6: Commit** — `git add 'frontend/src/routes/_landing/jobs.$jobId.tsx' frontend/scripts/check-responsive-primitives.mjs && git commit -m "fix(frontend): apply form after title on mobile, two-column only at lg"` (single quotes required — unquoted `$jobId` expands as a shell variable).

### Task 7: About stats/timeline + FAQ pill row

**Files:**
- Modify: `frontend/src/routes/_landing/about.tsx` (stats:100-125, timeline:235-259), `frontend/src/routes/_landing/faq.tsx` (category pills ~146)
- Test: `frontend/scripts/check-responsive-primitives.mjs`

**Interfaces:**
- Consumes: Tasks 1–3 shell/sections.

- [ ] **Step 1: Add failing assertions** — needles: `"text-2xl sm:text-3xl md:text-5xl whitespace-nowrap"` in about.tsx; in faq.tsx: `"overflow-x-auto"` on the pill row container (assert exact current container class string you will set, e.g. `"flex gap-2 overflow-x-auto pb-1 sm:flex-wrap"`).
- [ ] **Step 2: Run, verify FAIL.**
- [ ] **Step 3: Implement** — About stat values: `text-3xl ... md:text-5xl` → `text-2xl sm:text-3xl md:text-5xl whitespace-nowrap`; labels `text-xs` → `text-[11px] sm:text-xs`. Timeline: wrap track in `relative` div, add `<div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-background to-transparent md:hidden" />` after track. FAQ pills container → `flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible` and each pill `shrink-0 whitespace-nowrap`.
- [ ] **Step 4: Run, verify PASS.**
- [ ] **Step 5: Playwright** — `/about` 360: stats fit one line each ("24 Hours" no mid-wrap), timeline fade visible, last year reachable by swipe/scroll; `/faq` 360: pills single row scrollable, no orphan second row. 768/1440 unchanged.
- [ ] **Step 6: Commit** — `git add frontend/src/routes/_landing/about.tsx frontend/src/routes/_landing/faq.tsx frontend/scripts/check-responsive-primitives.mjs && git commit -m "fix(frontend): about stats fit phone, timeline fade, FAQ pills single row"`.

### Task 8: Login stacking, show-password target, Turnstile width

**Files:**
- Modify: `frontend/src/routes/_login/login.tsx` (root:241, left panel:273, right panel:335, form:336, show-password:368-376, Turnstile wrapper:400-407)
- Test: `frontend/scripts/check-responsive-primitives.mjs`

**Interfaces:**
- Consumes: nothing.
- Produces: auth stacking pattern reset-password/forgot/OTP are checked against in Task 9.

- [ ] **Step 0: Measure Turnstile at 320px** — screenshot login at 320×700; if widget right edge ≤ viewport, assertion targets wrapper-only (`"overflow-x-auto"`); if it overflows, wrap Turnstile in `<div className="flex justify-center overflow-x-auto max-w-full [&>div]:origin-center [&>div]:scale-[0.82] min-[400px]:[&>div]:scale-100">` and assert `"scale-[0.82]"`.
- [ ] **Step 1: Add failing assertions** — needles in login.tsx: `"flex-1 items-center"` (right panel), `"grid h-9 w-9 place-items-center"` on show-password button (exact string set in Step 3), plus the one Turnstile string chosen in Step 0.
- [ ] **Step 2: Run, verify FAIL.**
- [ ] **Step 3: Implement** — left panel: remove `mt-auto` → add `shrink-0`, keep `lg:mt-0`; right panel: `mb-auto flex items-start ... pt-3 pb-9` → `flex flex-1 items-center justify-center ... py-6 lg:mb-0 lg:py-12` (drop `items-start pt-3`); form container `max-w-md sm:max-w-lg lg:max-w-md` → `max-w-md` (remove `sm:max-w-lg`); show-password button className → `"grid h-9 w-9 place-items-center text-muted-foreground transition-colors hover:text-foreground"` (FloatingInput rightSlot sits at `right-3`, input already `pr-10` — 36px button fits inside the existing h-12 input); Turnstile wrapper per Step 0.
- [ ] **Step 4: Run, verify PASS.**
- [ ] **Step 5: Playwright** — `/login` 320/360/768/1024/1440: 768 shows logo row on top + centered form ≤448px wide (before: logo off-screen); 360 unchanged visually except tap target; audit measures show-password ≥36×36.
- [ ] **Step 6: Commit** — `git add frontend/src/routes/_login/login.tsx frontend/scripts/check-responsive-primitives.mjs && git commit -m "fix(frontend): login stacks cleanly on tablet, 36px show-password target"`.

### Task 9: Forgot-password / OTP / reset-password verification pass

**Files:**
- Modify only if a defect is seen: `frontend/src/routes/_login/forgot-password.tsx`, `otp.tsx`, `reset-password.tsx`
- Test: `frontend/scripts/check-responsive-primitives.mjs` (only for defects actually fixed)

**Interfaces:**
- Consumes: Task 8 stacking pattern as reference. Produces: final auth screenshots.

- [ ] **Step 1: Playwright (seeded OTP)** — seed context per Verification protocol immediately before each `/otp` load. Capture `/forgot-password`, `/otp`, `/reset-password` at 360/768/1024/1440.
- [ ] **Step 2: Triage** — expected pass: forgot-password (verified OK at 360 in recon), OTP inputs (`flex-1 min-w-0 max-w-10/12`, otp.tsx:354), reset-password stacked form. Fix only defects actually visible (overflow, clipped control, unreadable overlap); each fix gets a Step-1-style assertion first, then implementation, then re-screenshot.
- [ ] **Step 3: Static gate** — `npm run check:responsive` exit 0 (with any new assertions from Step 2).
- [ ] **Step 4: Commit** (only if Step 2 fixed a defect; if none found, no commit — state "no defects" in the final report) — `git add <touched login files> frontend/scripts/check-responsive-primitives.mjs && git commit -m "fix(frontend): auth page responsive fixes from verification pass"`.

### Task 10: Legal-page verify-only pass + final gates

**Files:**
- Modify: none expected.
- Test: `npm run check:responsive`, `npm run build`

**Interfaces:**
- Consumes: Tasks 1–9. Produces: final verification matrix.

- [ ] **Step 1: Playwright legal pages** — `/terms`, `/privacy`, `/cookies`, `/support` at 360/1440: shell header/footer sane, no native-defect fixes (record observations only).
- [ ] **Step 2: Full matrix re-run** — all 10 in-scope routes (home, jobs, job detail, about, faq, contact, login, forgot-password, otp seeded, reset-password) at 360 touch / 768 touch / 1024 mouse / 1440 mouse into `.playwright-mcp/responsive-after/`; overflow audit zero non-excluded offenders everywhere.
- [ ] **Step 3: Static + build gates** — `npm run check:responsive` exit 0; `npm run build` succeeds.
- [ ] **Step 4: Report** — list residual risks: jobs pages if verified via fixture intercept (Task 5 Step 0), accepted sub-24px tap targets, any legal-page observations. No commit (no files changed); if legal screenshots prompted a shell fix, add it as a follow-up task before reporting done.
