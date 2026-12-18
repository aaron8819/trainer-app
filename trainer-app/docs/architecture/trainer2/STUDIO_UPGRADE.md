# Trainer 3 in the Trainer 2 application

The build-time setting `NEXT_PUBLIC_TRAINER_STUDIO=1` enables the integrated experience at the existing authenticated Trainer 2 routes. An absent setting keeps the previous experience. Changing the setting requires a new build. This branch does not alter hosted configuration.

## Active program navigation

Studio uses Today, Train, Progress and Program for an active plan. The existing plan URL accepts `view=train` for workout preview and `view=progress` for the expanded progress report. Opening these views does not start a workout. In production with Studio enabled, existing drafts and execution bookmarks redirect to /trainer2/plan and /trainer2/workout/{id} under the same host and authentication checks. Today displays the prescribed opening load when present and reads the previous matching workout in the same revision for first-set context. This comparison is descriptive. Working-set recommendations remain in Coach. Train places the current week’s workout choices above the preview. Selecting another eligible day leaves the next workout in program order visible. Preview timing shows which sets fit a budget. Start always opens the full workout, including optional sets even when the estimate excludes them. Personal contains Builder, Settings and program history. The logger keeps load, reps and RIR together. Studio reads the active exercise’s history and eligible working-set coaching automatically. Last time shows comparable prior sets, with the date in the accessible label. Today / aim shows saved results first, then skips, matched coach targets or the prescription. Repeat last copies compatible load and reps into an untouched draft, preserves the current RIR and requires explicit logging. Notes are scoped to the exercise assignment and workout in this browser tab. Setup retains device-local cues. The exercise counter opens a jump list. Empty pages show Check older if more sessions remain, Limited history if the search stopped early, or No match after a complete search. A dash means that row has no displayed comparison. Coach shows the latest available history date when supplied. Session review leads with logged sets and reports above-range, below-range and missing comparisons separately.

Progress reads up to 20 finished sessions at a time through the authenticated execution reader. Additional pages require Load earlier workouts. Transient network errors and 502, 503 or 504 responses receive up to two retries. Retry results remains available after a failed read. Validation failures do not trigger automatic retries. The review uses the latest non-deload session per workout and compares matched planned sets in adjacent working weeks at equal loads. More, fewer and equal reps appear under Progress, Review and On plan. Baseline means there is no matching comparison. The exercise chart includes added working sets with positive reps and excludes missing RIR from the average. Selecting a chart column opens the saved session.

In V6, Today reserves space for the workout, first set, actions and session plan while data loads. Studio applies the saved appearance before hydration and follows the system when no override is available. Lower-day artwork is selected by the workout name and has no effect on the prescription.

Before starting an eligible workout, expanding a Session plan exercise shows its recorded sets from the last finished occurrence of that workout in the same revision. The preview and first-set reference share one read. The exercise must match the source row and exercise setup. The table uses current saved results, includes added sets, keeps the original set numbers and omits unrecorded or cleared sets. A dash marks a missing field. Without a match, only the current exercise details appear. History never supplies a new target or writes to the logger.

Program lists saved weeks and their prescribed effort. Selecting a week changes the displayed workouts only.

## What changes

[The parity audit](STUDIO_PARITY.md) records the baseline at 01b2634c. This revision adds the following features.

- Today brings the selected workout and its existing Start and Resume actions to the front. Time check ranks whole exercises by pinned choices, priority and available time. Exclusions affect the estimate only.
- Coach opens on a required catalog working set. It uses the authenticated program revision and up to three consecutive earlier occurrences of the same workout and exercise. Skips, missing evidence, incompatible loads, changed ranges or rest, and deloads prevent automatic increases. It can suggest one more total rep, redistribute remaining reps after logging or suggest a confirmed increment after two successful exposures. A recommendation never fills a result or edits a plan. Rack choices apply within the open logger.
- Block progress loads finished sessions on demand for direct muscle volume, searchable history, matched rep comparisons and next-block advice. The first primary muscle receives the direct set count. Corrections are read on refresh.
- Plan next block opens the existing builder. Customize next block copies the previous program's defaults into an independent unsaved plan with new IDs and blank weights. Overrides, amendments and session-local edits stay behind. A retained draft has priority. The normal Save, Review and Activate steps still apply.

## Remaining differences

Starting weights are stored in this tab and require confirmation on an untouched first set. Exercise cues, rest settings, increments, preferred substitutions, workout ratings and notes use browser storage scoped to the account and ownership epoch. Clearing browser storage removes them. Progress offers a private JSON backup (5 MB maximum) for ratings, notes, exercise settings and preferred swaps. Restore only fills missing entries for the same owner and ownership epoch. This is manual transfer. Pending actions, starting weights, timers, appearance and session credentials are excluded. Appearance is device-wide. Pausing freezes elapsed and rest timers locally. Two consecutive hard ratings trigger a review reminder.

Shortening a workout is advisory. Preferred substitutions require preview and confirmation each time and remain subject to Trainer 2 eligibility. Program review compares adjacent matching working weeks within one plan. It does not combine histories from different plans. Next-block advice does not automatically select substitutions or change set counts.

Trainer 2 remains the only writer. No data import, acceptance, schema change, account transition or credential change is part of this build. A personal beta workout can exist only in the separate beta store. Check for such records before retiring that workspace. Do not replay them through the logger automatically.

## Cutover checks

1. Compare the deployment revision with the reviewed branch base. Qualify the actual release tree under the repository release procedure.
2. In an authorized disposable environment, exercise a complete week including interrupted saves, exact retry, concurrent changes, a substitution, a skipped workout, an amended pending workout, a historical correction and explicit advancement. Confirm the next program opens and old results still resolve.
3. Check the enabled build on phone and desktop. Verify keyboard clearance, plate-guide controls, history, session review and recovery after reload. Check the same account with the fallback build.
4. Keep the prior build available. Stop rollout if a confirmed set disappears, retry duplicates an action, prescriptions change unexpectedly, account access differs or the logger cannot resume. Restore the previous build and preserve pending device data. Follow the existing recovery procedure before retrying.

A hosted deployment, a database-backed rehearsal and retiring the personal beta each require their own explicit scope. Component tests cover synthetic data only.
## Pilot logger implementation target

The approved mobile design is opt-in. Build with both `NEXT_PUBLIC_TRAINER_STUDIO=1` and
`NEXT_PUBLIC_TRAINER_PILOT_LOGGER=1`. Omitting the second flag and rebuilding selects the
released Studio logger. No new route, migration, cloud preference, or plan write is required.

| Journey | Acceptance criteria |
| --- | --- |
| Start and resume | Show the current exercise, progress, previous work, coach, and a compact editor. Keep recovered drafts and results ahead of suggestions. Never save from a render or timer. |
| Enter a set | Use a compatible working target when available. Keep the entered load on mismatches. Require an explicit tap. Weight buttons use the saved step or 2.5 lb. Manual values remain editable. |
| Correct a mistake | Offer Undo for five seconds after first-record confirmation when no draft is pending. Use the existing version-checked clear command. Dismiss only its own rest event. Re-entry advances after confirmation and remains a correction. |
| Navigate | Keep drafts by target ID. Do later moves the exercise to the end of this view. Mark extras with +. The queue and editor share one addition controller per exercise. |
| Add a set | Allow cancellation before confirmation. A confirmed addition is an immutable session fact. Use Skip set afterward. Never delete it or change the accepted plan. |
| Setup | Save cue, increment and rest by existing browser/account/exercise key. Notes are tab-local. The workout timer default is temporary and exercise-specific rest takes priority. |
| Finish | Review confirmed counts and unresolved work even after the final set. Keep working returns to the logger. Existing finish and recovery contracts remain authoritative. |

Use a sample workout to check a normal full session, correction and re-entry, a draft
across queue changes, setup, plate guide, cancellation, skip and partial completion.
Real-device keyboard, offline recovery and hosted qualification remain release checks.
