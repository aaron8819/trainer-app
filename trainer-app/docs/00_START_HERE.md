# 00 Start Here

For task startup, follow [AGENTS.md](../../AGENTS.md) and the
[task and verification guide](../../scripts/codex/README.md#task-and-verification).
This file is the domain-document index, not another execution checklist.

[Trainer2 Stage 3 implementation roadmap](architecture/trainer2/STAGE_3.md)

Trainer2 Skip Workout: [eligibility, audited resolution, endpoint, exact retry, UI and verification](architecture/trainer2/SKIP_WORKOUT.md).

Trainer2 empty execution discard: [lifecycle, command, retained attempts, fresh start and verification](architecture/trainer2/DISCARD_EMPTY_EXECUTION.md).

Trainer2 historical result correction: [command, immutable history, completed readback, permissions and verification](architecture/trainer2/HISTORICAL_SET_CORRECTIONS.md).

Trainer2 explicit completion: [WORKOUT_FINISH](architecture/trainer2/WORKOUT_FINISH.md) owns finish, reviewed results, next selection and final plan closure.

Owner: Aaron  
Last reviewed: 2026-03-04  
Purpose: Canonical entry point for the Trainer app docs. Use this file to find current docs, update docs after code changes, and prevent drift.

This doc covers:
- Documentation map and ownership for `trainer-app/docs`
- Review checklist for schema, API, engine, and UI changes
- Drift prevention rules

Invariants:
- Code is source of truth. If docs conflict with code, docs must change.
- Each canonical doc must include concrete code references.
- Contracts are defined once in `docs/contracts/runtime-contracts.json` and referenced, not duplicated.

Sources of truth:
- `trainer-app/prisma/schema.prisma`
- `trainer-app/src/lib/validation.ts`
- `trainer-app/src/app/api`
- `trainer-app/src/lib/api`
- `trainer-app/src/lib/engine`

## Canonical docs
- `docs/architecture/trainer2/SET_RESULTS.md`: local performed-set recording, corrections, versions, provenance and recovery.
- `docs/architecture/trainer2/WORKOUT_START.md`: local start, immutable initial prescription, next-workout selection and read-only reopening.
- `docs/architecture/trainer2/DRAFT_SLICE.md`: implemented local Trainer2 draft boundary and targeted 2.0 contract clarifications; adjacent hash-verified blueprint/architecture/gap sources describe intended direction, not implemented runtime.
- `docs/01_ARCHITECTURE.md`: runtime architecture and boundaries
- `docs/02_DOMAIN_ENGINE.md`: generation, selection, progression, readiness, periodization, explainability
- `docs/03_DATA_SCHEMA.md`: Prisma models and runtime persistence invariants
- `docs/04_API_CONTRACTS.md`: API surface + validation contracts
- `docs/05_UI_FLOWS.md`: App Router pages and major user flows
- `docs/06_TESTING.md`: test strategy and run commands
- `docs/07_OPERATIONS.md`: env, migrations, seed, verification, production hygiene
- `docs/08_AUDIT_CLI_DB_VALIDATION.md`: direct DB-backed validation runbook for workout-audit CLI
- `docs/09_AUDIT_PLAYBOOK.md`: recurring audit workflow and artifact-reading guide
- `docs/10_HYPERTROPHY_NORTH_STAR.md`: north-star strategy and migration map for the first-principles hypertrophy mesocycle planner; not current runtime behavior until implemented
- `docs/contracts/runtime-contracts.json`: canonical enum/runtime contract values

Reference-only docs:
- `docs/research/` is non-canonical reference material and not a source of runtime truth.
- `docs/architecture/PLANNING_EXECUTION_FOUNDATION_DESIGN.md`: proposed target architecture for plan meaning, exercise identity, measurement-aware execution, history, and Plan Health; not current runtime behavior until implemented

Archived roadmap/design logs:
- `docs/archive/08_MESOCYCLE_SIMPLIFICATION_ROADMAP.md`
- `docs/archive/09_HISTORY_ANALYTICS_DASHBOARD_ROADMAP.md`
- `docs/archive/10_WORKOUT_AUDIT_HARNESS_DESIGN.md`
- `docs/archive/11_HYPERTROHPY_SESSION_GENERATION_ENGINE_REFACTOR`
- These files are historical decision logs and implementation history, not active contract sources.
- Durable outcomes from these docs are captured in canonical docs `01/02/04/05/06/07/08/09`.

## Docs Review Checklist

### When to update docs
- Schema change: any edit under `prisma/schema.prisma` or new migration under `prisma/migrations`
- API contract change: any Zod schema edit in `src/lib/validation.ts` or API route payload change in `src/app/api`
- Engine logic change: any edit in `src/lib/engine` or orchestration behavior in `src/lib/api`
- UI flow change: any route/page or major workflow change under `src/app` or `src/components`

### What to update
- Schema/model changes: update `docs/03_DATA_SCHEMA.md` and, when enum-related, `docs/contracts/runtime-contracts.json`
- Request/response contract changes: update `docs/04_API_CONTRACTS.md` and `docs/contracts/runtime-contracts.json` when enums changed
- Generation/progression/readiness logic changes: update `docs/02_DOMAIN_ENGINE.md`
- Route/navigation/user flow changes: update `docs/05_UI_FLOWS.md`
- Operational or script changes: update `docs/07_OPERATIONS.md`
- Audit workflow or artifact-interpretation changes: update `docs/08_AUDIT_CLI_DB_VALIDATION.md` and/or `docs/09_AUDIT_PLAYBOOK.md`
- Test command/config changes: update `docs/06_TESTING.md`

### How to prevent contradictions
- Link directly to implementation paths (not prose-only restatements)
- Keep one canonical location per topic
- Do not copy enum values into multiple files; reference `docs/contracts/runtime-contracts.json`
- Prefer short invariants over speculative roadmap language
- Before archiving roadmap/design docs, migrate durable invariants and contracts into canonical docs `01-09`.

Trainer2 future-only back-extension updates: [Pending exercise amendments](architecture/trainer2/PENDING_EXERCISE_AMENDMENTS.md).

[Stage 5 remediation and release gates](architecture/trainer2/STAGE_5.md) · [Dotty feasibility](architecture/trainer2/STAGE_5_DOTTY.md)

[Stage 3 engineering evidence and release gates](architecture/trainer2/STAGE_3_READINESS.md) · [Physical iPhone checklist](architecture/trainer2/STAGE_3_IPHONE.md)
