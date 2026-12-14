# Trainer 3 parity audit

**Baseline on December 14, 2026.** This compares the enabled Studio experience in `codex/trainer-upgrade` at `01b2634c` with the uncommitted Trainer 3 prototype in `codex/trainer-3` on `ba2cec6f`. The prototype files live outside the committed baseline. Checking out its HEAD alone will omit them. This is a source comparison. It does not establish deployment, data migration or release readiness. See the [integration record](STUDIO_UPGRADE.md) for rollout scope.

**Main finding.** An athlete can already start, log, correct and finish a workout. The largest missing decision is what to attempt next and why. The prototype uses complete sets, prior prescriptions and the current session. The baseline shows a descriptive first-set comparison in a dialog. Reusing that dialog's filtered history to recommend weight increases would lose evidence of gaps.

## How to read the comparison

- **Implemented** means the user can complete the task, even when the presentation differs.
- **Partial** means part of the task works. **Missing** means the integrated experience lacks the action.
- **Superseded** identifies a deliberate production alternative worth retaining. A different save mechanism alone is not a parity gap.
- **P0** protects result integrity and correctness. **P1** covers the everyday training and review loop. **P2** covers personalization and convenience. Priorities indicate order, not permission to skip a feature.

File names below refer to `src/components/trainer3` in the prototype and [src/components/trainer2](../../../src/components/trainer2) in the baseline. Engine files live under the corresponding `src/lib/engine/trainer3` or [trainer2](../../../src/lib/engine/trainer2) directory. The principal prototype surface is `Studio.tsx` and its imported components. The smaller `Today.tsx` preview alone does not represent the beta. Some controls depend on sample, imported, beta or writer mode.

## Today and workout preparation

| Capability | Baseline | Evidence and remaining work |
| --- | --- | --- |
| Navigation and appearance | Partial · P1 | `Studio.tsx`, `Art.tsx` and `studio.css` offer Today, Train, Progress, Program and preferences. `Trainer2Shell.tsx` provides Today, Program, Builder and Settings, hiding navigation during logging. Keep builder and device access reachable while adding a direct route to progress and a clear return to an active workout. Carry over the illustrated hero, compact controls and responsive layouts. |
| Start, resume and inspect the week | Implemented | `TrainingOverview.tsx` and `Workout.tsx` show the selected workout, volume, effort, warm-up, status, saved results and start or resume. Selection is read-only. Preserve explicit current-week eligibility and the open execution identity. |
| Resume context | Partial · P1 | `Studio.tsx` surfaces the current exercise, set, elapsed time, completed sets and unfinished drafts before resuming. The baseline links back to the execution. Distinguish device-local draft state from confirmed server results. |
| Today's coaching focus | Missing · P1 | `Coach.tsx` prioritizes repeated misses, then Increase, Review, Build and Calibrate. The prototype also flags repeated swaps. Show the decision, reasoning, all targets and comparable prior sessions before Start. |
| Time estimate | Partial · P1 | `SessionBudget.tsx` allows five minutes to prepare, one minute per station, 60 seconds per set or 90 per side-based set, and target rest or 90 seconds except after the final set. It can exclude optional sets in the estimate. The prototype uses saved exercise or default rest. Align estimates with the actual timer. |
| Shortened session | Missing · P1 | `SessionFit.tsx`, `session-plan.ts` and engine `session-fit.ts` let the athlete pin exercises, mark stations unavailable and prioritize a muscle. The preview considers time, main lifts, priority, secondary lifts and weekly coverage. Show omissions, block an empty or over-budget choice, and keep the adaptation local to this workout. Only the preferred focus should carry forward. |
| Pre-start history and opening choice | Missing · P1 | `Studio.tsx` opens exercise history from the plan. `OpeningChoice.tsx` offers imported users a reviewed first-load choice tied to the upcoming prescription. The baseline history dialog requires an execution. Revalidate any choice after a plan amendment. |

## Train

| Capability | Baseline | Evidence and remaining work |
| --- | --- | --- |
| Enter and navigate sets | Implemented | `ActiveWorkout.tsx`, `SetResultRow.tsx` and `Workout.tsx` handle direct set selection, progress, load, reps, RIR, skips, edit, clear, reload and pending actions. Keep explicit unit, basis and zero-load semantics. Missing effort must stay unknown. |
| Compare targets while lifting | Partial · P1 | `practice-model.ts` and `Studio.tsx` show Last time, Today or aim, RIR, draft and extra markers by set, with Repeat last and a prior-set versus coach-aim choice. `SetResultRow.tsx` carries forward compatible values and shows a starting-load hint. Add explicit choices without replacing typed values, saved results or an authored load. |
| Explain or revise a target | Missing · P1 | `Coach.tsx` and `practice-progression.ts` supply a per-exercise explanation, matched count, reasons for exclusions, remaining reps and optional first-set change. The baseline `history-trend.ts` does not compute a set prescription. See the decision rules below. |
| Exercise history | Partial · P1 | `ActiveWorkout.tsx` pages account-scoped finished sessions and explains ambiguous history. The prototype adds extra-set labels, notes, equipment context and selection of prior values for an untouched draft. Do not copy historical RPE into RIR. |
| Exercise setup and notes | Partial · P1 | `EquipmentSetup.tsx` stores machine identity and starting resistance in the plan. `Studio.tsx` also offers pinned setup cues, increments and rest per exercise and loading method, plus session notes and the last note. These have distinct lifetimes. |
| Barbell plates | Partial · P2 | `PlateGuide.tsx` and `plate-math.ts` solve for matched pairs, show nearby totals and apply an exact total to the draft. The prototype remembers the selected rack. The baseline resets it on close. Reuse the same feasibility check for suggested barbell changes. |
| Rest, pause and elapsed time | Partial · P1 | `rest-state.ts` starts rest once for a new confirmed result, with 180 seconds for a main lift and 120 otherwise. `RestBar.tsx` adjusts or dismisses it. The prototype supports presets, off, exercise overrides and pausing both clocks. Preserve correction and exact-retry protections. |
| Add sets or exercises, swap and restore | Implemented | `AddSet.tsx`, `AddExercise.tsx`, `SwapExercise.tsx` and `ExerciseSwapHistory.tsx` provide session changes. Keep durable assignment and target identity when presenting prior results. |
| Queue, defer and rank alternatives | Partial · P2 | `ActiveWorkout.tsx` allows navigation. Prototype `deferLift` changes the queue order. `swap-options.ts` ranks catalog similarity. Prototype `replacementOptions` prioritizes successful prior substitutions in the same workout. Keep ordering separate from the saved prescription. |
| Finish and correct | Implemented | `FinishWorkout.tsx`, `Workout.tsx` and `SetResultRow.tsx` review unresolved work, finish, and preserve prior result versions. Retain explicit acknowledgement. The practice mode converts unlogged entries to skips while its writer mode requires resolution. |
| Rating, recap and draft review | Partial · P1 | Prototype `SessionReview.tsx` shows rating, duration, set counts, average RIR, reps, missed work, comparisons and a route to Progress. `Studio.tsx` lists unfinished fields before finish. Baseline `SessionReview.tsx` compares corrected working reps to ranges and separates noncomparable results. Add the recap and draft navigation with separate skipped, unrecorded and extra counts. |
| Undo and discard | Superseded · P0 | Retain `DiscardWorkout.tsx` for empty executions and corrections for confirmed work. The prototype's local snapshot undo and discard must never erase confirmed history. |

## Progress, Program and preferences

| Capability | Baseline | Evidence and remaining work |
| --- | --- | --- |
| Program history | Implemented | `src/app/trainer2/page.tsx` and `TrainingOverview.tsx` expose completed programs, weeks and finished results. Preserve read-only browsing and explicit advancement. |
| Searchable workout timeline | Missing · P1 | `ImportedHistory.tsx`, `PersonalReview.tsx` and `Studio.tsx` provide search by workout, exercise or note, source filters, paging, detail and correction history. Show only accessible sources. Treat beta records as a separate migration decision. |
| Exercise charts | Missing · P1 | `Studio.tsx` graphs total logged reps including extras or average RIR by session for the selected movement and links each point to its workout. Show coverage when effort is absent. Preserve per-side versus total reps and measurement conventions. |
| Weekly workload | Partial · P1 | `TrainingOverview.tsx` shows finished and skipped workouts. `WeekReview.tsx` and `week-review.ts` also separate planned, delivered, extra and skipped sets, omissions for time, swaps, load and effort changes. `BlockReview.tsx` compares direct work by muscle and flags consecutive hard ratings. Use saved exercise facts and explicit unknowns. |
| Working-week review | Missing · P1 | `WorkingReview.tsx` and engine `working-review.ts` compare the latest two working occurrences per slot and explain Progress, Review, On plan or Baseline. Preserve changed prescription, incomplete work, harder effort and reduced assistance as distinct cases. |
| Create and activate a plan | Superseded | Keep `PlanBuilder.tsx`, `DraftWorkbench.tsx`, `DraftReview.tsx` and the existing activation contract. The prototype's fixed four workouts and five weeks are sample assumptions. Use authored groups and deload metadata from the accepted program. |
| Change pending workouts | Partial · P0 | `PlanSwap.tsx` and `replacementPreview` offer one week or all matching future placements. `Studio.tsx` edits sets and rep bounds. Baseline `PendingExerciseAmendment.tsx` only offers a specific back-extension amendment. General changes need reviewed scope, preserved effort, stale-preview rejection and protection for started or resolved work. Draft edits alone do not satisfy this. |
| Next block | Missing · P1 | `NextBlock.tsx` previews adjustments from the final working week, successful alternatives, repeated choices, extra-set frequency, weekly dose and deload, with a change list and reset. Its preview is ephemeral. Derive weeks from the plan and retain explicit builder review before any activation. |
| Theme and preferences | Missing · P2 | `Studio.tsx` supports light, dark and system themes and timer presets. The baseline Settings destination is account access. Keep authentication separate from training preferences. |
| Sample reset, import and local backup | Superseded · P0 | `Recovery.tsx`, `practice-storage.ts` and the beta writer serve different data stores. Production should retain authenticated server writes and exact-action recovery. Check for beta-only workouts before retiring that environment. |

## Coaching rules to verify before enabling load changes

1. **Establish comparison history.** `practice-model.goal` limits history to the same slot and resets after an absent movement. Engine `practiceGoal` checks up to three adjacent appearances. Compare original working sets only, including rep range, basis, count, effort target, load sequence and equipment. A missing or skipped required set, changed movement, changed prescription or deload breaks the chain. Use durable IDs and deload fields instead of day offsets and name matching.
2. **Keep evidence complete.** The baseline [history reader](../../../src/lib/api/trainer2/exercise-history.ts) filters candidates and can skip a session without a compatible anchor. Its [response](../../../src/lib/trainer2-contracts/exercise-history.ts) lacks the full prior prescription. Two displayed records do not prove adjacent eligible appearances. Keep display history useful while separately exposing gaps, exclusions and corrected results for decisions.
3. **Choose a conservative action.** With insufficient evidence, calibrate. Hold after missed effort or rep floors, declining performance, mixed loads or a plateau. Distinguish a planned reduction in reserve from an unplanned decline. Treat unknown RIR, machine setup or increments as unknown. A planned deload takes precedence over building reps.
4. **Build within bounds.** The prototype adds one rep across planned sets, then distributes the remainder among unresolved sets within their ranges. A skip, unexpected load, missed effort or impossible remainder resets the aim. Preserve logs, extras and typed drafts. Keep an explicit target separate from a suggested value.
5. **Review before increasing.** One successful top-of-range appearance prompts review. Two comparable successes can suggest a confirmed increment, decreasing assistance or increasing external load. Respect bodyweight, available plates and equipment limits. A suggestion must never create a logged result or silently alter the accepted program.

## Verification order

1. Extend the baseline `history-trend.test.ts`, `Studio.test.tsx`, `SetResultRow.test.tsx` and `Workout.test.tsx` coverage with gaps, correction, deload, changed conventions, unknown effort, extras, load changes and impossible totals. Compare with prototype `coaching.test.ts`, `working-review.test.ts` and `session-plan.test.ts`.
2. Rehearse start, interrupted save, retry, replacement, correction, finish, advancement and next-block preview using synthetic accounts. Check the same saved results with Studio disabled and enabled. Ensure browsing, previews and advice create no commands.
3. Check keyboard access, target visibility, return from dialogs, timer persistence, large labels and navigation clearance on phone and desktop. Run independent release review before changing the default. A successful prototype comparison does not authorize hosted writes.
