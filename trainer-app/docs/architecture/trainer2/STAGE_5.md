# Stage 5 candidate and verification guide

Production remains on hold. Local branch `codex/stage-5` extends `fc426cd4c1cfadefced89ac185d24a9b3511e08e`. The expected baseline is `ec908bb640fc4b1bc95d7d3fd5c8ab67eacda690` from the Stage 3 handoff and local origin/master. Recheck actual deployment and schema identity under separate authorization. Record `git rev-parse HEAD HEAD^{tree}` and `git status --short` from the delivered checkout before review.

## Changes and reproduction

1. Amend reps/rest, substitute a weighted back extension, change reps again, switch back and repeat. The former SQL guard rejected a prior amendment. Migration 20261224000000 reads the same effective position as preview under the existing account lock. The historical command still supports mixed workout rows and pre-builder prescriptions. Its measurement conversion uses the series editor's swap policy. The database journey checks target identities, both orders, deload rounding, stale preview, a START race and prior results.
2. Two tabs could race the storage comparison. Workout.tsx now mounts one account editor under an exclusive Web Lock. A waiting tab loads fresh data on handoff. Use HTTPS or trusted loopback. Close the other workout tab to release it. Local drafts, exact pending submissions and confirmed results remain separate. DraftRecovery.tsx shows raw copies for manual preservation or selective discard. Always inspect server results before re-entering a value. Device storage can be cleared or evicted. Workout start, set and exercise additions, swaps, finish and discard use durable local storage with session migration. The navigation receipt and plan authoring, week advance, occurrence skip and plan amendment confirmations remain tab scoped. Check the program before retrying these after a restart.
3. The four-day, six-set, zero-rest squat proposal used to pass structural checks. ProgramExchange.tsx now requires explicit proposal review. Record hard exclusions with the equipment and exercise selectors. Simple explicit equipment prohibitions in the brief are also recognized. Other prose, schedule and physical limitations need human review. Time estimates use 90 seconds of setup per exercise, 45 seconds per set and prescribed rests between sets. No inference of actual duration or health status. Opening, saving and activating remain separate decisions. The device profile and reflections belong to this browser. Do not assume they follow a sign-in.
4. The rehearsal now creates real instruction, skip, discard and addition records through the command owners before migration. Both restores compare public table contents, check accepted actions and join a legacy workout to its exercise, prescription and log. The Trainer2 v1 export covers Trainer2 training history and excludes legacy, identity, credentials, journal and browser data. A full database archive is required to restore operational state. The disposable restores reuse roles inside one native cluster and cannot prove provider recovery.

## Evidence contract

If Start, Finish, Discard, a swap or an addition cannot be read, the workout shows the retained device and tab copies. Copy any needed values, discard only the damaged copy and check the reloaded workout before proceeding. Reload fetches the current workout or program from the server. A remaining valid request can be checked with its original action ID. No request is submitted by discarding a copy.

Authenticated GET /api/trainer2/evidence uses the existing reader and a read-only repeatable-read transaction. Supply mode=latest for up to twenty finished workouts plus current program coverage, repeated id parameters for a fixed selection of up to twenty, or plan for one schedule. Empty selection reads constraints. The server checks the account, immutable snapshots, revision and amendment digests. History reads use pages of five. Schedules show all occurrences for represented plans. Only selected sessions contain detailed performance. A finished session can include missing sets. Pending days are not missed sessions. A historical selection fixes membership and still checks for corrections. Latest also checks the accepted sequence. Single-workout reviews check the individual result versions. Imported interpretations remain advisory.

## Reproduce on Windows

Use Node 24.21.0 and npm 11.19.0, repository dependencies and PostgreSQL 17 in the native Program Files location. Run from trainer-app with no target credentials. Do not run the fixture without the native pg_ctl.exe. Keep source fixed during verification. Use the repository verification plan against the Stage 3 base. Run `.\node_modules\.bin\tsx.cmd scripts/trainer2/stage3-journey.ts --qualify --restart` for the synthetic Chromium and database drill or replace --restart with --database for the database path alone. Inspect artifacts/trainer2/logger-verify-* for source, before/after restore manifests, checks and teardown. Keep archives and browser state private.

## Physical iPhone Safari gate

Use the [private device setup](STAGE_3_IPHONE.md) with this checkout. Record candidate, device, iOS, origin, timestamp and pass/fail per item. This gate is outstanding.

- [ ] Log one-handed with the keyboard open. Check fractional pounds, inherited versus reported RIR and fast double taps.
- [ ] Defer, manually jump, return, add and skip sets. Verify delayed responses preserve manual selection.
- [ ] Override rest, reload, lock the phone, switch apps and return. Check the deadline and selected override.
- [ ] Open a second tab. Confirm it waits, close the first and check handoff. Force quit Safari with typed input. Reopen and verify values.
- [ ] Interrupt a submit on weak connectivity. Retry after reconnect and verify exactly one confirmed result and timer.
- [ ] Test conflicting and malformed synthetic copies. Preserve one, discard the other, reload, verify confirmed results, finish and reopen.
- [ ] Review previous workouts, corrections, deload labels, profile, proposal warnings and private export in Files.

## Deployment and rollback after separate approval

1. Obtain independent review and required hosted checks for the exact tree. Confirm trusted build provenance, deployment mode, feature flags, owner, session boundary, roles, grants, target migration ledger and checksums. Verify target drift and pending migrations in an isolated equivalent environment. Stop on any mismatch.
2. Pause writers, drain requests and reconcile pending actions. Take a full authorized backup, record checksum and restore into a separate target with roles, access policies and external identity configuration verified. Check legacy and Trainer2 data and acceptance invariants. Confirm the rollback owner and switch procedure.
3. Under approved maintenance apply the three [Stage 3 migrations](STAGE_3_READINESS.md) in chronological order and then 20261224000000_trainer2_compose_substitutions. Verify schema, function definitions, privileges and history before enabling the matching application. Check authenticated and denied reads, resume writes only under approval and monitor errors and result counts.
4. Before new writes, switch to the verified prior application and restored pre-change target if needed. After new writes, pause again, preserve the current database, reconcile every intervening action and prefer a forward fix. Never overwrite newer results or assume an older binary accepts new commands.

### Managed trigger privileges

During the approved maintenance window, exclude other DDL writers through migration and privilege verification. Immediately after migration, run this separately approved owner operation on the verified target. Keep application writes paused.

```sql
REVOKE EXECUTE ON FUNCTION public.trainer2_conclusion_seal()
FROM PUBLIC, anon, authenticated, service_role;
```

Require only owner privileges on this invoker function. Verify effective EXECUTE is false for all three API roles and all three Trainer2 roles. Check that its only trigger is the enabled, initially deferred constraint trigger on public."Trainer2Plan". The draft runtime needs SELECT on the matching outcome through RLS. Stop if any check fails. Do not replay the fresh-role provisioning script. On disposable PostgreSQL verify a valid conclusion commits and forcing the named constraint without the outcome raises TRAINER2_CONCLUSION_OUTCOME.

Defer global offline sync, removal of legacy commands, broad UI changes, years-scale profiling and cross-device profile synchronization. [Dotty feasibility](STAGE_5_DOTTY.md) is separate from release.
