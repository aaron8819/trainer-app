# Stage 3 engineering handoff

Branch `codex/stage-3` in the isolated stage-3 worktree. Base `ec908bb640fc4b1bc95d7d3fd5c8ab67eacda690`. Use the local candidate commit supplied with the handoff. No production changes or remote pushes.

## Release decision

Ready for independent Stage 4 engineering verification. Hold production. Required gates are Stage 4 review, physical iPhone qualification, an approved production recovery point with verified restore, a target-specific migration and rollback decision, and explicit deployment authorization. No live backup, cloud environment, device run or production write was performed.

The integrated run used the source manifest `224439c3d0c108a62ca13f6e603ddf2783d9cb631909a44da6a89b5a33e84136`. Documentation and the final handoff can change the repository tree after that run.

## Candidate migrations in order

1. `20261223000000_trainer2_conclude_plan` adds the durable conclusion reference, validates and seals the transition.
2. `20261223010000_trainer2_pending_prescription` permits a versioned change to working reps and rest.
3. `20261223020000_trainer2_remaining_workouts` extends the pending-position guard for exercise and set-count changes.

These migrations preserve accepted program revisions and historical START snapshots. No conversion of a weight, unit, load convention, zero, effort provenance or missing result is part of migration. Version 1 personal export is separate from a restorable database backup.

## Verification evidence

### Local checks and remaining gates

The final focused regression run passed 667 tests across 29 files, with Studio, Pilot and V6 enabled. TypeScript, changed-file ESLint and whitespace checks passed. The repository runner passed registry validation, test-environment classification, diff checks and documentation contracts. An earlier write-gate test exceeded its five-second timeout under load. Its assertions passed with a longer test budget. No release gate was removed.

The repository verification status is partial. Requalify the exact release tree through the hosted inventory and production artifact checks, including equipment, navigation and logger journeys. The runner lists Prisma generation, full verify, migration integrity and Finisher schema drift as pending. The Prisma client was generated locally for development. Docker-based migration integrity and target-specific drift verification require their own qualified environments. The disposable native rehearsal does not replace those release checks.

The iPhone runner is prepared for a private trusted HTTPS origin. No iPhone session, remote proxy or external preview has been started. The mobile checklist covers keyboard reachability, actual network interruption, backgrounding and ordinary gym usability. Retained-draft isolation and wrong-owner denial were tested within the single-owner model. No authenticated switch between two live accounts was performed.

### Recovery

The Windows PostgreSQL 17 drill runs with a random database, generated passwords and loopback binding inside an ignored worktree artifact directory. It applies the prior migration chain, creates synthetic training records, takes a custom-format pg_dump, restores into a different database and compares ordered per-table row counts and SHA-256 digests. It applies candidate migrations to the populated fixture and repeats the comparison, excluding only migration bookkeeping and the new nullable conclusion field. After candidate operations it takes a second dump, restores into another database and verifies data and accepted-action invariants. Both copies share the disposable cluster's roles. This does not prove recovery of provider configuration, external identities or cluster globals.

The dense rehearsal `artifacts/trainer2/logger-verify-95524d39` passed both restores and cleanup. SHA-256 of the before archive was `68e1793aef2f1bba6b5d1da076a50b4a4d9c9d8bb30796a6505519b6cc2cb95f` and after was `ea6f8e151f363bca7230faf781def0195654573546aeea528f568ef4194973a8`. Local evidence includes before-restore.json and after-restore.json. No training database or credentials belong in Git.

The integrated run `artifacts/trainer2/logger-verify-cc9625b2` also saved a correction on the prior schema. Restored copies matched every public table and allowed the restricted application reader to reproduce 3 executions before migration and 21 after, while rejecting a mismatched owner. This rehearses returning to the old database from its backup. It does not establish compatibility of the old binary with new writes. Archive SHA-256 values follow.

- Before migration `3d6fc5a865ac8add9aa507ac81d4c9b00a75854f132e8cbdeb91f24613ba4084`
- After candidate activity `b2a01bb69cdee2f90f0f8f3916addf652d39fead4aaaa1402dd03948c9228283`

### Portable export

From Program, open Previous programs and drafts, then Export training data. The private v1 JSON contains plans, all revision documents, instruction revisions, activation decisions, amendments, advances, skipped workouts, executions including original prescriptions, swaps, added exercises and sets, skipped sets, result revisions including corrections, finishes and discards. It keeps original identifiers and measurement semantics. Timestamps are normalized to ISO strings at application precision. Large integer fields are strings. It excludes legacy tables, identity/session tables, the command journal, local settings, drafts not yet saved, and local coaching reviews. Treat the file as sensitive. It is for inspection and portability. It cannot recreate the database or authenticate a restore.

Chromium downloaded the attachment after authentication. An anonymous request was denied. All 15 counts were checked independently against the database. The file included two plans, three amendments, 21 executions, 221 result revisions, one substitution, an added set and a skipped set. Result revisions and swaps were compared field by field. The instructions, workout skips, added exercises and discard collections were empty in this fixture. These four collections have count coverage only in the integrated run.

### Workouts and performance

The browser journey checks retained drafts, assignment, ordering, selection, late acknowledgment, exact retries, login failure, conflicts, rest and skipped sets. Session renewal and an account mismatch are distinct from switching between real users. Trainer2 admits one configured owner. The browser profile relaunch uses a clean process exit and a fresh cookie injection for the same owner. An abrupt phone OS kill remains a device check.

Local reader medians use three samples per history depth. HTTP and rendering time are excluded. The following integrated run included 221 result revisions. A full read found recent matches after four candidates. The routine path remained at 12 statements throughout.

| Earlier workouts | Sparse full / routine queries | Dense full / routine queries | Dense full / routine ms |
| ---: | ---: | ---: | ---: |
| 4 | 53 / 12 | 53 / 12 | 54 / 10 |
| 12 | 133 / 12 | 53 / 12 | 48 / 10 |
| 19 | 203 / 12 | 53 / 12 | 50 / 11 |

Do not use these local numbers as an iPhone latency promise. The Windows host experienced contention. An isolated page navigation timed out at 30 seconds before a damaged-storage assertion. Cleanup exceeded its watchdog during a PostgreSQL checkpoint. The PostgreSQL log recorded shutdown and the identified Next pair was stopped after checking the executable, parent and port. Later navigation used the same 120-second budget as the main fixture. Long startup, Windows ownership checks and physical Safari remain distinct risks.

### Continuity and coaching

The previous program can supply advisory progression only when compatible accumulation exposures meet the established checks. The goal engine preserves the reported-RIR requirement, measurement boundaries, deload precedence and explicit increment selection. Program edits are previewed before acceptance. The database race tests include competing swaps and START versus a second amendment. A five-workout substitution and count change preserved the deload.

Representative synthetic responses cover historical, weekly and end-of-block citations, malformed and unsupported replies, evidence changes and program import. The workflow is manual copy/paste through existing ChatGPT or Codex access. A generation request binds the latest context on the current device and account. History-based proposals re-read their source workouts before opening an unsaved draft. Review and activation remain separate. No external API, model subscription change or automated posting is needed. These tests verify exchange behavior and do not rate a live provider's coaching quality.

## Safe testing

With explicit disposable database authorization and repository-local dependencies, use PowerShell in trainer-app. Run checks one at a time and keep the source tree stable. The recovery options require native PostgreSQL 17 under Program Files.

- `.\node_modules\.bin\tsx.cmd scripts/trainer2/stage3-journey.ts --qualify --database` runs the database-only drill.
- `.\node_modules\.bin\tsx.cmd scripts/trainer2/stage3-journey.ts --qualify --restart` includes the integrated Chromium journey.
- Follow the [iPhone checklist](STAGE_3_IPHONE.md) on a private, trusted connection. Do not expose a dev server publicly.

## Controlled deployment and rollback

1. Require an independent Stage 4 sign-off on the exact candidate, physical-device evidence and explicit authorization for the target and actions. Verify the deployed revision, migration ledger, runtime grants, configured owner, session admission and write-pause coverage. Confirm the recovery point, restore target, operator and acceptable downtime.
2. Pause all writers, drain requests and preserve any pending device actions. Take an approved full backup, including the legacy data and required roles or their separately verified recreation procedure. Check its identity, checksum and restore into an isolated target. Compare inventories, corrections, units, swaps and acceptance invariants. Stop on any discrepancy.
3. Apply migrations through the repository's approved migration procedure. Compare pre/post inventories and validate grants. Keep writers paused while switching the application. Verify private reads and the export first. Only then admit a controlled owner session and monitor exact retry, correction, START and finish. Stop on inconsistent evidence, authorization drift or duplicate actions.
4. Before new writes, a failed migration can be recovered by restoring the verified pre-change backup into a separate target and switching a compatible prior app to that target after verification. After new writes, pause again and preserve the new state first. Prefer a compatible forward fix. An old application may reject added fields and amendments. Do not simply redeploy an old binary, drop columns or restore an earlier snapshot over newer results. Reconcile all intervening accepted actions before any cutback. Rehearse and authorize each real switch independently.

Post-release options include other program structures, richer modeling, full offline synchronization and native clients. None is a prerequisite for this candidate.
