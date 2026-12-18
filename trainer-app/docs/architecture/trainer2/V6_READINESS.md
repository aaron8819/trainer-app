# Trainer v6 daily training readiness

Planning record for application 7c7b5d05 and Design Lab 6c9db656. The visual
reference is design-lab/Trainer-v6.html on codex/design-studio. Retain v5 for
comparison. The deployed revision and active flags are unverified.

## Release order and acceptance checks

| Slice | Application owner | Required evidence before promotion |
| --- | --- | --- |
| Shell | Trainer2Shell, studio.ts | Preserve active plan and builder links. Check four tabs, More, auth, empty account, keyboard skip, visible focus, enlarged dock and safe area. |
| Today | TrainingOverview, Workout | Show Start only after eligibility resolves. Test delayed reads, retry, foreign plan, empty week, completed week and resume after reload. |
| Train | Workout, SessionBudget, SwapExercise | Keep exclusions advisory. Confirm an eligible swap through the existing command. Cancel without changing the prescription. |
| Logger | ActiveWorkout, SetResultRow, LoggerSheet | Test blank, permitted zero, prohibited zero, bodyweight, untouched kg, edited lb and optional RIR. Check corrections against the same performed set and verify history after refresh. |
| Recovery | SetResultRow, ActiveWorkout, FinishWorkout, DiscardWorkout | Interrupt before and after acknowledgement. Reload, retry the same action and verify one confirmed result. Exercise partial finish, unresolved work and empty discard eligibility. |

Keep Trainer2 as the only writer. Do not import lab saves, simulate server
acknowledgements in the app or change plans from time estimates. Defer automatic
restructuring and cross-device preference storage to separate contract reviews.

## Local shell preview

Set NEXT_PUBLIC_TRAINER_STUDIO=1 and NEXT_PUBLIC_TRAINER_V6=1 at build
time to preview the shell on an active plan. Pilot remains independently
selectable. Omitting the V6 flag and rebuilding restores the Studio shell.
The V6 flag controls presentation only. Authentication, accounts without an
active plan, builder routes and active logging keep their existing navigation.

The active-plan header uses the four Studio destinations. More opens a native
dialog with Builder, Settings and Program history. The skip link moves focus
past navigation. Below 800 CSS pixels, the dock reserves its measured height
including the safe area and uses two rows below 20em of available width.
The shell inherits Studio themes and appearance storage.

## Today and Train

The shell flag also enables the V6 daily views for Studio. Today shows the
first prescribed set of an eligible workout, including any authored load.
Compatible prior results use the existing opening reference checks. A saved
starting weight still requires confirmation in the logger. View lineup opens
Train for the same plan.

Train keeps the current week's workouts in program order, including completed
and skipped entries for review. The selected entry opens inline with the first
two exercises, workout actions and expandable prescriptions. The time selector
compares full workout estimates in five-minute steps from 15 to 120 minutes.
No limit hides the comparison. The detailed estimate initially uses 45 minutes
until the athlete sets a limit. A change to either time control updates both.
The time limit stays in memory across selections. Switching workouts clears
exercise-specific preview choices.

Time and equipment adjustments only change the estimate. Marking an exercise
Out does not skip, replace or remove it. Start still targets the selected
eligible occurrence ID and opens its full prescription. Confirm swaps in the
logger. While another workout is open, previewing a pending workout offers
Resume for the existing execution. Check again retries the pending command.
No new write route, stored preference or plan change is involved.

## Logger and recovery

Enable Studio, Pilot and V6 together for the compact logger. The three build
flags are NEXT_PUBLIC_TRAINER_STUDIO, NEXT_PUBLIC_TRAINER_PILOT_LOGGER and
NEXT_PUBLIC_TRAINER_V6, each set to 1. With Pilot off, V6 still provides the
daily screens but retains the Studio logger.

Warm-up and Set help share a row. History, swap & set details groups the
existing exercise tools, notes, setup, coach and comparison controls. It
starts collapsed on the first set of an untouched session. The numeric editor,
available prior result and Log set stay outside the disclosure. A previous
result with reps and no measured weight shows Weight not recorded and cannot
supply a repeatable weight. Zero and bodyweight retain their distinct meanings.
Changing rest announces the adjusted interval without narrating clock ticks.

An unconfirmed result stays bound to its original command in the existing
tab session. If the athlete selects another set, Review unconfirmed save
returns to the affected set. Retry save resends that exact command. It does
not create a new result or advance on an unconfirmed response. The fresh
execution read and existing conflict checks remain authoritative. Keep the
tab open while recovering. Reload in the same tab is covered by the local
test. Closing the tab or clearing storage can lose retained input.

When set input blocks Finish, **Before finishing** lists the exercise, set
number and reason. Multiple entries include their exercise order. **Review set**
returns to the selected target without submitting or deleting input. A save
in progress stays disabled until it settles. If a retained entry cannot be
read, the workout stays blocked and the original browser entry is preserved.
Untouched sets still use the existing partial finish confirmation.

For qualification, interrupt a result after submission, switch sets, reload,
retry and confirm one performed set. Also exercise corrections, Undo, a
partial finish and a stale exercise assignment. Verify dialog return focus,
the native numeric keyboard and rest announcements on real devices.

## Program, Progress and workout recap

Phase 4 uses the Studio and V6 flags. Pilot controls the logger independently.
Program separates finished, skipped and remaining workouts. Browsing another
week leaves the active week and open session unchanged. Return to the current
week for lineup, resume and the existing explicit week completion action.

Progress opens with a block review by workout slot. Selecting a week narrows
the review and workout history. Direct work shows one week, defaulting to the
current week. Exercise trends and next-block suggestions retain block context.
Expand a lift to inspect working reps, top load or average recorded RIR across
matching weeks and open the saved workout. The chart requires the same workout
slot, position key and compatible exercise. Missing measurements stay blank.
Deloads appear in history and charts outside working-week comparisons.

V6 stays on the execution page after finishing. An accepted command still
requires a verified Finished read. An unconfirmed finish retains its original
request for retry. The recap shows logged sets, recorded reps, effort when
available, elapsed time including breaks and exceptions such as skipped or
unrecorded sets. Today, Progress and Program links retain the saved plan ID.
Corrections and reflection remain available below the recap.

Local checks used synthetic data. Workout, BlockInsights and Studio passed
77 tests with V6 and Pilot enabled together. Pilot, Studio and legacy each
passed 71 with six conditional skips. FinishWorkout, AdvanceWeek and the
block insights engine passed another 22 tests with default flags. A local
Chromium preview at 390 by 844 showed no horizontal overflow in the three
views. Physical devices, hosted behavior and release verification remain open.

## Cross-flow and accessibility checks

The active logger hides the dock. A saved execution restores the four plan
links and leaves all tabs unselected until the user chooses a destination.
Test both execution URL forms. Open More with Enter, close with Escape and
verify focus returns to More. Tab to Skip to content and press Enter to bypass
the navigation. In Progress, expand a lift, choose Top load and open the
corresponding saved workout. In dark mode confirm Back to Today retains dark
text on its lime background.

Local Chromium component checks covered Today, Train, Program, Progress,
the recap and the active logger. The fixtures used bundled CSS modules,
synthetic reads and stubbed routing and viewport hooks. They omitted the full
Next layout and utility stylesheet. Touch emulation and reduced motion were
enabled. The 320 × 568 and 844 × 390 checks used light mode and 16 px root
text. The 360 × 740 and 390 × 844 checks used dark mode and 32 px root text.
Across 24 combinations the final run detected no document overflow or axe
violations tagged wcag2a, wcag2aa, wcag21aa or wcag22aa. These checks cover
the sampled component states only.

## Phase 5 release decision

**Hold promotion.** Local verification used the uncommitted worktree based on
7c7b5d05. The selective repository check (`npm run verify`) passed, including
154 tests. Lint reported a ref cleanup warning in PendingExerciseAmendment.
The local Next preview build with Studio, Pilot and V6 enabled passed after
setting TRAINER_BUILD_GIT_SHA to local HEAD for the version route. That value
identifies the base only. Do not promote the local artifact.

The six-suite component run passed 225 tests with V6 and Pilot, 222 with
V6 and the classic logger, and 218 each with Studio and Pilot separately.
Legacy initially failed one queue selection assertion. Both variants passed
in isolation and all 217 applicable legacy checks passed on the full rerun
without code changes. The original failure remains unexplained. Conditional
skips account for the differences from 225 across configurations.

| Remaining check | Evidence required to release |
| --- | --- |
| Physical iPhone and Android | Record device, OS, browser and candidate revision. Use Safari with VoiceOver and Chrome with TalkBack. Traverse Today through finish and back via Progress. Confirm labels, focus return, timer announcements and no dock or keyboard obstruction in both orientations. |
| Recovery on hardware | On an isolated test account, interrupt a save, background and reopen, retry, then verify a single recorded result. Confirm an open session survives reload and resume. |
| Release candidate | Run the required CI checks against the exact candidate. Qualify authenticated reads, saves and corrections in an authorized isolated environment. Compare first usable Start and Log set with the prior build on the same fixture. |
| Rollback | In isolation restore the prior flag configuration and build with a pending action. Verify session identity, preserved inputs, retry identity and one confirmed save. |

## Phase 6 candidate and rollback

Freeze feature work for qualification. Use the candidate commit and tree IDs
in every test report. Keep the Studio and Pilot flags at their prior values
when testing the V6 switch in isolation. The three settings are compiled into
the client, so changing a running process alone cannot roll back the UI.

The queue regression now holds the first post-save read open. It checks
the selected set before releasing the read, then checks the next set in
the same exercise and the deferred draft. This removes repeated role queries
during confirmation. The original transient failure did not establish an
application defect.

1. In an authorized isolated environment record the candidate, prior artifact,
   all three flag values, account and plan, open execution, set target and
   expected result version. Use synthetic data. Keep credentials out of logs.
2. Exercise the first save with a lost response. Before retrying, restore the
   prior artifact on the same origin. Keep browser storage and account intact.
   A V6-off rebuild can test the flag path, but retains shared Pilot and Studio
   fixes. Restore the previous artifact to reverse those fixes too.
3. Resume the original execution. Verify the draft and units, retry the
   original action and inspect the confirmed performed set, version and
   history. Repeat for an interrupted finish. Require one accepted effect
   per action and no silent changes to the plan or measurements.
4. If identity, pending input or action recovery differs, stop promotion.
   Preserve the evidence and investigate before making another submission.
   Do not clear storage, issue a replacement write or repair database rows.

## Verification

The Phase 3 component matrix passed locally with one worker and a 30-second
per-test timeout. V6 passed 200, Pilot and Studio each passed 195 with five
conditional skips, and legacy passed 194 with six conditional skips. Three
interaction tests exceeded five seconds during an earlier run. The longer
allowance was local to verification. The repository default is unchanged.
The synthetic first-set preview at 320 × 568 kept Log set visible. Browser
checks used stubbed transport and viewport hooks, without a real keyboard.

Run `node scripts/test-trainer2-shell.mjs` from trainer-app. This uses local
Vitest and synthetic fixtures for legacy, Studio, Studio with Pilot, V6 with
the classic logger and V6 with Pilot. It includes Trainer2Shell, Workout,
PilotLogger, SetResultRow, BlockInsights and Studio. PilotLogger and Studio
mock their own flags. On Node 26 use NODE_OPTIONS=--no-experimental-webstorage so
the DOM environment supplies storage.

The shell baseline passed on 2026-12-17. Legacy passed 194 with one Studio-only
skip. Studio, Pilot and V6 each passed 195. The four suites are Trainer2Shell,
Workout, PilotLogger and SetResultRow. PilotLogger mocks its own flags.
These counts include repeated checks across configurations.

Pre-remediation baseline on Node 26.13.0 with NODE_OPTIONS=--no-experimental-webstorage
so the DOM test environment provides storage. Default flags yielded 194 passes
and one Studio-only skip. With both flags enabled, 176 passed and 19 failed.
Workout.test.tsx alone reproduced 19 failures in 48 tests on unchanged app
code.
The two new plate-load cases passed in both configurations. They inspect the
submitted command with mocked transport and do not establish database behavior.

Two issues required application changes. Pilot now displays the same swap and
restore notices as the original queue. Studio cancels pending pagination when
exercise history closes and refreshes the first page. Both fixes apply even
when V6 is off. No execution command or persistence contract changed.

The tests distinguish automatic Studio coach and assigned-history reads from
mutations. Pilot uses a configurable 2.5 lb default step, editable RIR,
open/draft/logged labels, immediate selection of a confirmed added set and
Review workout before completion. The tests follow those interactions while
preserving legacy paths, including late-response and draft recovery checks.

In isolated Chromium with navigation and viewport hooks stubbed, the shell
had no horizontal overflow at 320, 360, 844 or 1280 CSS pixels. At 320 the
dock used one row and at 360 with doubled root text it used two. Both left
about 12 pixels between the last action and the dock at the end of the page.

For Today and Train, exercise an isolated synthetic week with the real workout
components. Change the time limit, mark one exercise unavailable, select another
workout and inspect the command after Start. Verify that only the time limit
carries over and that an open execution always retains its exact Resume URL.
Review long names, expanded details, skipped workouts, missing prior results
and a failed Start acknowledgement. Local Chromium checks use mocked reads
and routing. They do not qualify the hosted application.

Capture comparable screenshots and time to usable Start and Log set on the
same synthetic plan before changing styles. Include 320 × 568, 360 × 740 with
doubled text, landscape, both themes and a visible numeric keyboard. Verify
VoiceOver, TalkBack, contrast, dialog focus return and timer announcements on
devices. Browser simulation alone cannot qualify these checks.

Before rollout, qualify the exact release tree and rehearse restoring the prior
build with a pending action and an open workout in an isolated environment.
Stop on duplicate writes, inaccessible sessions, lost drafts or measurement
changes. Preserve pending storage during rollback. Hosted checks and production
changes require separate authorization.
