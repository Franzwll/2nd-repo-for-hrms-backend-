# Responsive fixes: landing + auth pages — design

Date: 2026-12-15
Approach picked by user: B — shared shell first, then pages, Playwright-verified per phase.

## Intent

Make every element of the landing pages (home, find jobs, job detail, about, FAQ,
contact) and auth pages (login, forgot password, OTP) adapt cleanly to phone,
tablet, laptop, and PC. No redesign. Desktop (`lg` and up) visuals stay as-is,
except where a shared component fix is invisible-or-better on desktop.

## Evidence base (Playwright MCP recon, 2026-12-14)

- 8 routes × 5 viewports (360, 390, 768, 1024, 1440): zero page-level horizontal
  overflow. Flagged elements were decorative and clipped by `overflow-hidden`.
- Screenshots: `.playwright-mcp/responsive-before/*-360b.png`, `*-768b.png`, etc.
- Real defects are usability, ranked:
  1. Home marquee: `--row-cols: 5` at all widths (`routes/_landing/index.tsx:64-76`)
     → ~60px cards, 10px text at 360px; job info is hover-only, unreachable on touch.
  2. Chatbot pill (`components/public/Chatbot.tsx:387`, fixed bottom-right) covers
     page text on phone; open panel height is fixed `h-[33rem]` (Chatbot.tsx:184),
     taller than landscape phone viewports.
  3. Job detail: `md:grid-cols-[1fr_400px]` (`jobs.$jobId.tsx:189`) leaves ~272px
     text column at 768px; apply form sits after all details in DOM → buried on phone.
  4. About: stat bar crams at 360px ("24 Hours" wraps); year timeline scrolls
     sideways with no affordance that more years exist.
  5. Jobs list: already responsive (mobile drawer < `lg`), but poster is up to
     256px tall on phone, card padding is desktop-sized, drawer close tap target small.
  6. Tablet (768px): nav is hamburger until `lg` (PublicShell); login form stretches
     full width and logo panel falls off-screen at 768px (`login.tsx:273,335`).
  7. Login: show-password tap target 16×16px. No other overflow found.
  8. Everywhere: `py-20`/`py-24` sections make phone pages very long; hero CTA
     widths uneven on phone.

## Goals / non-goals

Goals: no clipped or unreachable controls at 360px–1440px; readable type on phone;
the two named small controls (jobs drawer close, login show-password) reach ≥36px
tap targets (builder-check decision, user-approved: named-controls-only scope);
tablet (768–1023px) gets tablet layouts, not squeezed desktop or bare phone;
Playwright before/after screenshots for every touched page.

Non-goals: portal pages (admin/employee/superadmin), backend changes, visual
redesign, new dependencies, fluid-type-scale rewrite (approach C was rejected).

## Constraints

- Stack: TanStack Start + Tailwind v4 (`frontend/`). Breakpoints used: `sm` 640,
  `md` 768, `lg` 1024.
- Global preloader (`components/ui/preloader.tsx`, ~1.8s) overlays every full page
  load — verification must wait ~2.6s before screenshots.
- Jobs data comes from Laravel on :8000 (Vite proxies `/api`). Backend was down
  during recon → jobs list showed skeletons, job detail unverifiable visually.

## Plan by phase

### Phase 1 — Shared shell
- `PublicShell.tsx`: inline nav + Login button from `md` (smaller gap at `md`,
  `xl:gap-8` restore); hamburger/mobile menu `md:hidden`. Footer padding
  `py-12 md:py-16`.
- `Chatbot.tsx`: below `sm`, trigger becomes icon-only round button (label
  `hidden sm:inline`), `bottom-4 right-4`; panel height
  `h-[min(33rem,calc(100dvh-7rem))]`.
- `landing-sections.tsx`: section padding `py-14 md:py-20`; HiringProcess
  `sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5` (was `md:grid-cols-5`).

### Phase 2 — Home (`routes/_landing/index.tsx`)
- Marquee `--row-cols`: 2 below 480px, 3 at 480–767px, 5 at ≥768px (desktop unchanged).
  Skeleton uses same class → follows automatically.
- Touch info: `@media (hover:none)` shows a bottom-gradient caption (department +
  title + slots) on marquee cards; descriptive blocks hidden. Poster remains visible.
  No width bound: touch-primary devices at any width (incl. tablets) get the caption;
  mouse-primary desktop is unchanged.
- `@media (prefers-reduced-motion: reduce)`: marquee animation off.
- Hero CTAs: `w-full sm:w-auto` so both buttons share phone width.
- Featured section padding `py-16 md:py-24`.

### Phase 3 — Jobs list (`jobs.index.tsx`)
- Card padding `p-4 sm:p-6`; poster on phone capped `h-52` (skeleton matched);
  drawer close button ≥36px tap target.
- Inspect pagination block (below line 470) during implementation; fix only if a
  defect is visible in screenshots.

### Phase 4 — Job detail (`jobs.$jobId.tsx`)
- Grid `md:` → `lg:grid-cols-[1fr_400px]`. Restructure children so DOM order is
  header → apply aside → details; on `<lg` (single column) applicants see the
  form right after the title block, not after scrolling all details. Desktop
  visual order unchanged (verify by screenshot). Sticky aside becomes `lg:sticky`.
- No new sticky mobile bar (chatbot pill already occupies bottom-right).

### Phase 5 — About / FAQ / Contact
- About stats: value `text-2xl sm:text-3xl md:text-5xl whitespace-nowrap`;
  labels `text-[11px] sm:text-xs`.
- About timeline: add right-edge fade on `<md` over the scroll track so clipped
  years are discoverable. Track stays `overflow-x-auto`.
- FAQ category pills: single scrollable row on phone (`flex-nowrap overflow-x-auto`),
  wrap from `sm:` up.
- Contact: no structural change expected; re-verify map/columns after chatbot fix.

### Phase 6 — Auth (`_login/login.tsx`, `forgot-password.tsx`, `otp.tsx`, `reset-password.tsx`)

`reset-password.tsx` is included (user-approved at builder check): it shares the
auth layout pattern of forgot-password, so the same stacking fixes apply if its
markup shows the same defects. The four legal pages (`terms`, `privacy`,
`cookies`, `support`) are verify-only: screenshots after Phase 1 and at the end
to confirm shell changes didn't break them; defects native to those pages are
out of scope, recorded as observations.
- Login stacking: remove `mt-auto`/`mb-auto` squeeze at `<lg`; logo row on top,
  form panel `flex-1 items-center`, form capped `max-w-md` below `lg`.
  Desktop split panel unchanged.
- Show-password button: ≥36px tap target without visual change.
- Turnstile wrapper: never wider than viewport at 320px (scale-down below 400px
  if the widget overflows; confirm in implementation by measuring).
- OTP: inputs already fluid (`flex-1 min-w-0`). Verify at all widths with a
  seeded login context (see Verification); fix only defects actually seen.

### Phase 7 — Static guard
- Extend `frontend/scripts/check-responsive-primitives.mjs` with checks for the
  new contracts (marquee media queries, job-detail `lg` grid, chatbot panel
  height, shell `md` nav). `npm run check:responsive` must pass.

## Verification

1. Start Laravel (`php artisan serve` :8000) if MySQL (`hotel_hr`) is available so
   `/jobs` and job detail render real cards. If DB is unavailable, intercept the
   landing jobs API in Playwright with a fixture payload shaped like
   `frontend/src/lib/landing.ts` `mapJob` output — decide at implementation time
   by probing :8000 once.
2. Seed OTP login context in Playwright (sessionStorage keys read by `otp.tsx`)
   before loading `/otp`.
3. Per phase: Playwright screenshots at 360 / 768 / 1024 / 1440 for every touched
   route (wait out the 1.8s preloader), plus the overflow/tap-target audit script
   from recon re-run. Zero page-level horizontal overflow and zero clipped
   controls required to move on.
4. Touch contexts (builder call, settled at builder check): phone and tablet
   captures use touch emulation (`hasTouch/isMobile`) so `@media (hover:none)`
   actually matches — plain resizes keep `hover:hover` and the marquee caption
   would never render. Add one landscape phone capture (740×360) to prove the
   chatbot panel fits short viewports. Desktop captures stay mouse contexts.
4. `npm run check:responsive` and a production `npm run build` at the end.

## Known residuals (accepted, user-approved)

- Sub-24px tap targets remain where not named: chatbot feedback buttons (20px,
  `Chatbot.tsx:296,306`), OTP resend text button (`otp.tsx:384-391`). Not fixed
  under named-controls-only scope; revisit if a future pass wants a hard gate.
- Legal pages are verify-only (see Phase 6 note).

## Builder-check calls made by the author

- Touch verification (settled without asking): phone/tablet captures use touch
  emulation, plus one landscape-phone capture; desktop stays mouse context.
  Marquee caption applies at any width on touch-primary devices.

## Risks

- Marquee touch caption could reduce poster readability — check 360px screenshot.
- Job-detail DOM restructure could shift desktop spacing — compare 1440px
  before/after screenshots; revert to breakpoint-only change if layout moves.
- Backend/DB unavailability may force API-intercept verification for jobs pages;
  real-data check then remains a listed residual risk.
