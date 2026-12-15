# Dark mode readability: portal — design

Date: 2026-12-16. User instruction: proceed on recommendation without approval gates (standing rule from responsive batch).

## Intent

Every portal component (card, modal, text, icon, svg, button, dropdown,
searchbar, table, badge, chart) renders in colors fitted to the active theme
and readable in it. Dark mode first; light mode verified for no regression.

## What exists today (recon)

- Complete token system: `frontend/src/styles.css` has full `:root` and `.dark`
  ("Espresso & Champagne") semantic tokens, `@custom-variant dark`, dark
  refinements (card lift, popover rim/shadow, scrollbars, selection,
  placeholder, table header tint). Theme choice Light/Dark/System persisted in
  `osm-theme` (`lib/theme.ts`), applied pre-paint for portal paths only.
- Portal is the dark-capable surface. Landing/auth pages force light via
  `useLightOnly()` by design.
- Many components already carry `dark:` variants (EssStatusBadge, payslip
  document, applicant/recruitment/onboarding/core-hcm hotspots).
- Remaining defects are components bypassing tokens: light palette fills
  (`bg-*-100`, `text-*-600` without dark pair), arbitrary hex (`bg-[#faf6ef]`),
  `bg-white/*` inputs, hardcoded svg fills, pale badges.

## Scope calls (mine, per user's proceed-on-recommendation rule)

- Portal only (superadmin/admin/employee incl. ESS + modals + settings +
  profile). Landing/auth stay light-only per existing `useLightOnly` design;
  tokens already support them if that ever changes (follow-up, not this pass).
- Dark first: audit and fix dark rendering, then light spot-checks for regressions.

## Approaches considered

- A. Token audit + fix bypasses (chosen): keep existing tokens; migrate
  hardcoded colors to semantic tokens, add `dark:` pairs where a hue palette is
  semantically needed (status colors). Smallest diff, preserves brand.
- B. Redesign dark palette tokens — rejected: tokens already contrast-tuned;
  churn risks light-mode and brand drift.
- C. CSS filter/invert hack — rejected: breaks images, QR codes, print payslips.

## Fix rules

1. Prefer semantic tokens (`bg-card`, `text-foreground`, `bg-muted`,
   `text-muted-foreground`, `border-border`, `bg-popover`, token status colors).
2. Where a raw palette is semantically needed (status hues), pair every light
   class with a `dark:` counterpart one step lighter (existing pattern:
   `bg-amber-500/10 text-amber-600 dark:bg-amber-400/10 dark:text-amber-400`).
3. Intentionally-fixed colors stay: QR code container (must stay light to scan),
   print payslip/certificate (forced light in print CSS), brand maroon sidebar
   (already tokenized), chart series colors (tokenized vars `--chart-*`).
4. Icons inherit `currentColor` unless hardcoded hex — fix fills to `currentColor`/token.
5. Every fix: RED→GREEN static assertion in `check-responsive-primitives.mjs`
   where a stable needle exists, plus Playwright dark screenshot proof.

## Verification

- Playwright dark (`osm-theme=Dark`) screenshots: all portal pages superadmin
  1440 + 360, ESS sections + representative modals (add-applicant, add-new-hire,
  audit detail, leave/payroll modals), employee dashboard/ESS, admin my-ess.
- Readability audit script: flag visible text elements whose computed color
  contrast vs effective background < 3:1 (large text) / 4.5:1 (body) in dark.
- Light regression spot-checks at 1440 on touched pages.
- `npm run check:responsive` + `npm run build` green.

## Contrast waiver (recorded at final review)

Small semibold text in `--primary` on espresso and white text on
`--primary-strong` fills measure ~3.0–4.3:1 (below WCAG 4.5:1 body-text
threshold, above 3:1 large-text threshold). Accepted consciously: brand
crimson at higher lightness turns salmon and loses identity; all such text is
semibold ≥11px and was visually readable in every Playwright capture. Body
text in foreground/muted-foreground tokens passes 4.5:1. Revisit only with a
dedicated `--primary-text` token split.

## Risks

- Fresh MySQL datadir in `C:\mysql-data-theme` (ProgramData datadir ACL-denied
  after machine restart): migrate + seed import recreates hotel_hr; data may
  differ slightly from previous instance (seed-revision data).
- Contrast script false positives on text over images/gradients — eyeball flags.
