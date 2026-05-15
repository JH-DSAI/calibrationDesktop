---
phase: 05-job-history
audited: 2026-05-14
baseline: 05-UI-SPEC.md (Phase 5 delta) + 02-UI-SPEC.md (Phase 2 baseline)
screenshots: not captured (no dev server detected on ports 3000, 5173, 8080)
registry_audit: skipped (no components.json / shadcn not initialized)
---

# Phase 5 — UI Review

**Audited:** 2026-05-14
**Baseline:** 05-UI-SPEC.md (Phase 5 design contract, additive delta over Phase 2 + Phase 4)
**Screenshots:** Not captured — no dev server detected. Audit is code-only.

---

## Pillar Scores

| Pillar | Score | Key Finding |
|--------|-------|-------------|
| 1. Copywriting | 4/4 | All frozen strings consumed verbatim; all copy contract literals present |
| 2. Visuals | 3/4 | Running badge uses Loader2 spin only — spec-mandated 6px pulse dot absent; Refresh spin lacks reduced-motion guard |
| 3. Color | 4/4 | Accent quota respected (8 slots), semantic palette correct, 2 spec-sanctioned arbitrary hex values |
| 4. Typography | 4/4 | Exactly 4 sizes (xs/sm/lg + implicit base) and 2 weights (normal/semibold); all roles correct |
| 5. Spacing | 3/4 | Frame padding correct (px-12 py-8); `minHeight: 48` on table rows uses inline style instead of Tailwind class; one w-[440px] arbitrary width in modal (spec-sanctioned) |
| 6. Experience Design | 2/4 | BLOCKER: createdAt sort is inverted — default `desc` shows oldest first. WARNING: clicking same active filter chip is a no-op instead of resetting to All. |

**Overall: 20/24**

---

## Top 3 Priority Fixes

1. **createdAt sort direction is inverted** — Users opening the History view see the oldest jobs at the top instead of their most recent runs. The `sortEntries` function hard-codes `b.localeCompare(a)` (descending/newest-first intrinsic order) then applies `sorted.reverse()` when `direction === "desc"`, producing oldest-first on the default sort. Fix: change the comparator to `a.createdAt.localeCompare(b.createdAt)` (ascending) and let the `direction === "asc"` branch return it as-is, or swap the comparator to be direction-aware: `(direction === "desc" ? b : a).createdAt.localeCompare((direction === "desc" ? a : b).createdAt)` — `src/renderer/src/components/history/HistoryTable.tsx` lines 61-62.

2. **Active filter chip re-click does not reset to All** — UI-SPEC §"Single-filter behavior": "Clicking the same active chip again or clicking All resets to show all." The implementation passes `setHistoryFilter` directly as `onChange`, so clicking an already-active "Done" chip calls `setHistoryFilter("done")` which is a no-op. Wrap the `onChange` call in HistoryView: `onChange={(next) => setHistoryFilter(next === historyFilter ? "all" : next)}` — `src/renderer/src/views/HistoryView.tsx` line 353.

3. **Running badge missing 6px pulse dot** — UI-SPEC motion spec #16 and §"Status badge color map": the running badge should contain both a spinning `Loader2` icon AND a separate 6px `animate-pulse` circle as the animated indicator. The current implementation omits the pulse dot entirely (only the `Loader2` with `animate-spin` is present). Additionally, the `Refresh` button's `animate-spin` class is applied without a reduced-motion guard (StatusBadge's `Loader2` correctly guards via `useReducedMotion()`, but the Refresh button does not). Add the pulse dot to `StatusBadge.tsx` running branch, and add a `useReducedMotion()` guard to the `RefreshCw` spin in `HistoryView.tsx` lines 297 and 329.

---

## Detailed Findings

### Pillar 1: Copywriting (4/4)

All copy contract literals from UI-SPEC §"Copywriting Contract — Phase 5" are present verbatim:

- "No jobs yet" — `EmptyState.tsx` line 55. PASS.
- "Start a new calibration job to see it here." — `EmptyState.tsx` line 58. PASS.
- "New job" CTA — `EmptyState.tsx` line 60 (via `Button` with label). PASS.
- "No {status} jobs." pattern — `EmptyState.tsx` line 73. PASS.
- "Show all" — `EmptyState.tsx` line 81. PASS.
- "Loading history…" — `HistoryView.tsx` line 345. PASS.
- "Refresh" — `HistoryView.tsx` lines 300, 332. PASS.
- "Reopen", "Delete", "Open folder" action buttons — `HistoryTable.tsx` lines 252, 279, 296. PASS.
- "Could not load job history" error heading — `EmptyState.tsx` line 99. PASS.
- "Try again" — `EmptyState.tsx` line 105. PASS.
- Frozen strings consumed from registry (not hardcoded in JSX):
  - `FROZEN_STRINGS.history_delete_confirm` split into heading/body — `DeleteConfirmModal.tsx` lines 34–41. PASS.
  - `FROZEN_STRINGS.history_running_cannot_delete` as tooltip — `HistoryTable.tsx` line 264. PASS.
- Reopen indicator chip copy — `ReopenIndicatorChip.tsx` lines 31–32: "Viewing past result" / "Viewing past log". PASS.
- Column headers STATUS, CREATED, MODE, ALGORITHMS, AGE, COUNTRY, ACTIONS rendered uppercase via CSS class `uppercase tracking-wide` in `HistoryTable.tsx` line 121. PASS.
- Status badge labels lowercase ("done", "running", "cancelled", "failed") per spec — `StatusBadge.tsx` lines 39, 55, 67, 81. PASS.
- "Cancel" and "Delete" modal button labels — `DeleteConfirmModal.tsx` lines 131, 139. PASS.
- "Job size: {X.X} MB" line — `DeleteConfirmModal.tsx` line 119. PASS.

No generic labels ("Submit", "OK", "Click Here") found.

The `DeleteConfirmModal` correctly splits the frozen string `history_delete_confirm` on `"? "` to produce `DELETE_HEADING = "Delete this job?"` and `DELETE_BODY = "This will permanently remove the job directory and all of its files."` (CR-01 iter-2 fix confirmed applied).

**No findings requiring remediation.**

---

### Pillar 2: Visuals (3/4)

**Passing items:**

- Tab underline shares `layoutId="tab-underline"` via `Tab.tsx` line 74 — History tab gains the sliding underline animation. PASS.
- ViewSwitcher wraps all 4 views in `<AnimatePresence mode="wait">` with matching `motion.div` opacity+y transitions — `ViewSwitcher.tsx` lines 37–90. PASS.
- Delete modal entrance: `scale: 0.96 → 1` + opacity `0 → 1` over 200ms, backdrop 150ms — `DeleteConfirmModal.tsx` lines 64–78. PASS.
- Delete modal reduced-motion: instant (`duration: 0`) when `useReducedMotion()` is true — `DeleteConfirmModal.tsx` lines 64–68. PASS.
- Visual hierarchy present: Serif heading vs. sans body, color differentiation between status states, header/table separation.
- `aria-sort` on sortable column headers (STATUS, CREATED, MODE) — `HistoryTable.tsx` lines 135, 147, 159. PASS.
- Action button labels always shown (not icon-only) — PASS.
- Focus ring inherited (`focus-visible:outline-jhu-heritage`) on all interactive elements — PASS.

**WARNING findings:**

**W-2-01: Running badge missing 6px pulse dot (motion spec #16)**
UI-SPEC motion contract item 16: "A 6px circle inside the `running` badge pulses: `animate-pulse` (CSS keyframes, 1500ms repeat). Suppressed under reduced motion: no animation, static dot. NOT applied to the whole badge or row — only the indicator dot inside the badge." `StatusBadge.tsx` running branch (lines 44–57) has only a `Loader2` icon with `animate-spin`. The separate 6px pulse-dot element is absent. The spinning `Loader2` conveys running state but does not fulfill the motion spec's `animate-pulse` indicator dot requirement.

**W-2-02: Refresh button animate-spin has no reduced-motion guard**
UI-SPEC §"Refresh button (loading state)": "Under reduced motion: icon static, no spin." `HistoryView.tsx` lines 297 and 329 apply `animate-spin` conditionally on `historyLoading` but contain no `useReducedMotion()` guard. `StatusBadge.tsx` correctly guards its `Loader2` spin with `const reduce = useReducedMotion()`. The Refresh button is inconsistent.

**W-2-03: ReopenIndicatorChip has no entrance animation**
UI-SPEC motion spec #15: "Same as banner entrance spec. One-time entrance when the chip first appears." `ReopenIndicatorChip.tsx` line 14 documents: "No motion animation in this component — parent AnimatePresence handles entrance if desired." Neither `ResultsView.tsx` nor `ProgressView.tsx` wraps the chip in an `AnimatePresence` block. The chip appears instantly without the specified `y: -8 → 0` + opacity entrance. This is a minor motion polish gap.

**W-2-04: Dead code — HistoryTable `showZeroFiltered` / `zeroFilteredStatus` props unused**
`HistoryTable.tsx` lines 41–43 declares `showZeroFiltered` and `zeroFilteredStatus` optional props, and lines 187–193 contains conditional rendering using them. `HistoryView.tsx` never passes these props; Case B is handled via an inline `<table>` + `<EmptyState variant="zero-filtered">` in `HistoryView.tsx` lines 360–379. The dead-code path inside `HistoryTable` is unreachable and could confuse future maintainers.

---

### Pillar 3: Color (4/4)

**Accent quota (Heritage Blue `#002D72`):**
- Used on active filter chip text (`text-jhu-heritage`) — `FilterChips.tsx` line 65. Within the 8-slot quota. PASS.
- Used on focus rings (`focus-visible:outline-jhu-heritage`) — inherited pattern, PASS.
- No new Heritage Blue uses beyond quota.

**Spirit Blue (`#68ACE5`):**
- Running badge border and Loader2 icon — `StatusBadge.tsx` lines 49, 52. PASS.
- Active filter chip border — `FilterChips.tsx` line 65. PASS.

**Gold (`#CFB87C`):** No new gold uses in History view surfaces — PASS. The top-bar title gold rule is the only gold element (inherited, within 2-per-view cap).

**Semantic colors correctly applied:**
- Done: `bg-green-50 text-green-700 border-green-300` — `StatusBadge.tsx` line 36. PASS.
- Running: `bg-[#EBF5FC] text-blue-700 border-jhu-spirit` — `StatusBadge.tsx` line 49. PASS. (Arbitrary hex `#EBF5FC` matches spec's "jhu-spirit @ 10% alpha ≈ `#EBF5FC`".)
- Cancelled: `bg-amber-50 text-amber-700 border-amber-300` — `StatusBadge.tsx` line 65. PASS.
- Failed: `bg-red-50 text-red-700 border-red-300` — `StatusBadge.tsx` line 78. PASS.
- Delete button (non-running): `border-red-500 text-red-600` — `HistoryTable.tsx` line 275. PASS.
- Delete button (running/disabled): `bg-gray-100 border-gray-200 text-gray-400` — `HistoryTable.tsx` line 274. PASS.
- Destructive confirm button: `bg-red-600` — `DeleteConfirmModal.tsx` line 136. PASS.
- Error banner: `bg-red-50 border-red-300 text-red-500` icon — `EmptyState.tsx` lines 92, 96. PASS.
- Active filter chip: `bg-[#F2F5FA]` (Heritage Blue @ 6% alpha) — `FilterChips.tsx` line 65. PASS. (Arbitrary hex matches spec.)

**Hardcoded colors:**
Two arbitrary hex values are present and both are spec-sanctioned:
- `#EBF5FC` in `StatusBadge.tsx` line 49 — documented in UI-SPEC as "jhu-spirit @ 10% alpha."
- `#F2F5FA` in `FilterChips.tsx` line 65 — documented in UI-SPEC as "Heritage Blue @ 6% alpha."

No rogue hardcoded colors.

**60/30/10 distribution:** View bg `#F9FAFB` (gray-50) for dominant; table container `bg-white` for secondary surface; accent restricted to quota slots. PASS.

**No findings requiring remediation.**

---

### Pillar 4: Typography (4/4)

**Sizes in use (Phase 5 history components):**

| Class | Pixels | Role | Spec |
|-------|--------|------|------|
| `text-xs` | 12px | Label — chip labels, column headers, action buttons, badge text | Specified |
| `text-sm` | 14px | Body — table cells, error messages, modal body, breadcrumbs | Specified |
| `text-lg` | 18px | Heading — "History" view title, modal heading, empty state heading | Specified |

Exactly 3 sizes used in Phase 5 new surfaces (xs, sm, lg). The 4th size (`text-2xl` / 24px for Display) is inherited from Phase 2 and not needed in Phase 5 surfaces. The spec allows 4 sizes total across the app; Phase 5 uses 3 of them. Within contract.

**Weights in use:**

| Class | Weight | Spec |
|-------|--------|------|
| `font-normal` | 400 | Body, Label, action buttons |
| `font-semibold` | 600 | Headings ("History", "No jobs yet", modal heading, error banner heading) |

Exactly 2 weights used. PASS.

**Font family assignments:**
- `font-display` (Source Serif 4 Variable): view title h2, empty state h3, modal Dialog.Title. PASS.
- `font-sans` (Inter Variable): all body text, labels, action buttons, filter chips, badge text. PASS.
- No `font-mono` rendering elements in Phase 5 (relative timestamp uses browser `title` attribute, not rendered monospace text). PASS.

**Heading role compliance:**
- "History" heading: `font-display text-lg font-semibold text-gray-900` — `HistoryView.tsx` lines 288, 320. PASS.
- "No jobs yet" heading: `font-display text-lg font-semibold text-gray-900` — `EmptyState.tsx` line 54. PASS.
- Modal heading: `font-display text-lg font-semibold leading-snug text-gray-900` — `DeleteConfirmModal.tsx` line 111. PASS.

**Label role compliance:**
- Column headers: `font-sans text-xs font-normal uppercase tracking-wide text-gray-600` — `HistoryTable.tsx` line 121. PASS.
- Filter chips: `font-sans text-xs uppercase tracking-wide` — `FilterChips.tsx` line 61. PASS.
- Job size line in modal: `text-xs text-gray-500` (not uppercase — spec: "sentence-style exception") — `DeleteConfirmModal.tsx` line 118. PASS.

**No findings requiring remediation.**

---

### Pillar 5: Spacing (3/4)

**Frame padding:**
UI-SPEC: `padding: 32px 48px` → Tailwind `py-8 px-12`. Implementation: `section.px-12.py-8` — `HistoryView.tsx` lines 286, 317. PASS.

**Filter chip row:**
`gap-4` (16px) between chips — `FilterChips.tsx` line 51. `py-3` (12px top/bottom) — line 51. `px-3 py-1` on each chip — line 62. `h-7` (28px) chip height — line 61. PASS.

**Table row height:**
UI-SPEC: "48px minimum." Implementation uses `style={{ minHeight: 48 }}` inline on `<tr>` — `HistoryTable.tsx` line 203. While functionally equivalent, the inline style deviates from the project's Tailwind-only styling convention. The equivalent Tailwind class `min-h-12` (= 48px in Tailwind v4 default scale) should be used instead to keep styles scannable via class audit. `min-height` on a `<tr>` also has limited browser support; `py-3` (12px × 2 = 24px) + `text-sm` (14px line-height 1.5 = 21px) = 45px natural height, requiring the explicit min-height to reach 48px. This works but is brittle.

**Modal width:**
`w-[440px]` in `DeleteConfirmModal.tsx` line 109 — this is an arbitrary Tailwind value, but the spec explicitly states "440px (`max-w-md`)" and `max-w-md` = 448px in Tailwind defaults, so the literal 440px as `w-[440px]` is the spec-accurate implementation. Acceptable.

**Modal padding:**
`p-8` (32px) — `DeleteConfirmModal.tsx` line 109. PASS.

**Table cell padding:**
`px-4 py-3` on all data cells — `HistoryTable.tsx` lines 206, 210, 218, 222, 226, 230, 234. PASS.

**Column widths:**
`w-28` (STATUS/MODE), `w-36` (CREATED), `w-24` (AGE), `w-32` (COUNTRY), `w-48` (ACTIONS), ALGORITHMS column without fixed width (flex-1 behavior via table auto layout). PASS.

**Action button spacing:**
`gap-2` (8px) between action buttons — `HistoryTable.tsx` line 236. PASS.
`h-7` (28px) height on all three action buttons — `HistoryTable.tsx` lines 243, 269, 287. PASS.

**WARNING findings:**

**W-5-01: Table row `minHeight` via inline style instead of Tailwind class**
`style={{ minHeight: 48 }}` on `<tr>` (`HistoryTable.tsx` line 203) breaks the project's Tailwind-only audit trail. Replace with `className="min-h-12"` and verify the desired height is achieved (`min-height` on `<tr>` is not universally supported — `py-3` padding on all `<td>` elements already achieves approximately 45px, which is within tolerance of the 48px target).

**W-5-02: Chip `space-y-4` stacking in HistoryView**
`HistoryView.tsx` uses `space-y-4` on the `<section>` container (`className="space-y-4 px-12 py-8"`) to stack header, chips, and table. The UI-SPEC §"Layout stack" describes discrete elements without a blanket `space-y` mechanism. The gap between the chip row and table is controlled by `space-y-4` = 16px (md token). The spec shows the chip row having its own bottom border separator. This is a minor implementation divergence — the filter chip row has `border-b border-gray-200` (`FilterChips.tsx` line 51) which provides the separator correctly; the `space-y-4` adds 16px gap above the table that is not explicitly specified. The visual result is plausible but not spec-verified without screenshots.

---

### Pillar 6: Experience Design (2/4)

**Passing items:**

- **Loading state:** `historyLoading === true` AND `historyEntries.length === 0` → "Loading history…" centered text — `HistoryView.tsx` lines 342–346. PASS.
- **Loading (refetch):** Refresh button `RefreshCw` spins when `historyLoading === true`; existing rows are NOT blanked (spec: "retain stale data until new data arrives") — `HistoryView.tsx` lines 296–300, 328–332. PASS.
- **Error state (Case C):** `historyError !== null` triggers early return with error banner above view, suppressing chips and table — `HistoryView.tsx` lines 272–313. PASS.
- **Error retry:** "Try again" calls `clearHistoryError()` then `fetchHistory()` — `HistoryView.tsx` lines 306–309. PASS.
- **Reopen-failed error:** `historyErrorJobId !== null` gates the "Open folder" ghost button in the error banner — `HistoryView.tsx` lines 273–283, per UI-SPEC §"Error Rendering Rules." PASS.
- **Empty state Case A (zero jobs):** Rendered when `historyEntries.length === 0 && !historyLoading` — `HistoryView.tsx` line 337. Clock icon, "No jobs yet" heading, body copy, "New job" CTA. PASS.
- **Empty state Case B (filter yields 0):** Rendered via inline table with column headers preserved — `HistoryView.tsx` lines 359–379. `EmptyState variant="zero-filtered"` with status-specific message + "Show all" ghost button. PASS.
- **Disabled states:** Delete button disabled on running rows with `aria-disabled`, `disabled`, `cursor-not-allowed`, `title` tooltip — `HistoryTable.tsx` lines 262–274. PASS.
- **Destructive confirmation:** Delete requires modal confirmation, Cancel gets initial focus — `DeleteConfirmModal.tsx` lines 100–102. PASS (T-05-03-01 mitigation).
- **Reopen mode indicator:** `ReopenIndicatorChip` rendered in ResultsView and ProgressView when `reopenedJobId !== null` — `ResultsView.tsx` lines 271–279, `ProgressView.tsx` lines 318–322. PASS.
- **D-10 running-row reopen guard:** `if (entry.status === "running") { setView("progress"); return; }` is the first statement of `handleReopen`, before any IPC call — `HistoryView.tsx` lines 139–142. PASS.
- **D-14 delete-of-reopened-entry:** Clears `currentResult`, `progressEvents`, and reopen slots, navigates away — `HistoryView.tsx` lines 233–239. PASS.
- **Optimistic delete:** Row removed before IPC resolves; restored on failure — `HistoryView.tsx` lines 217–229. PASS.
- **Auto-refetch:** `window.api.history.onRefetch` subscription triggers fresh `history:list` when a live job completes — `HistoryView.tsx` lines 103–106. PASS.
- **Reduced motion:** StatusBadge Loader2 spin and DeleteConfirmModal entrance both guard via `useReducedMotion()`. PASS.
- **Sortable column headers with `aria-sort`:** STATUS, CREATED, MODE have proper `aria-sort="ascending|descending|none"` attributes. PASS.
- **History tab always enabled:** No enablement gate applied to the History tab in `TopBar.tsx` lines 60–62. PASS.

**BLOCKER findings:**

**B-6-01: createdAt sort direction is inverted — newest jobs appear at the bottom by default**
`sortEntries` in `HistoryTable.tsx` lines 61–62 always sorts createdAt as `b.localeCompare(a)` (descending = newest first intrinsically), then line 72 reverses the array when `direction === "desc"`. The result: `direction="desc"` (the default, meaning "newest first") actually displays oldest first. Confirmed by simulation:

```
Default (createdAt, desc) — expected newest first:
['2026-05-12', '2026-05-13', '2026-05-14']  ← oldest first (WRONG)
```

Clicking the CREATED header to switch to "asc" displays newest first (also inverted from expected). The sort label shown in the UI's `aria-sort` attribute is also inverted relative to actual display order, creating a broken accessibility contract.

**Fix:** Change comparator to direction-aware:
```tsx
// HistoryTable.tsx lines 61-62 — replace with:
if (column === "createdAt") {
  return String(a.createdAt).localeCompare(String(b.createdAt)); // ascending (oldest first)
}
// direction === "asc" returns sorted (oldest first); direction === "desc" returns sorted.reverse() (newest first) — CORRECT
```

**WARNING findings:**

**W-6-01: Filter chip active-chip re-click does not reset to All**
UI-SPEC §"Single-filter behavior": "Clicking the same active chip again or clicking All resets to show all." `HistoryView.tsx` line 353 passes `setHistoryFilter` directly as the chip `onChange` handler. Clicking an already-active "Failed" chip calls `setHistoryFilter("failed")` which is a Zustand no-op (state unchanged). The user cannot de-select a chip by clicking it again — they must explicitly click "All."

**Fix in `HistoryView.tsx`:**
```tsx
// line 353 — wrap onChange with toggle logic:
onChange={(next) => setHistoryFilter(next === historyFilter ? "all" : next)}
```

**W-6-02: Refresh button animate-spin missing reduced-motion guard**
`HistoryView.tsx` lines 297 and 329 apply `animate-spin` conditionally on `historyLoading` but have no `useReducedMotion()` check. UI-SPEC §"Refresh button (loading state)": "Under reduced motion: icon static, no spin." `StatusBadge.tsx` correctly uses `const reduce = useReducedMotion()` (line 29) to suppress the Loader2 spin.

**Fix:**
```tsx
// Add near top of HistoryView function:
const reduce = useReducedMotion();
// Lines 297 and 329:
className={`mr-1.5 h-4 w-4${historyLoading && !reduce ? " animate-spin" : ""}`}
```

**W-6-03: ReopenIndicatorChip entrance has no animation despite spec requiring one**
UI-SPEC motion spec #15: "Same as banner entrance spec: `y: -8 → 0` + opacity `0 → 1` over 200ms `decelerate`." The chip component itself intentionally omits the animation (documented in its own comment), but neither `ResultsView.tsx` nor `ProgressView.tsx` supplies the expected `AnimatePresence` + `motion.div` wrapper. The chip appears instantaneously. Under reduced motion this is acceptable; under normal motion it deviates from the spec. This is a polish gap, not a flow-breaking issue.

**W-6-04: Dead code in HistoryTable — `showZeroFiltered` props path is unreachable**
`HistoryTable.tsx` lines 41–43 and 187–193 implement a `showZeroFiltered` / `zeroFilteredStatus` / `onShowAll` optional prop path for Case B empty-state rendering. `HistoryView.tsx` never passes these props — it handles Case B via an inline `<table>` at lines 360–379 instead. The dead code path in `HistoryTable` is unreachable and creates two divergent Case B implementations that could drift. Remove the unused props from `HistoryTable` or consolidate Case B rendering into `HistoryTable`.

---

## Registry Safety

Registry audit: skipped — no `components.json` found. Phase 5 uses no shadcn or third-party registry blocks. No vetting required.

---

## Files Audited

**Primary Phase 5 files:**
- `src/renderer/src/views/HistoryView.tsx` (407 lines)
- `src/renderer/src/components/history/StatusBadge.tsx` (87 lines)
- `src/renderer/src/components/history/FilterChips.tsx` (78 lines)
- `src/renderer/src/components/history/HistoryTable.tsx` (310 lines)
- `src/renderer/src/components/history/EmptyState.tsx` (129 lines)
- `src/renderer/src/components/history/DeleteConfirmModal.tsx` (150 lines)
- `src/renderer/src/components/history/ReopenIndicatorChip.tsx` (51 lines)
- `src/renderer/src/lib/history-format.ts` (193 lines)
- `src/renderer/src/components/TopBar.tsx` (87 lines)

**Integration files (surgical changes audited):**
- `src/renderer/src/components/ViewSwitcher.tsx`
- `src/renderer/src/views/ResultsView.tsx` (chip placement)
- `src/renderer/src/views/ProgressView.tsx` (chip placement)
- `src/renderer/src/components/Tab.tsx` (layoutId shared context)

**Planning artifacts read:**
- `.planning/phases/05-job-history/05-UI-SPEC.md`
- `.planning/phases/05-job-history/05-CONTEXT.md`
- `.planning/phases/05-job-history/05-REVIEW-FIX.md`
- `.planning/phases/05-job-history/05-01-SUMMARY.md` through `05-04-SUMMARY.md`
