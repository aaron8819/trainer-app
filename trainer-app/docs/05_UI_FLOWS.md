[Trainer 3 integrated preview and cutover checks](architecture/trainer2/STUDIO_UPGRADE.md) covers Today, planned time, barbell loading and progress review.

[V6 Today and Train](architecture/trainer2/V6_READINESS.md#today-and-train) covers the opt-in first-set preview, lineup, timing comparisons and return to an open session.

[V6 logger and recovery](architecture/trainer2/V6_READINESS.md#logger-and-recovery) covers the compact first set and retrying unconfirmed results.
[V6 Program, Progress and workout recap](architecture/trainer2/V6_READINESS.md#program-progress-and-workout-recap) covers week browsing, lift history and confirmed finishes.

Trainer2 real-owner access: [supported transition, empty Training home, epoch/session guarantees, disposable qualification and hosted execution/recovery procedure](architecture/trainer2/REAL_OWNER_EXECUTION.md).

Trainer2 bounded program variants and exact prescribed-load prefill: [definition provenance, recording conventions and recovery](architecture/trainer2/PROGRAM_SUPPORT.md).

# 05 UI Flows

## Optional unlogged workout warm-up

`PlanBuilder.tsx` exposes optional warm-up text for each recurring workout, applied to all
five weeks even when the exercise editor is scoped to one week. Clearing removes it.
`DraftEditor.tsx` supports the same text per occurrence for non-builder documents.
`draft.ts` bounds nonblank text to 2,000 characters; absence stays absent on old documents.
`plan-builder.ts` expands shared text, and `planning.ts` applies `setOccurrenceWarmup`
through the ordinary immutable draft revision path. No database migration is required.

`WorkoutWarmup.tsx` displays text before exercises in saved previews, draft review and the
active logger. The logger uses the immutable start snapshot's occurrence. Warm-up text has
no exercise or target identity, logging controls, completion requirement or progression effect.
This supports reminders such as supported Cossack squats without adding logged working sets.
Existing active plans cannot be edited through the draft editor and are not backfilled.

## Trainer2 navigation shell

`src/app/trainer2/layout.tsx` mounts the presentation-only `Trainer2Shell` for all
Trainer2 pages. V1 `AppNavigation` excludes only `/trainer2` and its descendants;
its remaining routes and presentation are unchanged. Trainer2 uses compact,
non-sticky desktop navigation and a mobile bottom bar with safe-area clearance.
The mobile bar uses decorative icons, muted labels and a green active underline.
Its 72px row plus the device safe-area inset is reserved once by the shell;
Training content adds ordinary spacing only. Keyboard-open state removes both
the bar and shell padding.
The existing visual-viewport signal hides the bar while a software keyboard is
open. Open workout logging on execution routes omits shell navigation and its
bottom clearance; the accessible Back to training link remains the return path.
Completed execution review and other screens retain navigation. Builder's fixed
actions reserve the bar's height; Logger's existing timer,
modal and deliberate set-scroll owners are unchanged.

Authenticated default Training entry opens the account's existing `Active` plan
directly; production `/` reaches this same entry through its existing rewrite.
Accounts with no active plan retain the plan list/empty state. Explicit
`view=program` retains the list, and builder, settings and direct plan URLs remain
intentional destinations. Training/Program expose **Program history** to reach the
account-wide list, with separate current/completed sections and saved-name/date
labels. Completed entries open the existing saved Program view and workout result
links without changing the active plan. This redirect uses persisted lifecycle; it does not activate,
replace, start or log anything. Session lifetime/renewal policy is unchanged.

Training and Program support an account without plans at `/trainer2` and
`/trainer2?view=program`. Saved plans retain existing `dev/drafts?planId=…`
destinations and Program's `view=program`; Builder uses `view=builder`. Settings
opens existing device access at `/trainer2/auth`, with minimal authentication
presentation, existing sign-out forms and a Training return link. Navigation
does not allocate, activate or start training state. All existing route and
account gates remain authoritative.

The shell receives destination context from the existing Builder/Workout
controllers and retains the last Builder bookmark during client navigation.
Same-plan Training/Program navigation keeps the existing keyed controller.
Logger link clicks reuse its retained-input guard; draft and pending-envelope
storage remains in its existing owners. No shell storage or command replay is
introduced. Physical iPhone/Safari and actual keyboard qualification remain
separate from Chromium viewport and visual-viewport-signal checks.

Saved-plan entry arms its initial read after mount replay, while retaining the
once-only draft initialization and existing unmount/read-generation protection.
This prevents a development Strict Mode client transition from discarding its
only initial read. The route, saved-plan read and initial workout read retain the
Training Home frame with in-place placeholders. No progress or workout controls
appear until validated data is ready; read failures retry in the same frame.
GET refreshes do not change browser history. Accepted saves still bookmark the
saved plan. Pending command recovery and the existing no-active-plan screen are
unchanged. Loading never submits a command.

Trainer2 load display and user load authoring use pounds only in Builder (including advanced fields), saved review, Program, Logger and History. No kg selector is exposed. Untouched legacy kg values and frozen snapshots remain internally intact; explicit load edits save lb with the same measurement meaning. See [program support and pounds-only presentation](architecture/trainer2/PROGRAM_SUPPORT.md).

Trainer2 approved Builder: [template-first authoring, focused sheets, overrides, recovery, review/activation and mobile verification](architecture/trainer2/BUILDER_DESIGN.md).

Trainer2 approved Logger presentation: [entry, timer, queue, history, recovery, finish and disposable preview](architecture/trainer2/LOGGER_DESIGN.md).

Trainer2 approved Home and Program presentation: [UI ownership, read-only inspection, prototype adaptations and local preview](architecture/trainer2/HOME_PROGRAM_DESIGN.md).

Trainer2 explicit current-week advancement: [command, cursor, final-week completion, migration/grants and coordinated reader recovery](architecture/trainer2/CURRENT_WEEK_SELECTION.md).


Trainer2 current-week selection: [eligibility, responsive Program, immutable start, migration/recovery and disposable verification](architecture/trainer2/CURRENT_WEEK_SELECTION.md).

Trainer2 session-added working sets: [execution ownership, immutable addition facts, command/swap/finish contracts, logger and local verification](architecture/trainer2/ADD_SET.md).

Trainer2 catalog coverage: [canonical adapter, frozen snapshots, qualification, inventory and verification](architecture/trainer2/CATALOG_COVERAGE.md).

Trainer2 set skipping: [durable command, lifecycle, finish/discard evidence, logger and local verification](architecture/trainer2/SKIP_SET.md).

Trainer2 training interface: [home, Program, compact logging, previous-performance read rules and local demo restart](architecture/trainer2/TRAINING_UI.md).

Trainer2 Skip Workout: [eligibility, audited resolution, endpoint, exact retry, UI and verification](architecture/trainer2/SKIP_WORKOUT.md).

Trainer2 empty execution discard: [lifecycle, command, retained attempts, fresh start and verification](architecture/trainer2/DISCARD_EMPTY_EXECUTION.md).

Trainer2 historical result correction: [command, immutable history, completed readback, permissions and verification](architecture/trainer2/HISTORICAL_SET_CORRECTIONS.md).

Trainer2 supports explicit finish, bound partial-work acknowledgement, completed readback and explicit next start; see [workout finish flow](architecture/trainer2/WORKOUT_FINISH.md).

Local Trainer2 executions support record, reload, correct and clear/re-record with preserved original targets and explicit conflict recovery. Execution routes now suppress V1 navigation. See [set result UI](architecture/trainer2/SET_RESULTS.md).

Trainer2 local activation: [current contract, immutable approval, instruction scope, API/UI behavior and verification](architecture/trainer2/ACTIVATION.md).

Trainer2 progression intent and revision-bound read-only review: [contract, ownership, behavior matrix and local verification](architecture/trainer2/PROGRESSION_REVIEW.md).

## Trainer2 sign-in

`/trainer2/auth` shows one-time setup, passcode sign-in, device session status, Sign out this device and Sign out every device. The passcode form uses POST; a Secure, HttpOnly, SameSite cookie keeps each device signed in through browser and app restarts until expiry or revocation. The page cannot provision a User or owner binding. The implementation supports local development and bounded hosted admission for the exact configured singleton owner with a valid device session. Hosted admission requires matching `hosted-test` build/runtime modes in Vercel Preview, the exact protected origin, matching owner configuration/binding, restricted connections, strict TLS and no legacy credentials; server authorization and same-origin POST checks remain mandatory. [Flow and protections](architecture/trainer2/PRINCIPAL_BOUNDARY.md).

Real-owner hosted access requires the separately authorized [execution and compatible recovery procedure](architecture/trainer2/REAL_OWNER_EXECUTION.md), including the operator binding transition and verified Preview configuration. Current operational state: no real-owner hosted transition has occurred. After setup/sign-in, `/trainer2` shows the account-scoped Training home; an empty account has an optional Create plan link and opening home creates no training state. This supported flow does not authorize a hosted transition or plan creation.

## Trainer2 developer draft loop

`/trainer2/dev/drafts` immediately shows an unsaved hypertrophy plan with five weeks and four ordered workouts per week. `DraftWorkbench.tsx` owns save/recovery state; `PlanBuilder.tsx` provides workout tabs, authored exercise selection, sets/reps/effort, optional advanced weights, weekly inspection and explicit week-only edits. The final week visibly reduces working sets. Edit schedule offers supported workout ordering and weekly effort changes. No weekdays are assigned.

Save plan uses CreateDraft initially and named EditDraft operations thereafter; a successful save bookmarks `?planId=...`. Reload reads the immutable saved plan without regenerating identities or overrides. Shared edits preserve independent week-only workouts. Restoring defaults previews what will be replaced. Review saved plan renders actual persisted prescriptions. Existing non-template drafts remain editable without fabricated recurrence links.

Uncertain saves offer exact-envelope Check again and block new edits. Confirmed saves with failed reads offer GET-only recovery. Stale conflicts require reload, comparison with the retained submitted plan, and explicit continuation. V1 navigation is hidden only on this demo route to keep Save usable on mobile. The demo warning and plan-editing capability limit stay visible. [Template contract, limits and local demo](architecture/trainer2/DRAFT_SLICE.md#scratch-editor-and-saved-review).

## Zero-load display

The shared frozen load-entry policy controls load-field visibility, performed-set blank/zero validity, zero labels, and positive-load coaching eligibility. Capability-backed zero displays as `Bodyweight` or `Machine default / no added load`; legacy zero remains a neutral numeric value.

## Post-workout Finisher

The server-only decision in `src/lib/operations/finisher-rollout.ts` owns all
Finisher exposure. Missing, malformed, and unexpected configuration keeps both
the completed-workout page and the post-save review from mounting
`FinisherExperience`; no Finisher loading, request, offer, control, timer,
history, or error state appears. The client receives only the server's boolean
decision and cannot enable the feature.

When the rollout is enabled and the existing completion request returns canonical `COMPLETED`,
`FinisherExperience` appears without delaying or reopening workout completion.
The component persists the offer before it displays one explained
recommendation, category-filtered browsing with preview, or finishing without
an add-on. Decline is a durable decision and survives refresh/remount. A
selected definition is not performed until the first work interval starts;
dismissed selections remain in history and a later choice uses a new execution
identity.

The mobile-first timer shows preparation, work, recovery, paused, substitution,
partial confirmation, and completed states. Each response aligns `serverTime`
to a monotonic client clock for display only; client wall-clock skew never
drives state transitions. A revision/boundary token permits at most one
non-overlapping `sync` mutation until the server returns a new revision.
Visibility recovery refreshes the pure projection before synchronization.
Each execution mutation gets one stable command UUID. The client reuses the
same UUID and exact request body for automatic network and server-error retries,
and generates a new UUID only for a new logical command.
Durable POST responses are merged before their clocks are applied. For the same
execution, a higher revision wins; equal revisions use later `serverTime` as a
deterministic tie-breaker; an older revision or another execution cannot
replace current state. Timer calibration changes only when that incoming result
is the selected authority. A delayed replay therefore cannot regress the
active segment, remaining/elapsed time, or terminal presentation, while a newer
POST or current GET projection still recalibrates normally.
Loads and commands share one latest-started request sequence. Success, failure,
and finalization may update visible data, error, loading, submission, or timer
calibration state only while that request is still current and the component is
mounted. A late load therefore cannot overwrite a newer command/load result,
surface an obsolete error, or clear state owned by the newer request.
The timer requests screen wake lock while running and exposes independent
opt-in sound/vibration controls with textual fallbacks.

End confirmation uses a labeled and described modal dialog, moves focus to the
safe continue action, supports Escape while no request is pending, restores the
trigger on cancellation, and moves focus to the resulting summary after
confirmation. A restrained polite live region announces segment/movement
changes only; timer ticks are not announced. Controls remain keyboard operable
and status does not rely only on color, sound, vibration, or motion.

Read projection and synchronization share the canonical terminal-outcome
resolver, so an elapsed timer reports the same completed, partial, or skipped
outcome that a later sync persists without writing during GET. Completed,
partial, entirely skipped, and dismissed-before-performance attempts
render truthfully in a separate Finisher section with
routine/category, outcome, completed/skipped/partially-performed/substituted
steps, exact active performed duration,
and optional difficulty only for performed outcomes. Failed automatic boundary
sync keeps one request in flight, releases the boundary token after rejection
or network failure, waits before retrying, and refreshes on stale conflict, so a
zeroed terminal timer cannot remain indefinitely ahead of persisted state. The
normal post-session review remains the main workout summary whether a Finisher
is declined, skipped, dismissed, or ended partial.

The execution flow still excludes plan-prescribed or multiple simultaneous
Finishers, AI-authored routines, lift-style logging,
EMOM/AMRAP/rep/distance protocols, Finisher-driven progression, main-workout
block conversion, pre-workout warm-ups, and mobility blocks.

## Finisher management

`/settings` links to `/settings/finishers`. The management page has Active and
Archived views. Active order is the exact personal order used by every newly
created workout offer; there is no separate availability toggle. Users can
create, duplicate, reorder, archive, restore, and delete their routines.
System routines show Customize, which creates a user-owned copy; they never
show direct edit or delete actions. Duplicate and Customize bind the request to
the immutable version displayed on the library card and require refresh if that
definition advances before the copy is created.

`/settings/finishers/new` and `/settings/finishers/[id]/edit` are mobile-first
ordered timed-step editors. They expose only the current timed engine fields,
show a live shared routine preview with the same duration/warning/step display
meaning used by `FinisherExperience`, and keep equipment hidden. Saving an edit
creates immutable version N+1; explanatory copy makes clear that frozen offers
and history retain the prior version. Stale-tab conflicts require reload rather
than client-side merging (`src/components/finishers/FinisherLibraryClient.tsx`,
`src/components/finishers/FinisherRoutineEditor.tsx`,
`src/components/finishers/FinisherRoutinePreview.tsx`).

## Workout-session revision flow

The logging session owns one current workout revision. Every successful runtime command replaces that state with the server-returned revision, and the next command or final save sends it as `expectedRevision`. The client never predicts a revision. A `409` leaves optimistic state unapplied and requires the existing refresh/reload recovery path.

Owner: Aaron
Last reviewed: 2026-03-17
Purpose: Canonical reference for current UI routes and core user flows implemented in the Next.js App Router.

This doc covers:
- Route-level UI map
- Core workflows for onboarding, generation, logging, analytics, templates, and program view
- UI to API boundary references

Invariants:
- Routes are defined by `src/app/**/page.tsx`.
- Workout detail and logging flows must stay consistent with workout status transitions.
- UI should consume API responses and avoid duplicating contract logic.

Sources of truth:
- `trainer-app/src/app`
- `trainer-app/src/components/LogWorkoutClient.tsx`
- `trainer-app/src/app/api/workouts/save/route.ts`
- `trainer-app/src/app/api/logs/set/route.ts`

## Route map
- `/`: dashboard (`src/app/page.tsx`)
- `/onboarding`: profile setup (`src/app/onboarding/page.tsx`)
- `/workout/[id]`: workout detail + receipt-first session summary (`src/app/workout/[id]/page.tsx`)
- `/workout/[id]/audit`: internal explainability audit surface (`src/app/workout/[id]/audit/page.tsx`)
- `/log/[id]`: logging workflow (`src/app/log/[id]/page.tsx`). AppNavigation marks the home (`/`) item active for all `/log/*` paths (`src/components/navigation/AppNavigation.tsx`).
- `/analytics`: analytics dashboards (`src/app/analytics/page.tsx`)
- `/templates`, `/templates/new`, `/templates/[id]/edit`: template management
- `/library`: exercise library (`src/app/library/page.tsx`)
- `/history`: paginated workout history with intent/date/mesocycle filters, derived week/session snapshot badges, and explicit deload labeling (`src/app/history/page.tsx`, `src/components/HistoryClient.tsx`)
- `/settings`: user settings (`src/app/settings/page.tsx`)
- `/program`: mesocycle/block/program dashboard (`src/app/program/page.tsx`)
- `/plans`: owner-scoped non-archived plan management, creation, activation, rename, and archive (`src/app/plans/page.tsx`)
- `/plans/[id]/review`: explicit generated-plan review and readiness finalization (`src/app/plans/[id]/review/page.tsx`)
- `/mesocycles/[id]/review`: mesocycle closeout review with frozen handoff summary plus live derived review metrics (`src/app/mesocycles/[id]/review/page.tsx`)
- `/mesocycles/[id]/setup`: editable next-cycle setup for a pending handoff draft (`src/app/mesocycles/[id]/setup/page.tsx`)

Route-purpose shorthand:
- `/` = today’s operational dashboard
- `/program` = live mesocycle and current-week decision support
- `/plans` = training-plan management and explicit active-plan selection
- `/history` = past session review and filtering
- `/analytics` = longer-term trend review

## Core user flows
- Home, Program, readiness, and workout generation resolve execution context from `User.activeMacroCycleId` through the canonical active-plan resolver. A pending handoff in an unselected macrocycle is not shown as a blocker.
- Plan Management lists non-archived Hypertrophy and Strength plans, labels plan type and selected state separately from lifecycle status, and exposes `PREPARING` review/finalization, READY-only activation, rename, and inactive-only archive. A selected completed plan uses neutral `Selected` / `Completed` language on management and review surfaces, retains view and editable-copy actions, and is not described as active or awaiting activation. Desktop navigation links directly to Plans; Program includes a touch-sized Manage plans action for mobile discovery.
- Creation starts with an outcome-focused Hypertrophy/Strength choice. Hypertrophy keeps its existing name/start/duration form. Strength adds concise emphasis, weekly frequency, time, equipment, and preferred-lift inputs while reusing saved experience and active limitations. The form explains the recognized anatomical areas and that an unrecognized active limitation must be updated before generation; a fail-closed response remains on Plan Management with that guidance, while recognized phrasing proceeds to review. Server validation remains authoritative. Both successful paths route to `/plans/[id]/review`.
- Strength review shows its emphasis, frequency, hard time/equipment constraints, and the proposed stable weekly sessions before finalization. Every exercise displays the exact frozen set count beside its identity, and each displayed estimate is no greater than the selected duration. `src/components/plans/PlanReviewView.tsx` owns this presentation and finalize interaction; the production route supplies the database-backed review read model, while the UI-audit adapter supplies contract-shaped in-memory data to the same component. Finalization makes either plan type READY but leaves the current plan selected until the user confirms `Make active`.
- Activation confirmation names the target plan. Loading, success, validation, stale-conflict, in-progress-workout, and archive-conflict feedback is announced in the plan-management surface; actions remain touch-sized and stack on narrow viewports.
- The development-only UI audit surface renders the real affected interactive components against contract-shaped in-memory fixtures. It is reached only when both the approved non-production fixture environment and an exact recognized `x-ui-audit-fixture` request header authorize the request. The dedicated route remains proxy-exempt to avoid authentication and persistence, so it independently enforces the same complete gate; neither query state nor a scenario environment variable authorizes it.
- Public Trainer branding and install-metadata assets remain proxy passthroughs when the UI audit header is present, so fixture pages render the production static logo and icons without entering fixture page routing (`src/proxy.ts`).

1. Onboarding/profile setup
- UI: `/onboarding`
- API: `POST /api/profile/setup`
- Onboarding/settings profile constraints no longer include session duration input; the form persists goal fields plus `daysPerWeek` and `splitType` (`src/app/onboarding/ProfileForm.tsx`, `src/app/settings/page.tsx`, `src/lib/validation.ts`).

2. Generate and save workout
- UI entry points: dashboard/template/intent components
- APIs: `POST /api/workouts/generate-from-template`, `POST /api/workouts/generate-from-intent`, `POST /api/workouts/save`
- `IntentWorkoutCard` and `GenerateFromTemplateCard` consume shared generation response types and pass session-level context through the canonical `selectionMetadata.sessionDecisionReceipt` flow described in `docs/01_ARCHITECTURE.md` (`src/components/IntentWorkoutCard.tsx`, `src/components/GenerateFromTemplateCard.tsx`, `src/components/log-workout/api.ts`).
- Template substitution suggestions, applied state, and dismissed state are placement-scoped, so repeated canonical exercises remain independent. Applying a suggestion starts canonical regeneration while retaining the last completed preview; Save is unavailable until regeneration settles. Only the response for the latest user intent may install workout, suggestion, metadata, or applied-substitution state. A stale success/failure is ignored, and a current failure leaves the last completed preview internally consistent and saveable.
- On Home, the recommended next-session `Start workout` action is the primary happy path: it calls the existing intent-generation route with the recommended intent/slot, saves the generated plan through `POST /api/workouts/save`, then navigates directly to `/log/[workoutId]`. The preview/manual-save flow remains available behind `Preview / Customize`.
- When the recommended workout has not yet been materialized, Home exposes a compact `Choose a different session` disclosure. Its ordered alternatives come from the same active-week remaining-slot resolver as recommendation/generation, exclude the recommended and performed slots, and disappear while another workout is incomplete. Selecting one submits its exact planned `intent + slotId` through the normal intent-generation and save path; it does not create template/custom-session semantics or rewrite the slot sequence. After that slot completes, recommendation ordering continues to select the earliest remaining slot.
- `IntentWorkoutCard` presents and saves generated exercises in `WorkoutExercise.orderIndex` order. For seeded mesocycles this keeps the Next Workout preview and eventual saved row order aligned with persisted `slotPlanSeedJson` even when CORE_COMPOUND and ACCESSORY roles interleave.
- Generation previews should render main-lift rep prescriptions with the range as primary copy and the interpolated `targetReps` as a secondary aim, using `src/lib/ui/rep-target-display.ts`; accessory range display remains range-only unless a surface explicitly opts into showing an aim.
- While a mesocycle handoff is pending, Home and Program replace generation/program controls with review CTAs, and the generation routes return `409` rather than silently creating training against a closed mesocycle boundary.
- Normal generation is now slot-aware. Home presets generation using the current runtime slot recommendation, and successful generation stamps canonical `sessionSlot` receipt metadata from truthful runtime slot identity for advancing seeded sessions, including off-order explicit-intent generation when the requested intent maps to an unresolved slot (`src/app/page.tsx`, `src/app/api/workouts/generate-from-intent/route.ts`, `src/app/api/workouts/generate-from-template/route.ts`).
- For an accepted exact V4 plan, Home/Program alternatives and generation consume the exact unresolved slots returned by the V4 schedule resolver. A valid skipped slot is removed from recommendation and the next unresolved slot becomes next. Malformed, stale, duplicate, or receiptless compatibility evidence produces the exact refresh blocker. While blocked, Home and Program suppress current-week headings, schedule progress, next-session/alternative claims, planned-week rows, deload timing, and projected completion instead of presenting counter-, performed-row-, dashboard-, or projection-derived fallback schedule state. Historical workout evidence may remain visible. Once every slot is resolved, the canonical lifecycle owner either completes a transactionally proven final finite V4 plan or returns a conflict that leaves the transaction unchanged; only a definitive non-V4 legacy record may retain the existing handoff path.

3. Log sets and complete workout
- UI: `/log/[id]`, `LogWorkoutClient`
- API: `POST /api/logs/set` (and `DELETE /api/logs/set` for log removal)
- Completion actions call `POST /api/workouts/save` with explicit action commands (`mark_completed`, `mark_partial`, `mark_skipped`).
- Live set logs are the only actions that start or advance the rest timer. Historical set editing is timer-neutral.
- The rest timer is persisted per workout in session storage and re-synced when the user returns to the in-progress log page for the same workout.
- The active log UI does not show a general elapsed session timer. Timer UI is limited to the rest timer, which remains UI/session-local and is not written to set logs, workout save payloads, receipts, seed replay, or planner/runtime policy.
- Active-set resume persistence is live-flow only. If the last viewed card was a logged historical set opened for editing, remount must normalize back to the current unresolved live set instead of reviving that logged set in a pseudo-live state (`src/components/LogWorkoutClient.tsx`, `src/components/log-workout/usePersistedWorkoutSessionUi.ts`).
- Exercise queue rows include an optional `Warmup` chip before `Set 1`. Selecting it opens the active card in warmup/ramp mode and saving writes a session-local performed set through `SetLog.setIntent=WARMUP`; it remains visible as a lighter recorded chip plus history/review performed reality, but it is excluded from prescribed work-set completion, calibration/progression anchors, and weekly/effective volume. The UI must not infer warmups from low load, first-set order, reps, or RPE.
- Queue browsing stays scroll-neutral: tapping an exercise row only expands/collapses that row. Active-card auto-scroll is reserved for explicit set-chip targeting and live auto-advance after a set log.
- Add Set is timer-neutral and focus-preserving for planned work: if unresolved original planned sets remain on that exercise, the active card returns to the first unresolved planned set; once planned sets are logged or skipped, Add Set focuses the new runtime-added set (`src/components/log-workout/useWorkoutLogState.ts`, `src/components/log-workout/useWorkoutSessionFlow.ts`).
- Exercise queue rows render compact target-muscle badges from the server-shaped `LogExerciseInput.muscleTags` / `muscleTagGroups` read model. That display is derived from canonical exercise muscle metadata plus the shared stimulus helper (`src/lib/ui/exercise-muscle-tags.ts`, `src/lib/ui/workout-sections.ts`) rather than component-level name heuristics; the queue component only styles the precomputed primary and secondary display groups.
- Log active-set, swap-preview, workout-detail, and completed-review rep target labels share the same range-first formatter so main hypertrophy lifts show the prescription range before the aim instead of collapsing to an exact rep requirement.
- Measurement-aware active sets use the frozen workout snapshot for controls and copy: bodyweight rows show reps only; barbell, implement, added-load, machine-display, and assistance rows use explicit labels. Machine display and assistance accept the entered display number without the pound quantizer; legacy rows keep the existing equipment-derived presentation.
- Logging supports runtime swap for unlogged workout rows, including planned, runtime-added, and closeout rows. The swap replaces the exercise in place for the current workout, keeps the same row/set identity and provenance, and labels the executed movement as a swap instead of creating a separate extra exercise (`src/app/api/workouts/[id]/swap-exercise/route.ts`, `src/components/LogWorkoutClient.tsx`, `src/components/log-workout/WorkoutExerciseQueue.tsx`).
- Swap preview is server-owned and the swap sheet now renders that exact post-swap prescription before confirm. `GET /api/workouts/[id]/swap-exercise-preview` resolves the exact replacement payload for the visible swap candidates from the same `src/lib/api` seam used by `POST /api/workouts/[id]/swap-exercise`, so preview and commit cannot diverge on reps, load hint, target RPE, rest, or id continuity (`src/app/api/workouts/[id]/swap-exercise-preview/route.ts`, `src/components/RuntimeExerciseSwapSheet.tsx`, `src/lib/api/runtime-exercise-swap-service.ts`).
- Swap discovery remains server-backed on `GET /api/workouts/[id]/swap-exercise`: opening the sheet returns the top eight ranked strict eligible candidates by default, and typed narrowing reuses that same route with `q` so the search space stays bounded by text relevance, then re-ranked by canonical swap eligibility and read-only lane-fit diagnostics before the client renders results. Typed search may preserve a top text-search hit in the bounded visible list only after that candidate passes strict/caution guardrails; caution-tier candidates still render server caution copy before preview/confirm, and the sheet sends the active query back to preview/commit for server revalidation. The client must not invent local lane rules or reorder candidates against the server-owned `swapLaneFitScore` / `swapFallbackTier` evidence (`src/app/api/workouts/[id]/swap-exercise/route.ts`, `src/components/RuntimeExerciseSwapSheet.tsx`, `src/lib/api/runtime-exercise-swap-service.ts`, `src/lib/api/exercise-library.ts`).
- After `POST /api/workouts/[id]/swap-exercise` succeeds, the log surface must restore the swapped exercise as the working context: replace the row in place, expand its owning section/row, assign the swapped active set through the existing logging session state, and reuse the canonical active-card jump path rather than leaving continuity to the sheet (`src/components/LogWorkoutClient.tsx`, `src/components/log-workout/useWorkoutSessionLayout.ts`).
- The Add Exercise sheet preview is server-owned. Recommended rows and visible typed-search rows hydrate their sets, rep range, RPE, rest, and optional load hint from `POST /api/workouts/[id]/add-exercise-preview`, which shares the same runtime-added accessory defaults seam used by `POST /api/workouts/[id]/add-exercise`; the client must not reuse `bonus-suggestions` estimates or hardcode fallback copy (`src/components/BonusExerciseSheet.tsx`, `src/app/api/workouts/[id]/add-exercise-preview/route.ts`, `src/lib/api/runtime-added-exercise-preview.ts`).
- For closeout workouts, the same Add Exercise sheet sources its recommendation shortlist from `GET /api/workouts/[id]/bonus-suggestions`, which now delegates closeout policy to `src/lib/api/closeout-suggestions.ts`. The sheet still treats those rows as advisory discovery only and separately hydrates the canonical runtime-added preview before the user adds anything (`src/components/BonusExerciseSheet.tsx`, `src/app/api/workouts/[id]/bonus-suggestions/route.ts`).
- Add Exercise search is server-backed and bounded. The sheet opens immediately with recommendation content, then issues typed queries to `GET /api/exercises/search` instead of hydrating the full library into client state first; search ranking stays owned by the exercise-library data seam (`src/components/BonusExerciseSheet.tsx`, `src/app/api/exercises/search/route.ts`, `src/lib/api/exercise-library.ts`).
- Swap and Add Exercise sheet mobile polish share the `src/components/ui/SlideUpSheet.tsx` primitive: the panel uses a bounded mobile viewport height, the body is the scroll container, bottom padding accounts for the iOS safe area, and search/results remain reachable with the keyboard focused or unfocused. Add Exercise still owns its mobile-safe search input sizing, 44px-class add tap targets, and reopen reset behavior locally in `src/components/BonusExerciseSheet.tsx`.
- After `POST /api/workouts/[id]/add-exercise` succeeds, the log surface must immediately restore the new working context: expand the runtime-added exercise row, assign its first set as active through the existing session-flow seam, and reuse the canonical active-card jump path so the logging editor is brought back into view without sheet-local scroll logic (`src/components/LogWorkoutClient.tsx`, `src/components/log-workout/useWorkoutSessionFlow.ts`, `src/components/log-workout/useWorkoutSessionLayout.ts`).
- When Add Exercise targets an exercise already in the current workout, the route prevents accidental duplicate logging. Unresolved planned same-exercise work directs the user back to the planned row; already-added same-exercise rows are blocked; resolved planned work can be added only through an explicit extra-work confirmation (`src/app/api/workouts/[id]/add-exercise/route.ts`, `src/components/BonusExerciseSheet.tsx`).
- Runtime-added exercise removal is a server-shaped capability. Rows with `capabilities.canRemove=true` show `Remove`; the client calls `DELETE /api/workouts/[id]/exercises/[exerciseId]`, then removes the row from local queue state, clears any removed-set draft/active references, and lets remaining-set counts recompute from the updated queue (`src/app/log/[id]/page.tsx`, `src/components/LogWorkoutClient.tsx`, `src/components/log-workout/WorkoutExerciseQueue.tsx`, `src/components/log-workout/useWorkoutSessionFlow.ts`, `src/lib/api/runtime-exercise-remove-service.ts`).
- If every set in the session is skipped, the footer completion path resolves through `mark_skipped` and the terminal state renders explicit skipped-session messaging with replacement/home actions instead of attempting a completed save path.
- `COMPLETED` and `SKIPPED` are immutable terminal results. Cross-terminal changes, `PARTIAL -> SKIPPED`, and skipping after performed logs return `409`; stale or same-terminal retries likewise require refresh and cannot replay a mutation over the committed terminal state.
- `mark_completed` is intent only. Save responses return canonical `workoutStatus`, and the logging flow must derive terminal UI state from that returned status.
- `mark_completed` can return `workoutStatus: PARTIAL` when unresolved sets remain; UI must treat this as a performed session result, not a hard error, and must not render the completed review path for that downgraded outcome.
- `mark_partial` is surfaced as a single footer-level "Leave for now" action once at least one set has been logged (`loggedCount > 0`). It persists a `PARTIAL` status without requiring all sets to be resolved first (`src/components/LogWorkoutClient.tsx`).
- Logging now includes a compact `Weekly Volume Check` checkpoint above the footer actions when `LogWorkoutCapabilities.showWeeklyCheck=true` and all non-runtime-added planned sets are resolved. The card stays tied to that checkpoint while the workout remains open, even if the user adds extra sets or a runtime-added exercise afterward (`src/app/log/[id]/page.tsx`, `src/components/LogWorkoutClient.tsx`, `src/components/log-workout/WeeklyVolumeCheck.tsx`).
- That checkpoint is server-driven from `GET /api/workouts/[id]/logging-weekly-volume-check`, which answers "if you finish now" by composing canonical week-to-date performed volume, persisted current-workout actuals so far, and projected remaining current-week sessions. The client only decides placement and visibility timing; it does not own weekly volume math (`src/app/api/workouts/[id]/logging-weekly-volume-check/route.ts`, `src/lib/api/logging-weekly-volume-guidance.ts`).
- The card is framed as a `Weekly projection` safety check, not a target-deficit prompt. It can surface MEV floor risk, an optional low-fatigue floor buffer, productive-zone/no-action rows, and near/over-MAV suppress-extra rows. Above-MEV but below-preferred projection does not recommend add-ons, and a fully covered projection renders compact `No add-ons recommended` copy.
- Plan writes remain non-terminal (`save_plan`) and do not finalize `COMPLETED|PARTIAL|SKIPPED`.
- The log page keeps the logging workflow focused on execution controls and no longer renders the receipt-first session summary card; workout detail remains the user-facing session summary surface, reached from the lower workout-options action rather than the log header (`src/app/log/[id]/page.tsx`, `src/app/workout/[id]/page.tsx`, `src/components/explainability/SessionContextCard.tsx`).
- When an active exact-identity existing-workout readiness snapshot is available for the workout being logged, the active set card may render display-safe prescription guidance from the app-owned readiness DTO: concise target/load calibration copy first, followed by compact human confidence, source, caution, and adjustment-range labels. The loader derives the current workout revision/prescription and evidence identity; it never falls back to a newer-looking row for another revision. The log UI must not parse audit artifacts, raw readiness contract rows, progression traces, mutation flags, or receipt fields to reconstruct this guidance, and the guidance must not change target prescriptions or log payloads (`src/lib/api/log-workout-execution-guidance.ts`, `src/app/log/[id]/page.tsx`, `src/components/log-workout/WorkoutActiveSetCard.tsx`).
- Load-calibration guidance may state the exact prior set/date, label a reduced-confidence legacy bridge as prior same-exercise history, or state that no calibrated load exists. An uncalibrated V4 set has no generic equipment `targetLoad`; the load field stays editable, manual entry remains the performed value, and existing later-set prefill and live coaching behavior are unchanged.
- The logging and exercise-library history sheets show genuine performed work for the exact canonical exercise even when older exposures have legacy-null or incompatible frozen measurement semantics. Each exposure keeps its own load display convention. Incompatible exposures remain visible and are labeled as excluded from current load-record calculations; the empty state appears only when no performed work qualifies. This read model does not weaken progression or load-calibration evidence rules (`src/lib/api/exercise-history.ts`, `src/components/library/PersonalHistorySection.tsx`).
- The workout detail summary remains receipt-first only while generated plan truth still matches saved structure. When `selectionMetadata.workoutStructureState.reconciliation.hasDrift === true`, the card is relabeled as original-plan context and shows an explicit truth-boundary note that the visible exercise list is the canonical current workout.
- Planned deload summaries are intentionally deload-first on workout-detail surfaces: they show visible `Deload` labeling, frame the session as lighter recovery work, and reassure the user that the next mesocycle re-anchors from accumulation rather than deload (`src/lib/ui/session-summary.ts`).
- Log/save/resume is explicitly fenced once a workout belongs to a closed mesocycle. Workouts under `AWAITING_HANDOFF` or `COMPLETED` remain reviewable, but the log page renders the closed-state reason and write routes reject further set logs or save attempts (`src/app/log/[id]/page.tsx`, `src/lib/workout-workflow.ts`, `src/app/api/logs/set/route.ts`, `src/app/api/workouts/save/route.ts`). The log page consumes `getLogWorkoutPageState()` for canonical mutability: editable pages mount `LogWorkoutClient`, completed/skipped pages render review-only navigation, and blocked workflows render blocker navigation.

4. Review workout rationale
- UI: `/workout/[id]` for the default user-facing session summary, `/workout/[id]/audit` for detailed explainability
- API: `GET /api/workouts/[id]/explanation`
- The route boundary is canonical in `docs/01_ARCHITECTURE.md`; this flow doc only records the implemented UX.
- Workout detail now renders the receipt-first session summary directly and no longer mounts the full explainability panel in the default flow (`src/app/workout/[id]/page.tsx`, `src/lib/ui/session-summary.ts`, `src/components/explainability/SessionContextCard.tsx`).
- When a runtime swap was executed, log/review surfaces should show the replacement with explicit `Swapped from ...` copy rather than `Added exercise` copy. The original generated plan still lives in the receipt/original-plan summary, while the visible exercise list is the canonical executed structure.
- `/workout/[id]` stays compact, but now leads with a post-workout hierarchy for performed sessions: `Session outcome` -> `Key lift takeaways` -> dedicated `Program impact` -> detailed set review, with `Next time` guidance emphasized in the summary and lift cards rather than repeated as a separate top-level program tile. This is the main user path and should answer "how it went / what it means / what happens next" before raw set-level trace.
- Post-workout review should prioritize material prescription-quality misses over routine progression wins. A target-too-high or target-too-low recalibration should surface even when the base action is hold, especially for main lifts where the performed anchor is materially below the written target despite clean in-range reps and manageable effort. The useful coaching message should be explicit about holding/rebuilding around the performed anchor rather than implying the written target should be repeated.
- Deload completion review is a deliberate exception to normal progression-first framing: the frozen review display should prioritize crisp execution, low fatigue, and leaving fresher rather than increase/hold/decrease judgment.
- Full workout detail renders the app-owned post-session review display DTO when available, using `loadCompletedWorkoutReviewReadModel()` and `PostSessionReviewCard`; the card may show performed-reality rows that label prescribed-set completion and target-vs-actual load/reps/RPE as performed as planned, under plan, over plan, or needing actuals. Runtime-added rows are labeled through the display DTO as session-local evidence and may show their own actual performed set count plus median reps/load/RPE when logged. It may also show compact recent trend groups such as repeated under-plan evidence, repeated over-plan evidence, stable as-planned execution, or missing-actuals patterns from performed-history-eligible exact-exercise rows. This is observational coaching copy only and must not parse contract rows or imply seed, plan, progression, or prescription mutations (`src/lib/api/completed-workout-review.ts`, `src/lib/api/post-session-review-display.ts`, `src/components/post-workout/PostSessionReviewCard.tsx`, `src/app/workout/[id]/page.tsx`).
- Immediate completed-workout review fetches the same app-owned `PostSessionReviewDisplayDto` through `GET /api/workouts/[id]/post-session-review` and renders `PostSessionReviewCard` as the sole default session conclusion. It does not fetch a second explanation summary. The set log remains available behind a disclosure, and the page links to the full workout review for the original structure and deeper detail.
- The active set card labels the generated load as a starting target and keeps performed load freely editable. After a completed working set, the existing coaching surface may show a numeric hold/one-step-up/one-step-down suggestion; accepting it is never required and no stretch load is persisted (`src/components/log-workout/WorkoutActiveSetCard.tsx`, `src/components/log-workout/useWorkoutSessionFlow.ts`, `src/lib/progression/load-coaching.ts`).
- Post-workout review distinguishes successful autoregulation from prescription error. A changed load with clean target reps/RPE is successful session evidence; likely-too-heavy/too-light wording requires supporting outcomes, and stronger systematic wording requires the same supported mismatch in at least two of the latest three comparable exposures.
- Reopening a completed workout displays the immutable exact review snapshot created at completion. The UI does not offer a current-policy toggle and does not recompute conclusions. Legacy-derived provenance remains diagnostic metadata rather than alarming primary copy; an integrity failure shows the existing unavailable state instead of fabricated conclusions.
- `PostSessionReviewCard` keeps the default review to four possible sections: session result, next-time changes, unusual or potentially incorrect evidence, and weekly impact. Completion accounting, exercise reconciliation, performed-reality rows, trends, calibration, and learning signals are supporting evidence behind a disclosure. Next-time recommendations appear once.
- Completion review and `/workout/[id]` no longer render `PostWorkoutInsights`, client-derived set-count summaries, or duplicate-log heuristics as parallel conclusions. Any material duplicate/reconciliation concern shown on those surfaces must come from the saved review display DTO.
- Canonical next-exposure action wording on those review surfaces now flows through `src/lib/ui/next-exposure-copy.ts`. If a surface is presenting canonical `increase | hold | decrease` next-session meaning, it should consume that formatter instead of inventing local action copy.
- Detailed explainability is intentionally separated into `/workout/[id]/audit`, which loads `WorkoutExplanation` and exposes the richer evidence panels for internal auditing (`src/app/workout/[id]/audit/page.tsx`, `src/components/WorkoutExplanation.tsx`, `src/components/explainability/ExplainabilityPanel.tsx`).
- The audit page uses the same summary card at the top, then splits into a session-level scan and an exercise drill-down (`src/components/explainability/ExplainabilityPanel.tsx`, `src/components/explainability/ExerciseRationaleCard.tsx`).
- `/workout/[id]/audit` is a per-workout explainability surface, not the recurring cross-workout CLI audit workflow. Recurring `historical-week`, `future-week`, `deload`, and `progression-anchor` review belongs to `docs/09_AUDIT_PLAYBOOK.md`.
- When mutation drift exists, audit-side planner and prescription surfaces are explicitly relabeled as original-plan evidence (`Original prescription trace`, `Original planner diagnostics`) instead of implying current saved-workout truth.
- Workout detail copy for prescription/load provenance now treats `PARTIAL` and `COMPLETED` as performed states through `src/lib/ui/session-overview.ts` and usage in `src/app/workout/[id]/page.tsx`.
- Workout detail reads session-level context through `parseExplainabilitySelectionMetadata()`, which parses both `sessionDecisionReceipt` and `workoutStructureState` from canonical persisted `selectionMetadata`; the log page uses that parser only for compact header slot identity (`src/app/workout/[id]/page.tsx`, `src/app/log/[id]/page.tsx`, `src/lib/ui/explainability.ts`).

5. Mesocycle closeout and next-cycle acceptance
- UI entries: `/`, `/program`, `/mesocycles/[id]/review`, `/mesocycles/[id]/setup`
- APIs: `PATCH /api/mesocycles/[id]/draft`, `POST /api/mesocycles/[id]/refresh-next-seed-draft`, `POST /api/mesocycles/[id]/accept-next-cycle`
- When the last deload session closes a non-final or legacy hypertrophy mesocycle, Home and Program switch into the existing explicit handoff state instead of auto-rolling. When a selected finite accepted-V4 plan completes directly, both pages resolve the completed active-plan context before invoking any handoff loader. Home shows neutral `Plan complete` copy plus view-only `COMPLETED | PARTIAL | SKIPPED` recent activity, excluding planned and in-progress rows; Program shows only the plan name, completed state, last close date, and a Plans CTA. Both suppress readiness, active schedule, generation, mutation-capable history controls, and handoff controls (`src/app/page.tsx`, `src/app/program/page.tsx`).
- `/mesocycles/[id]/review` is the closeout review page:
  - frozen handoff summary and canonical next-cycle design decision at the top
  - closeout adherence/progression/volume analysis recalculated from workouts tagged to that mesocycle without redefining the stored handoff recommendation
  - carry-forward output is presented as authoritative handoff policy, not a lightweight convenience summary
- `/mesocycles/[id]/setup` is distinct from review:
  - the frozen recommendation remains visible as the canonical handoff design basis
  - the editable draft is mutable and saved back to `nextSeedDraftJson`
  - the setup editor exposes ordered-flexible slot editing, split/session-count changes, and carry-forward action changes
  - the setup editor shows Efficient, Balanced, and Full capacity choices, marks Balanced as the no-preference recommendation, explains the recommendation, permits an explicit override, and keeps internal planner profile ids out of UI copy
  - the user must explicitly confirm four-day Upper/Lower before V2 refresh; changing split/session topology clears that confirmation, and the UI states that Efficient changes workload capacity rather than converting the mesocycle to three days
  - session-time copy is a priority estimate rather than a duration promise; refresh is required after choice/topology changes, and acceptance stays disabled until the persisted candidate matches the selected product choice
  - invalid `keep` carry-forwards are previewed inline when split/session edits remove their original session intent
  - next-cycle preview is server-owned: the page loads initial preview data from `loadMesocycleSetupFromPrisma()` and client-side draft edits refresh preview through `POST /api/mesocycles/[id]/setup-preview` without persisting the draft first
  - expanded preview slot plans are real projected successor session plans from the canonical handoff slot-plan projection seam, built from the same stored design basis used by accept rather than UI-local carry-forward composition
  - setup preview now carries a narrow canonical `slotPlanProjection` payload plus separate display-only slot labels and exercise-name decoration; UI reads the decorated display block but does not own slot-plan composition
  - repeated-slot labels in setup preview derive from canonical ordered slot-contract sequencing, not from parsing slot-id suffixes
  - immediately before the acceptance controls, the setup editor renders the persisted candidate's canonical four-state read-only result (`not_runnable`, `rejected`, `accepted_with_watch_items`, or `accepted`) plus each finding's severity, owner seam, smallest safe fix, and Week 1 requirement; this presentation delegates to the acceptance gate and does not score, repair, refresh, accept, or mutate the draft
- Acceptance flow semantics:
  - save draft first if needed
  - for Stage 1 capacity-aware drafts, call the explicit guarded `POST /api/mesocycles/[id]/refresh-next-seed-draft` action with the confirmed public choice to rebuild the persisted draft candidate from the corresponding production-eligible V2 policy; this does not accept the next cycle
  - call `POST /api/mesocycles/[id]/accept-next-cycle` with that same public choice; stale or absent capacity candidates fail closed
  - on success, return to `/program` with the new active mesocycle created
- Historical closeout remains reviewable after acceptance. Once the source mesocycle is `COMPLETED`, review stays available but setup editing is no longer surfaced.

6. Program and readiness loop
- UI: `/program`, readiness components
- APIs: `/api/program`, `/api/readiness/submit`, `/api/stalls`, `/api/periodization/macro`
- `/program` now loads a page-level server read model from `loadProgramPageData()` (`src/lib/api/program-page.ts`) for the active-mesocycle overview, current-week slot map, compact week-completion outlook, lower volume-details section, and advanced-actions availability. That page adapter composes existing canonical seams and does not change the shared dashboard-card route contract.
- Dashboard training status is rendered by `ProgramStatusCard` (`src/components/ProgramStatusCard.tsx`), a client component that replaces the former `TrainingStatusCard`. It supports historical week navigation: clicking a week pill fetches `GET /api/program?week=N` and re-renders the selected dashboard payload for that week without a full-page reload.
- `ProgramDashboardData` is now scoped to the shared dashboard card: `activeMeso`, `currentWeek`, `viewedWeek`, `viewedBlockType`, `sessionsUntilDeload`, `volumeThisWeek`, `deloadReadiness`, `rirTarget`, and `coachingCue` (`src/lib/api/program.ts`, `src/components/ProgramStatusCard.tsx`). `volumeThisWeek` rows also carry dashboard-only opportunity metadata.
- Current-week slot order on `/program` is server-owned. `loadProgramPageData()` composes `loadNextWorkoutContext()` plus canonical slot-runtime helpers to render one ordered slot row per weekly slot with canonical `uiState`, status copy, and volume-basis copy, instead of deriving slot consumption in the UI.
- Active-week custom-session visibility on `/program` is rendered through the same `OptionalWeekCompletion` presentation module as Home, separate from the ordered slot map. Previous-week optional-session cards remain outside that active-week module and attached to their original week (`src/components/OptionalWeekCompletion.tsx`, `src/lib/api/program-page.ts`, `src/app/program/page.tsx`).
- Previous-week optional-session cards on `/program` can still expose a hide action, which marks only the workflow dismissal metadata and then hides the card from the page read model without advancing slot sequencing or satisfying week-close deficit logic. The active-week optional module's hide action is UI-only.
- Current-week slot rows carry server-shaped planned exercises plus a compact per-slot projected contribution. The exercise list is page-owned in `loadProgramPageData()` and prefers accepted `slotPlanSeedJson` slot order, exercise names, and canonical `setCount` when resolvable; planned workout `WorkoutSet` counts and projected remaining-session exercises from `loadProjectedWeekVolumeReport()` are fallback sources only when the seed cannot safely answer. Completed slots still show seed `setCount`, not drifted runtime counts. Each row exposes `exerciseSource` as `persisted_slot_plan_seed`, `linked_workout_structure`, `projected_week_volume`, or `unavailable` so consumers can distinguish seed truth from fallback readouts. The Program page uses a single soft missing-details note instead of reconstructing plans client-side or repeating unavailable exercise placeholders. The contribution hint is derived only by matching each row's canonical `slotId` to `loadProjectedWeekVolumeReport().projectedSessions[*].slotId`, then reading that session's `projectedContributionByMuscle`. The shaped summary shows the top three positive contributors with `+N more` for hidden contributors. Missing matches render no contribution rather than borrowing another slot's projection.
- `/program` also renders a compact forward-looking `weekCompletionOutlook` from the same page read model. Projection math remains owned by `loadProjectedWeekVolumeReport()` (`src/lib/api/projected-week-volume.ts`), while the Program page adapter narrows that audit-shaped output into assumption copy, server-owned status counts, filter badges, full display rows, and a compact default list using `classifyMuscleOutcome()` (`src/lib/api/muscle-outcome-review.ts`) plus shared weekly-muscle status labels. Tier A rows are grouped as Primary drivers and own the hard projected landing summary; Tier B rows render as Support targets; Tier C rows render as Secondary targets with non-blocking language. Implicit rows such as Front Delts are hidden by default unless actual volume exists or debug audit output explicitly includes implicit rows. The page then applies client-only badge filtering over the preclassified primary-driver payload without formatting, refetching, or re-bucketing outcomes locally.
- Dashboard `Target RIR this week` and phase coaching copy are read from the canonical block-aware lifecycle seam used by generation (`resolvePhaseBlockProfile() -> getRirTarget()`), not from UI-local week heuristics or hardcoded phase-to-RIR mappings.
- `ProgramStatusCard` renders weighted weekly volume from server-provided display strings (`weightedSetsLabel`, `targetLabel`, `deltaLabel`, optional `landmarkContext`, `statusLabel`, `statusDescription`, and `badges`) and treats raw `directSets` / `indirectSets` as contextual structural copy only (`Raw sets: 13 direct, 4 indirect`). It groups rows by server-provided `dashboardGroup`: Primary drivers render first and own hard-target summary chips, Support targets render separately, Secondary targets render below with soft-range/non-blocking copy, and implicit rows stay hidden unless included because actual volume exists. The component does not format or classify MEV/MAV/MRV thresholds, priority tiers, or soft ranges locally (`src/lib/api/program.ts`, `src/components/ProgramStatusCard.tsx`, `src/components/ProgramStatusCard.render.test.tsx`).
- `ProgramStatusCard` separates server-owned weekly volume status from live current-week opportunity copy. Each card shows the server weekly-status chip plus a lighter current-week-only `Today:` advisory derived from `opportunityState` (`Today: room for more`, `Today: optional`, `Today: covered`, `Today: go lighter`). Historical week views still hide the live-only `Today:` advisory because the current server model uses present recency/readiness context rather than historical replay.
- On `/program`, the compact `VolumeSnapshotSection` renders the default Weekly Volume Snapshot from the active `volumeThisWeek` rows already loaded for the Program page. It summarizes primary/support counts, shows only actionable primary/support rows on the compact watch list after performed volume starts landing, keeps early active-week zero-volume copy calm, and points users to the in-page full dashboard for target inspection without recomputing weekly status locally.
- Program-card `Today:` copy and deload copy are intentionally advisory snapshot framing, not canonical next-session guidance. The UI should preserve that weaker tone unless those surfaces are later rewired to canonical decision seams.
- The per-muscle breakdown sheet explains weighted accounting explicitly: weighted sets count toward the weekly target, raw direct/indirect sets remain structural context, and each contributor row renders `raw sets x exercise weighting = weighted contribution` using the shared weekly-volume read model.
- Historical `ProgramStatusCard` browsing now renders block badge, week/progress chrome, `rirTarget`, coaching cue, and volume rows from the same selected payload. Live-only deload countdown/banner chrome is intentionally hidden while browsing history because deload readiness remains a current-week signal.
- The home page loads next-session / resume-workout helpers separately through `loadHomeProgramSupport()` (`src/lib/api/program.ts`) instead of treating them as part of the shared dashboard-card contract.
- `/` now composes its page-local presentation through `loadHomePageData()` (`src/lib/api/home-page.ts`): one primary decision module with concise server-owned reason labels, a server-owned `primaryAction`, a concise continuity section (`last completed -> next due`) with slot-aware identity descriptors and a server-owned summary line when canonical data exists, compact active-week context, optional operational exception cards, the shared compact `ProgramStatusCard`, and a 3-row recent-activity preview. Active-week progress is shaped from the actual current-week performed advancing-session count supplied by `loadHomeProgramSupport()` (`src/lib/api/program.ts`), while the next-due label remains delegated to canonical next-session resolution. Required generation is represented as `primaryAction.state="planned"` with `mode="generate"` rather than a separate UI state.
- Home pre-session readiness is an explicit manual workflow. When a next workout/start action exists and no valid active exact-identity `preSessionReadinessCard` is loaded, Home shows a compact `Check readiness` action that posts to `POST /api/pre-session-readiness/prepare` and refreshes the page. Home does not generate readiness on page load and does not select snapshots by creation time. Equivalent retries reuse the same snapshot; changed workout, seed, readiness, or projection evidence requires a new exact identity. The visible readiness card is display-only from `HomePageData.preSessionReadinessCard` via `HomePreSessionReadinessPanel`, and Start Workout remains available whether readiness exists or not. The card leads with the DTO-provided workout preview, renders target effort once, suppresses generic focus copy, shows only structured optional add-ons with reason/guardrail, keeps Load Calibration limited to resolver-proven persisted-placement load guidance for saved workouts, separates weekly over-volume and fatigue-watch guidance into Avoid and Fatigue Watch sections, and never truncates readiness guidance behind `+N more`. Invalid or ambiguous placement correlation omits the affected occurrence-specific preview/watch rows. The log page consumes the same rows strictly by persisted workout-exercise ID and never recovers them by canonical exercise ID or display name. Weekly closure add-ons come only from `doseClosure.decisions[status=eligible]`; suppressed and no-valid-candidate rows feed Avoid/watch copy, and the UI does not infer final opportunity or substitute an exercise name.
- Home and Program current-week surfaces use the active mesocycle runtime slot sequence as their session-name owner. The Home recommendation, alternatives, and Active Week checklist plus Program's next-workout card and weekly rows prefer each slot's persisted authored label and retain the existing identity-label fallback for legacy slots without one; current-week workouts only determine status (`Completed`, `Next`, `Upcoming`, `In progress`, or `Skipped`) by stable slot identity. They do not derive the expected week or session name from generic template intent when persisted slot identity is available.
- `loadHomeProgramSupport()` also returns `eligibleAlternativeSessions` for the Home generation card. This is a presentation-ready projection of canonical unresolved slot snapshots, not a second schedule or eligibility source.
- Home active-week optional completion is composed through `OptionalWeekCompletion`, which renders server-provided `detail`, `actionLabel`, `actionMethod`, `actionHref`, and `canDismiss` from the page/read model. Prior-week optional-session availability remains outside that active-week module so it is not mixed with current-week gap-fill context (`src/components/OptionalWeekCompletion.tsx`, `src/lib/api/program.ts`, `src/lib/api/home-page.ts`, `src/app/page.tsx`).
- The unified active-week module has UI-only hide/show state scoped to the active week. It does not call workflow dismissal, week-close dismissal, or mutate deficits/lifecycle state.
- Home and Program both hard-stop into handoff UI when a mesocycle is `AWAITING_HANDOFF`. The normal dashboard and cycle controls are replaced with review/setup entry points until the next cycle is explicitly accepted.
- If the user intentionally ends an `ACTIVE_DELOAD` block before all scheduled deload sessions are performed, the explicit API action is `POST /api/mesocycles/[id]/finish-deload`. It skips only unperformed remaining deload workouts, freezes the normal handoff artifacts, and moves the mesocycle to `AWAITING_HANDOFF` without creating performed logs or inflating deload completion counters. A future UI control should call that route rather than saving fake completed deload workouts.
- Program -> Advanced Cycle Actions exposes `End mesocycle early` for an active accumulation cycle. The confirmation calls `PATCH /api/program` with `action=end_early`; the lifecycle owner skips only untouched materialized incomplete workouts and preserves performed history and counters. A proven final finite accepted-V4 plan becomes `COMPLETED` without handoff artifacts or fabricated future workouts; a definitive non-V4 record retains the existing `AWAITING_HANDOFF` behavior, while failed V4 proof rolls back the skips and returns a conflict. Starting a successor remains a separate explicit action.
- The closeout review labels this path as ending early during accumulation, shows planned duration separately from performed training weeks/sessions, reports that no deload was performed, and treats unperformed weeks as adherence context rather than dosage deficits. Exercise trends remain exposure-count-qualified observations rather than full-block progression claims.
- `currentWeek`, `viewedWeek`, lifecycle RIR, and weekly volume targets are duration-aware: accumulation spans `durationWeeks - 1`, and the final week is deload instead of assuming a fixed 4+1 structure.
- `ProgramStatusCard` remains the shared program/volume card for Home (`src/app/page.tsx`) and the reusable detailed card surface (`src/components/ProgramStatusCard.tsx`). `/program` renders the compact `VolumeSnapshotSection` first, then exposes the full `variant="volumeOnly"` weekly volume dashboard inside an expandable section so historical week navigation, source labels, and per-muscle breakdown affordances remain available without leaving Program.
- `/program` no longer gives prime page real estate to a recent-session table. History review remains the responsibility of `/history` and the canonical workout-list summary contract in `src/lib/ui/workout-list-items.ts`.
- Recent Workouts (`src/components/RecentWorkouts.tsx`) and History (`src/components/HistoryClient.tsx`) now share the same workout-list summary contract and display helpers from `src/lib/ui/workout-list-items.ts` for status labels, intent labels, exercise/set count copy, explicit optional-session labeling, and explicit `Deload` badges. The read model treats a mesocycle as execution-active only when both its plan-local `isActive` flag and `User.activeMacroCycleId` match, so switched-away workouts remain historical and do not expose Resume actions. History mesocycle filters include the owning plan name and supported plan type so retained Strength and Hypertrophy rows from inactive or archived plans remain distinguishable. Manual optional workouts render as `Manual session` instead of falling back to a generic workout label. Dismissed manual optional sessions are filtered out of Home recent activity, while history can still label them as `Dismissed` for auditability. Both still render the same derived week/session badge from `sessionSnapshot` via `src/lib/ui/workout-session-snapshot.ts`. Planned workouts show this badge immediately upon plan-save because the save route now snapshots mesocycle context for new plan writes.
- Home intentionally uses `RecentWorkouts` only as a non-destructive preview surface: count chrome and delete actions are hidden there, and the section links into `/history` for full review/management rather than acting as a second History page.
- Slot-aware session labeling is now shared across Home, log/detail review, History, Recent Workouts, and session summary surfaces. Workout-list projections resolve the receipt's persisted slot ID against the workout-associated mesocycle slot sequence and prefer its authored label; legacy underscore slot ordinals and then generic intent remain safe fallbacks. The projection does not reconstruct historical names from current planner state (`src/lib/ui/session-identity.ts`, `src/lib/ui/session-summary.ts`, `src/lib/ui/workout-list-items.ts`).
- Workout logging keeps the current prescription primary and exposes a compact `History` action beside the active exercise name. It opens the shared mobile slide-up sheet with the last exact-exercise exposure, distinct lifetime records, and three recent representative sets; loading/error/empty states never block set logging. The same `PersonalHistorySection` remains available from `/library`. Representative sets and record calculations are descriptive performed-history context, not canonical progression interpretation or a comparison between today’s target and history (`src/components/log-workout/WorkoutActiveSetCard.tsx`, `src/components/library/PersonalHistorySection.tsx`, `src/lib/api/exercise-history.ts`).
- `/mesocycles/[id]/review` may render a compact `Execution calibration` block from `MesocycleReviewData.derived.weeklyRetroCalibration`, which is adapted inside `src/lib/api/mesocycle-review.ts` from app-owned post-session performed-reality rows and the weekly retro calibration contract. The page hides empty/no-history calibration states and renders only server-provided display copy; it does not parse weekly-retro audit artifacts, receipts, seed/runtime data, or planner diagnostics.

## Optional gap-fill flow
- Normal week close no longer presents an optional gap-fill/closeout card from target deficits. Home and Program treat `resolution=AUTO_DISMISSED` rows as review evidence, not actionable or blocking optional work.
- Completed scheduled weeks should therefore roll forward automatically when no real lifecycle/data blocker exists. Final accumulation week transitions to deload without requiring gap-fill dismissal.
- Historical or manually-created optional gap-fill/closeout rows still use the strict receipt-backed classifiers and non-advancing save semantics. If a pending row is linked to user-confirmed optional work, the legacy create/dismiss paths may still resolve that workflow without changing slot sequencing.
- Weekly target deficits should surface through review/readout surfaces such as Program volume snapshots, projected-week outcome rows, and weekly-retro audit output. UI copy should frame below-target or above-MEV gaps as coaching evidence, not mandatory work.
- Labels and week/session mapping for existing optional sessions still use canonical strict classifiers for `Gap Fill` / closeout titles, target-muscle subtext, and snapshot-first week/session badges.

## Supplemental deficit flow
1. User invokes supplemental generation from `IntentWorkoutCard` using the existing BODY_PART intent path (`src/components/IntentWorkoutCard.tsx`).
2. Generate action calls `POST /api/workouts/generate-from-intent` with:
  - `intent=body_part`
  - `supplementalDeficitSession=true`
  - `targetMuscles`
  The route owns canonical receipt stamping through `attachSupplementalSessionMetadata()` and enables `supplementalPlannerProfile` before returning `selectionMetadata` to the client unchanged (`src/app/api/workouts/generate-from-intent/route.ts`, `src/lib/ui/selection-metadata.ts`).
3. Planner behavior stays inside the normal BODY_PART pipeline but narrows to small accessory-first patch sessions:
  - single target -> `1-3` exercises
  - multi target -> `2-4` exercises
  - uncapped requests default to `maxGeneratedExercises=4` and `maxGeneratedHardSets=8`
  - selection prefers target-primary, non-main-lift, lower-fatigue work
  - remaining-deficit-aware set caps reduce small patches to `1-2` sets when little weekly deficit remains
4. Save action calls `POST /api/workouts/save`, where strict supplemental classification forces `advancesSplit=false` even if the payload requests otherwise.
5. User-facing meaning:
  - use this to patch a weekly deficit
  - use this to add weak-point work
  - use this to add extra stimulus when recovery allows
  - the session counts for weekly volume and recovery
  - the session does not advance the split
  - the session does not affect load progression or progression anchors
6. Labels:
  - workout lists and history surfaces render the session as `Supplemental`
  - the normal intent/session summary still reflects the BODY_PART intent, but optional-session labeling comes from the strict supplemental classifier (`src/components/RecentWorkouts.tsx`, `src/components/HistoryClient.tsx`, `src/lib/ui/workout-list-items.ts`)

7. Analytics review
- UI: `/analytics`
- APIs: `GET /api/analytics/summary`, `GET /api/analytics/volume`, `GET /api/analytics/muscle-outcomes`, `GET /api/analytics/recovery`, `GET /api/analytics/templates`
- The analytics overview now consumes `GET /api/analytics/summary` directly to show training-consistency metrics first (`this week`, `4-week average`, `training streak`, `weeks at target`), with workout totals and selection-mode telemetry demoted to secondary context (`src/app/analytics/page.tsx`, `src/components/analytics/AnalyticsSummaryPanel.tsx`).
- Analytics routes now expose explicit `semantics` metadata describing their counting vocabulary and time windows (`src/lib/api/analytics-semantics.ts`, `src/app/api/analytics/**/route.ts`).
- Volume analytics remains intentionally separate from the program dashboard:
  - `/program` volume is mesocycle-week scoped for decision support
  - `/analytics` volume is rolling ISO-week charting for trend review
- The Volume tab now defaults to weighted effective-set interpretation for landmark comparisons. Direct and combined set-count modes remain available as structural context, but MEV/MAV/MRV references are only shown in effective-set mode to avoid conflating raw set counts with weighted lifecycle targets (`src/components/analytics/MuscleVolumeChart.tsx`).
- `/analytics` also includes `Muscle Outcome Review`, a current-week table that compares actual weighted effective stimulus against the MEV floor, preferred target, and MAV/cap landmarks. Above-MEV/below-target rows render as below preferred rather than failure (`src/components/analytics/MuscleOutcomeReviewPanel.tsx`, `src/lib/api/muscle-outcome-review.ts`).
- The Recovery tab is framed as `Muscle Stimulus Recency`, not a recommendation surface. It explains how recently each muscle was meaningfully stimulated and includes a compact 7-day weighted-stimulus timeline for pattern review (`src/app/analytics/page.tsx`, `src/components/analytics/MuscleRecoveryPanel.tsx`).
- Analytics recovery remains a rolling 14-day SRA-style recency view from performed sessions rather than a training prescription or dashboard score.
- Dashboard opportunity is a separate abstraction from analytics stimulus recency: it is driven by weekly target pressure, recent local weighted stimulus, and optional fresh readiness modulation rather than raw recovery percent.
- Template analytics now distinguishes generated, performed, and completed template workouts instead of treating one completion percentage as the only usage signal.

8. Cross-surface navigation simplification
- Desktop primary navigation includes `/program` in addition to `/`, `/history`, and `/analytics`; the mobile bottom navigation is limited to `/`, `/program`, `/history`, `/analytics`, and `/settings` to keep the core mobile IA compact (`src/components/navigation/AppNavigation.tsx`).
- Shared surface-purpose metadata lives in `src/lib/ui/app-surface-map.ts`, and `SurfaceGuideCard` uses it to show adjacent surfaces without duplicating route-purpose copy in multiple page-local implementations (`src/components/SurfaceGuideCard.tsx`).
- Settings links from Training Preferences to `/library`, and the Analytics Templates tab links to `/templates`, so the routes removed from mobile bottom navigation remain reachable through contextual surfaces.
- Home keeps the operational actions for “what should I do now?”, while `/program`, `/history`, and `/analytics` each include a short cross-linking guide to reinforce “where should I go next?” without duplicating the home dashboard’s operational role.

## Pre-session capacity choice

The home intent card shows `As planned` and `Short today` before workout creation. Selecting Short requests a fresh server-authored preview with exact removed exercises/set count, retained-protection copy, an estimated duration, and the statement that omitted work will not automatically move. Switching back regenerates the transient full preview. The decision locks when the workout row is created.

Readiness and capacity appear in separate cards. Older/unsupported plans, already streamlined sessions, pain/equipment conflicts, and post-start attempts use specific fail-closed copy without exposing manifest, revision, or hash internals.
## Custom hypertrophy plan flow (default off)

With the rollout enabled, Plan Management groups Active, Drafts, Ready, and Other plans. Custom hypertrophy creation offers “Build it myself” for 2–6 sessions, “Generate a starting plan with V2” for the supported four-session Upper/Lower start, and “Author week by week” for an explicit Draft V2. All routes open the version-aware responsive editor. When the rollout is disabled, the weekly option and custom draft navigation remain absent.

The editor autosaves the complete draft with visible Saving, Saved, and failed/Retry states. It supports session rename/focus/add/remove/reorder and exercise add/select/swap/remove/reorder, role/target edits, and working sets. Exercise swapping preserves role, target, sets, and order. Normal selection ranks favorites when existing preference data is present; “search all” relaxes semantic suitability only, never equipment or confirmed-limitation safety. A search-all choice that does not satisfy the preserved role/target intent remains a Plan Health blocker until the exercise or intent is changed. Initial load and every successful autosave include server-derived Health for the exact saved revision and authoritative context. Local edits retain the prior assessment with an explicit stale/updating label. The broad display-assessment identity installs all visible Health changes even when warning confirmation scope is unchanged; replay-bound scope refresh is tracked separately and never substitutes for display freshness. Equipment, limitation, or preview-context drift without a matching refreshed response keeps the installed assessment stale; catalog edits that leave authoritative evaluated Health unchanged do not. Request generation and revision checks prevent an older autosave or V1 regeneration response from replacing newer Health or clearing stale state. Draft V1 has no exercise placement identity, so regeneration never attempts a structural merge: the action remains disabled until autosave is fully current, then a synchronous handler lock rejects every plan-name, session, exercise, intent, and working-set mutation while the disabled fieldset supplies visual/accessibility feedback. Success installs the exact authoritative returned draft/revision with no follow-up autosave; failure preserves the prior saved draft/revision and unlocks editing. Context drift keeps Health unavailable and refreshes, while navigation/unmount prevents all late installation. If the response is lost after commit, the next stale edit/retry receives CAS refresh guidance; reloading installs the committed revision without automatically replaying regeneration. Make-ready stays disabled until Health is available for the saved revision and current context. Navigation remounts state by plan ID so one draft cannot reuse another draft's assessment or scope.

The weekly editor configures 1–52 contiguous weeks subject to reserving the last week for an optional deload. For the supported four-accumulation-plus-final-deload topology, compact exercise rows lead with a recognized progression summary, role, deload behavior, classification, and recommendation status. `Edit progression` opens a responsive sheet for base sets/reps, standard, stable, or custom accumulation effort, reduced, maintained, omitted, or preserved-custom deload behavior, and an explicit five-week result preview. Existing custom rows are labeled rather than silently normalized; applying a replacement requires confirmation. `Advanced weekly exceptions` retains the exact sets, exact/range reps, RIR range/non-applicability, and deload-only omission controls, with differing weeks surfaced as exceptions. Other valid week topologies keep the exact editor and disable pattern commands rather than inventing a generalized pattern.

Current-session bulk mode is explicitly selected and previews the exact per-week before/after rows for every chosen exercise before applying. Bulk effort progression changes only the Week 1–4 RIR fields; each existing weekly set count and complete exact/range reps value remains authoritative and unchanged. `Keep each Week 5 row` preserves that row exactly. Other bulk deload policies change only the Week 5 status/set-count fields stated by the selected policy and preserve existing Week 5 reps and RIR whenever the row remains prescribed. Custom weekly rows skip by default; overwriting them is a separate confirmed action that preserves their weekly set/rep exceptions. Preview and apply consume the same materialized rows. A bulk apply is one local draft edit and therefore one normal autosave/CAS cycle. Durable undo is intentionally deferred because no revision-aware undo contract exists; exact row-level preview and custom-row protection are the current safety boundary.

Exercise addition remains exercise-first: the editor shows the inferred Primary/Secondary/Supporting summary and commits the inferred internal intent, complete weekly prescription, and frozen recommendation baseline atomically. Only valid contextual intent choices are shown, multiple Primaries are allowed, deviations from a frozen baseline show `Customized`, and baseline-free legacy/replaced rows show `Manual`. Reset confirms that customized values will be replaced and restores the frozen baseline as one edit. Exercise replacement preserves intent and prescriptions, clears exercise-specific recommendation provenance, and offers only explicit recommendation reapplication.

Numeric text remains temporary UI state until it forms a valid placement prescription; while malformed, autosave pauses and shows `Incomplete — not saved`, preserving the last saved draft. Prescription inputs are keyed by placement, reset revision, week, and phase. Reorder and exercise replacement retain `placementId`; adding a placement creates a new UUID. Back serializes the exact latest valid draft before navigating. The preview panel is unavailable while changes are malformed or unsaved, then shows server-derived blockers or the normalized plan and hash. A saved eligible plan exposes Finalize only for the supported four-session, four-accumulation-plus-final-deload profile and current Health context; the request confirms the exact preview hash and, only when important warnings exist, transports the exact current server scope after showing those warning details. Display-only coaching, informational-volume, or non-gating estimate refreshes install without forcing a new confirmation of unchanged important warnings. A missing or mismatched response installs the returned current assessment, explains that the plan or authoritative context changed, and requires a separate new confirmation action. It never silently retries or confirms a refreshed warning set. A cached editor that still sends `warningsConfirmed` receives explicit `409 PLAN_FINALIZE_CLIENT_STALE` guidance to refresh/reload; neither `true` nor `false` can authorize finalization. Success returns to Plan Management where the existing READY activation action applies.

Plan Health presents blocking safety, important warnings, coaching notes, and estimated weekly volume as separate expandable sections with text severity labels. It shows counts, the saved revision, safe affected names, and explicit stale/unavailable states without exposing issue codes, UUIDs, raw scope hashes, or limitation text. Important warnings state that confirmation applies only to their exact material presentation and the replay-bound saved prescription/context. Approximate direct/effective sets, frequency, compound-derived uncertainty, optional reference ranges, and non-gating session estimates use neutral informational wording and no target-filling visualization; they remain fresh and visible but never add or invalidate a confirmation gate, including when important warnings also exist. There is no perfect-plan score and no automatic plan change. Make-ready requires transactionally recomputed blockers to be resolved and asks for exact-scope confirmation only for important warnings; coaching and informational entries remain visible without an approval gate. Health refreshes use `aria-live`, do not move focus, and keep 44px tier controls at mobile widths. Success returns to the immutable review surface; activation is a separate action. Ready, Active, and Completed custom plans expose Create editable copy only when an unambiguous source mesocycle's current accepted revision contains lossless semantic intent; V4 copies also preserve the accepted weekly prescription and measurement contract. Completed cards retain View plan, editable copy, and inactive-only archive actions, while another READY plan remains explicitly activatable.

Trainer2 in-progress logging uses one active-set editor above an exercise queue. Selection and confirmed advancement are presentation state, not performed evidence. See [active-set rules and recovery](architecture/trainer2/TRAINING_UI.md#active-set-logging); `ActiveWorkout.tsx` owns selection and `SetResultRow.tsx` retains the existing result-command path.

## Trainer2 exercise swapping

Trainer2 active exercises offer Swap beside History, full-library search/equipment filter, reviewed target preview and Return to original while every set remains untouched. Retained input and exact pending requests survive cancellation/reload; advisory rest is unchanged. See [exercise swapping](architecture/trainer2/EXERCISE_SWAP.md).

Swap and History share the same button dimensions. Swap disappears once any set for that exercise has a result revision or an explicit skip. The exercise queue identifies the original and replacement for session-only swaps, or notes Return to original. Completed-workout review exposes an ordered Exercise swap history, including intermediate replacements and restores, from the existing immutable swap records.


Trainer2 execution-local Add exercise ownership, identity, command, UI and migration/recovery requirements are documented in [ADD_EXERCISE.md](architecture/trainer2/ADD_EXERCISE.md).

Trainer2 equipment recording: Builder captures identified machine starting resistance separately from added plates; Logger and history preserve that snapshot. See [equipment-recording extension](architecture/trainer2/PROGRAM_SUPPORT.md#equipment-recording-extension).

Trainer2 exercise headings use exact reviewed display aliases for the nine catalog titles
containing measurement suffixes (Plates Added, Plates per Arm, Stack). Catalog identity,
frozen names and prescriptions stay unchanged; authored names remain literal. Logger
convention tips still derive from metadata. Variation details render outside logger headings.

Trainer2 active-set cards use paired rep/load controls and an optional segmented reported-RIR selector. Unresolved sets preselect their effective prescribed RIR; no target leaves RIR blank, and selecting the same segment clears it. Prior-set or history RIR never supplies the default. The active card uses the 0–5 picker; numerically equal decimal spellings select the matching segment without changing stored precision. Exact fractional or higher values remain visible outside the presets and are preserved unless adjusted. Saved results (including null RIR and cleared results) and retained drafts preserve their effort, including deliberate clearing, across edits, refresh and reopening. Per-set effective prescriptions carry session/exercise targets; no RIR range or exercise-role heuristic is invented. Clear weight removes only the load entry. Log/Skip stay sticky above the visible keyboard viewport; Swap controllers remain mounted outside the disabled set-value fieldset for recovery. PR83 completed-exercise disclosure, hidden logging navigation, and direct finish remain in place (`src/components/trainer2/SetResultRow.tsx`, `ActiveWorkout.tsx`, `Logger.module.css`).


Trainer2 active-set History loads on demand and presents a newest-first list of comparable past workouts. Multiple sessions can remain expanded, with recorded sets and missing fields shown independently; only a saved plan's verified deload marker produces a Deload badge. A Load older workouts control fetches further pages, and the read states when ambiguity prevents older comparisons. Opening, expanding, and closing History does not edit the current set or its rest timer (`src/components/trainer2/ActiveWorkout.tsx`, `src/lib/api/trainer2/exercise-history.ts`).

See [Pending exercise amendments](architecture/trainer2/PENDING_EXERCISE_AMENDMENTS.md) for the append-only pending-program change, START provenance and separately migrated release boundary.

### Trainer2 Stage 3

Program offers a preview for the next workout’s working sets, early conclusion and a link to Previous programs and drafts. The library links to individual finished sessions and offers on-demand weekly, block and recent training reviews. Create plan accepts a structured ChatGPT or Codex response as an editable, unsaved draft. See [Stage 3](architecture/trainer2/STAGE_3.md) for scope and limitations.
