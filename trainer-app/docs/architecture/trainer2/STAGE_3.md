# Trainer2 Stage 3 implementation roadmap

Base ec908bb6 matches integration-120 at tree a7c3678b. The primary checkout is stale. Keep V6 behind the existing Studio, Pilot and V6 switches. The hosted production build check sets Studio alone. Read-only Vercel inspection of the repository-designated production alias returned READY at ec908bb6. The production project sets all three switches to 1. The authenticated live UI and physical iPhone behavior remain unverified.

## Release A — execution reliability

1. Persist ordered execution position IDs and selection together. Keep the existing selection epoch and within-position advancement. Verify defer, reload, skip, manual navigation and concurrent addition.
2. Preserve preselected effort with optional result provenance. Qualify coaching, trends, recaps and exports. Old envelopes and historical values must round-trip unchanged.
3. Resolve exercise, session, prescription and role rest in that order. Start at the locally retained action. Check delayed, retried and corrected results. Keep elapsed wall time distinct from pause-adjusted device time and server receipt time.
4. Retain compatible exact loads. Verify fractional equipment steps, kg round trips, assistance and custom conventions.
5. Move execution drafts and pending commands together with swap guards and account isolation. Qualify restart, quota, malformed data, auth expiry, lost replies, concurrent edits and obsolete assignments before enabling broader offline work.

## Release B — performance and lifecycle

- Measure execution readback with sparse and dense history at increasing sizes before changing query scope. Compare query count, payload and acknowledgement latency.
- Qualify compact logging with mobile keyboard, large type, long names and device recovery. Compare taps, scroll and p95 feedback. Retain presentation rollback switches.
- Add explicit early termination, replacement and previewed future-only revisions with concurrent-start checks. Preserve started prescriptions and completed results.
- Extend the existing source inventory, historical reads and versioned personal export. Reconcile representative sources and verify recovery before retiring any legacy reader.

## Release C — portable coaching

- After effort and measurement qualification, build cross-program evidence with separate display, starting-load and progression eligibility. Include source IDs, uncertainty and comparable session statistics.
- In parallel with independent B work, add task-specific copy/download requests and strict versioned response validation. Use stored preferences, remove identifying and security data, and require no paid service.
- Surface reviews and evidence links in existing screens. Validate proposed edits against current revisions and the catalog. Use ordinary editable drafts, previews and explicit acceptance. Active changes depend on B lifecycle protections.
- Compare conventional, external and hybrid reviews on changed prescriptions, incomplete sessions, stalls, deloads and incompatible equipment. Preserve reliable immediate coaching.

## Qualification

Use isolated fixtures. Record baseline and candidate results by test identity. No release is qualified by unit tests alone. Before release record browser, data preservation, rollback and device evidence and outstanding gaps here.

## First implementation checkpoint

Release A has a local implementation of batches 1–5. The server still owns acknowledgement and result versions. No migration, seed, deployment or database operation was performed. Device storage is appropriate for one small draft and exact pending command per target. This does not coordinate simultaneous writes across tabs. Storage loss, unavailable storage and overlapping tabs still need real browser qualification. Local rest can start while a command is unconfirmed. A retry never creates a new rest event.

The independent C slice covers a finished workout. Open a recap, expand **Review with ChatGPT or Codex**, copy the request, paste the returned JSON and save the review. The fallback downloads a text file. [ChatGPT file uploads](https://help.openai.com/en/articles/8555545-uploading-files-audio-and-videos-to-chatgpt) and [Codex plan access](https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan) remain user-operated. No API credential or automatic submission is involved. A fixture verifies that inherited and legacy RIR stay outside reported-effort calculations. Tests reject unknown set IDs, stale corrections, unsupported versions and proposed executable actions. Only the latest review per workout snapshot is stored locally. The second checkpoint below extends this scope.

### Evidence

Windows ARM64, Node 26.13.0, Vitest 4.0.18, jsdom web storage, all three presentation flags. The integrated focused run passed 578 tests across 20 files with the opt-in workout journey enabled. TypeScript and changed-source ESLint passed. Node 26 needs the web storage switch in [the testing guide](../../06_TESTING.md). The unchanged Node 22 baseline had worker startup failures and timeouts in the time-limit and first-set recovery scenarios. A loaded candidate run also timed out and failed a history visibility assertion. Separate help from recovery checks and scope DOM queries to the active group. The final run passed with existing timeouts. Intermittency under contention is still possible.

Three alternating fresh runs of the synthetic workout journey per tree used one Vitest thread. Median times include DOM queries and development rendering. They do not measure browser paint, SQL or a device p95.

| Step | ec908bb6 ms | Candidate ms | Fetches on both |
| --- | ---: | ---: | ---: |
| Today | 493 | 521 | 1 |
| Start | 503 | 511 | 4 |
| Log to next set | 249 | 264 | 2 |
| Switch | 239 | 249 | 2 |
| History | 270 | 264 | 0 |
| Resume | 310 | 292 | 4 |
| Finish | 219 | 236 | 2 |

No demonstrated speedup. Log responses grew from 8,221 to 8,245 mock bytes. Existing selection restoration already avoids the redundant resume pair on the merged base. A deterministic rest check leaves 172 of 180 seconds after eight seconds, independent of server readback.

## Second implementation checkpoint

### Browser recovery and database readback

Run the repository-local tsx binary on `scripts/trainer2/stage3-journey.ts` with explicit authorization for the disposable PostgreSQL 17 fixture. It creates synthetic records, runs Chromium at 390 × 844, captures evidence under ignored artifacts and shuts down its processes. Keep the source tree stable until cleanup finishes.

Chromium recovered a pending save in a fresh context from cookies and local storage alone. Isolated contexts also verified stale-assignment review, unreadable draft protection and ignoring drafts keyed to another account. Chromium verified deferred ordering and selection after reload, draft restoration, adding a set, skip advancement within the selected exercise, an eight-second lost acknowledgment with byte-identical retry and one saved result, an unchanged rest deadline, expired authentication, manual navigation during acknowledgment, blocked storage and competing-result review after reload. The network faults were injected. Successful writes and readbacks used the real routes.

Three samples per reader and history depth on the same sparse synthetic plan yielded these medians. Counts include the read-only transaction. Times exclude browser rendering and transport. Evidence directory `logger-verify-c74077a1`.

| Previous finishes | Enriched queries | Current queries | Enriched ms | Current ms |
| ---: | ---: | ---: | ---: | ---: |
| 2 | 33 | 12 | 34 | 12 |
| 4 | 53 | 12 | 31 | 6 |
| 12 | 133 | 12 | 106 | 9 |
| 19 | 203 | 12 | 115 | 8 |

The active logger requests `?view=results` on routine set readback. The reader still validates the account and START and returns current results, correction history, swaps, additions, skips and lifecycle. The mounted logger can reuse display hints for an unchanged open execution. Different assignments, structural edits or closure require an enriched read. Opening and reviewing still use full history. Full reads can still scan many prior workouts.

### Program lifecycle

Program links to Previous programs and drafts. The library groups completed and early-ended programs and links directly to finished sessions. An active program can end after explicit confirmation. An open workout blocks conclusion. The account lock, reviewed revision, sequence, durable action and database guards bind the transition. A separate reviewed activation is required for the replacement. The original immutable revision remains available.

The next unstarted workout accepts a previewed change to one exercise's working-set reps and rest. This uses the existing amendment version, instruction epoch, content hash and START snapshot. Existing back-extension substitutions remain supported. Started or skipped workouts cannot receive these edits. The additive migrations have only been applied in disposable fixtures. The integrated journey in `logger-verify-c74077a1` exposed links to 20 earlier workouts in the program library, prepared a weekly review, saved an imported draft, activated it separately and read back a compatible previous-program load. Chromium then ended that program after one workout and confirmed the earlier results survived. This run measured 203 versus 12 queries and 115 versus 8 ms at 19 earlier finishes.

### Coaching

From the program library, select a week, a block or the latest 20 finished workouts across programs. Preparing the request reads authenticated current results on demand. The export includes set references, program boundaries, dates, exercise and setup labels, prescription, actual measurements and RIR provenance. A local review is bound to its account and evidence fingerprint. Re-prepare the same selection to reopen it. Corrections change that fingerprint. No progression rule accepts imported recommendations automatically.

Use the selected history and a personal brief for program generation, or start with a brief alone under Create plan. Paste JSON into Create with ChatGPT or Codex. Version 1 covers the existing four-day, five-week hypertrophy builder. Trainer resolves catalog exercises, creates identities and expands the deload. Save, review and activation remain separate. No external service is called automatically and no paid API is required.

### Verification

The focused regression suite passed 661 tests in 27 files with the Studio, Pilot and V6 switches enabled. TypeScript, changed-file ESLint and whitespace checks passed. This checkpoint does not qualify a production release.

## Stage 4 handoff

Final local candidate checks passed 667 tests across 29 files, TypeScript, changed-file lint and all four locally eligible repository checks. Release qualification remains partial.

[Engineering evidence, migration identities and deployment gates](STAGE_3_READINESS.md) · [iPhone Safari test procedure](STAGE_3_IPHONE.md)

- Verified a populated schema upgrade and pre/post PostgreSQL restores in a loopback-only disposable cluster. The versioned export retains the declared Trainer2 training history, including substitutions and correction revisions.
- Recovered a draft after closing and relaunching Chromium. Verified overlapping-tab conflict handling, stale assignments, owner isolation, concurrent swaps and START versus amendment serialization.
- Added explicit same-slot exercise and set changes across remaining eligible workouts. Preserved deload counts. Carried conservative progression evidence across the program boundary.
- Qualified representative historical, weekly and block responses and bound generated programs to a current request. Verified separate draft review and activation. No new paid integration.
- Dense routine readback remained at 12 statements through 19 earlier workouts. See the report for timings, environment-specific intermittency and limitations.

Production is on hold. Independent review, physical Safari validation and target-specific backup and migration approval remain required. Do not expand scope for additional plan structures, fatigue models, offline synchronization, native clients or visual redesign.
