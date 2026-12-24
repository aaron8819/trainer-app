import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

export const EXPECTED_MIGRATION_CHAIN = [
  "20260222_baseline",
  "20260223143249_add_weekly_schedule_to_constraints",
  "20260223155208_add_strength_hypertrophy_goal_options",
  "20260224145954_mesocycle_lifecycle_foundation",
  "20260307120000_add_mesocycle_week_close",
  "20260310120000_add_mesocycle_handoff_state",
  "20260317103000_add_mesocycle_slot_sequence_json",
  "20260319120000_add_mesocycle_slot_plan_seed_json",
  "20260602120000_add_pre_session_readiness_snapshot",
  "20260619120000_add_set_log_intent",
  "20260713180000_add_immutable_mesocycle_seed_revisions",
  "20260714120000_add_workout_exercise_stimulus_snapshot",
  "20260714120000_retire_exercise_exposure_projection",
  "20260714180000_add_post_session_review_snapshots",
  "20260714210000_make_pre_session_readiness_snapshots_atomic",
  "20260726120000_add_active_macrocycle_foundation",
  "20260727010000_add_plan_management_fields",
  "20260728120000_add_finishers_phase_1",
  "20260803120000_add_finisher_management",
  "20260804120000_add_custom_hypertrophy_plan_drafts",
  "20260807120000_add_exercise_measurement_foundation",
  "20260813120000_add_anti_extension_movement_pattern",
  "20260823120000_add_zero_load_meaning",
  "20260909120000_trainer2_drafts",
  "20260910020000_trainer2_acceptance_integrity",
  "20260913120000_trainer2_activation",
  "20260914010000_trainer2_workout_start",
  "20260914020000_trainer2_set_results",
  "20260914030000_trainer2_workout_finish",
  "20260915010000_trainer2_historical_set_corrections",
  "20260915020000_trainer2_discard_empty_execution",
  "20260915030000_trainer2_skip_occurrence",
  "20260916010000_trainer2_optional_correction_reason",
  "20260922010000_trainer2_set_skip",
  "20260924190000_trainer2_single_user_access",
  "20260930010000_trainer2_exercise_swap",
  "20261001010000_trainer2_add_set",
  "20261002010000_trainer2_add_exercise",
  "20261004010000_trainer2_current_week_selection",
  "20261004020000_trainer2_explicit_week_advance",
  "20261118010000_trainer2_pending_exercise_amendment",
  "20261223000000_trainer2_conclude_plan",
  "20261223010000_trainer2_pending_prescription",
  "20261223020000_trainer2_remaining_workouts",
  "20261224000000_trainer2_compose_substitutions",
] as const;

export type LedgerRow = {
  id: string;
  migrationName: string;
  checksum: string | null;
  finishedAt: string | null;
  rolledBackAt: string | null;
  logs: string | null;
  appliedStepsCount: number;
};

export type ColumnFact = {
  table: string;
  name: string;
  type: string;
  nullable: boolean;
  default: string | null;
};

export type EnumFact = { name: string; values: string[] };
export type IndexFact = {
  table: string;
  name: string;
  unique: boolean;
  columns: string[];
  predicate: string | null;
  nullsNotDistinct?: boolean;
  valid?: boolean;
  ready?: boolean;
  live?: boolean;
  constraintName?: string | null;
  constraintType?: string | null;
};
export type ConstraintFact = { table: string; name: string; type: string; definition: string };
export type TriggerFact = { table: string; name: string; definition: string };
export type FunctionFact = { name: string; definition: string };
export type CatalogSnapshot = {
  tables: string[];
  columns: ColumnFact[];
  enums: EnumFact[];
  indexes: IndexFact[];
  constraints: ConstraintFact[];
  triggers: TriggerFact[];
  functions: FunctionFact[];
  unableToVerify?: string[];
};

export type CheckedInMigration = {
  name: string;
  checksum: string;
  compatibleChecksums?: string[];
  sqlPath: string;
};

export type UniquenessRepresentation =
  | "standalone_unique_index"
  | "standalone_non_unique_index"
  | "unique_constraint_backed_index"
  | "missing"
  | "incompatible_constraint_backed_index";

export type BaselineUniquenessExpectation = {
  table: string;
  name: string;
  columns: string[];
  predicate: string | null;
  nullsNotDistinct: boolean;
  expectedRepresentation: "standalone_unique_index";
  pendingMigrationDependsOnRepresentation: boolean;
};

export const BASELINE_UNIQUENESS_EXPECTATIONS: readonly BaselineUniquenessExpectation[] = [
  {
    table: "ExerciseAlias",
    name: "ExerciseAlias_alias_key",
    columns: ["alias"],
    predicate: null,
    nullsNotDistinct: false,
    expectedRepresentation: "standalone_unique_index",
    pendingMigrationDependsOnRepresentation: false,
  },
  {
    table: "WorkoutTemplateExercise",
    name: "WorkoutTemplateExercise_templateId_orderIndex_key",
    columns: ["templateId", "orderIndex"],
    predicate: null,
    nullsNotDistinct: false,
    expectedRepresentation: "standalone_unique_index",
    pendingMigrationDependsOnRepresentation: false,
  },
] as const;

type ObjectKind =
  | "table"
  | "column"
  | "enum_value"
  | "index"
  | "constraint"
  | "trigger"
  | "function";
type ObjectExpectation = {
  kind: ObjectKind;
  name: string;
  table?: string;
  enumName?: string;
  column?: Pick<ColumnFact, "type" | "nullable" | "default">;
  index?: Pick<IndexFact, "unique" | "columns" | "predicate">;
  constraint?: Pick<ConstraintFact, "type" | "definition">;
  definitionIncludes?: string[];
  replacesExisting?: boolean;
};

export type PendingMigrationExpectation = {
  migration: string;
  effect: "objects" | "comments_only";
  retainedObjects?: string[];
  objects: ObjectExpectation[];
};

export const PENDING_ARCHITECTURE_MANIFEST: readonly PendingMigrationExpectation[] = [
  {
    migration: "20260713180000_add_immutable_mesocycle_seed_revisions",
    effect: "objects",
    objects: [
      { kind: "table", name: "MesocycleSeedRevision" },
      ...[
        ["id", "text", false, null], ["mesocycleId", "text", false, null],
        ["revision", "integer", false, null], ["seedPayload", "jsonb", false, null],
        ["payloadHash", "text", true, null], ["hashAlgorithm", "text", true, null],
        ["provenanceStatus", "text", false, null], ["creationReason", "text", false, null],
        ["actorSource", "text", true, null], ["sourceRevisionId", "text", true, null],
        ["activatedAt", "timestamp(3) without time zone", false, "CURRENT_TIMESTAMP"],
        ["createdAt", "timestamp(3) without time zone", false, "CURRENT_TIMESTAMP"],
      ].map(([name, type, nullable, defaultValue]) => ({ kind: "column" as const, table: "MesocycleSeedRevision", name: name as string, column: { type: type as string, nullable: nullable as boolean, default: defaultValue as string | null } })),
      { kind: "column", table: "Mesocycle", name: "currentSeedRevisionId", column: { type: "text", nullable: true, default: null } },
      { kind: "column", table: "Workout", name: "seedRevisionId", column: { type: "text", nullable: true, default: null } },
      { kind: "column", table: "Workout", name: "seedRevisionNumber", column: { type: "integer", nullable: true, default: null } },
      { kind: "column", table: "Workout", name: "seedPayloadHash", column: { type: "text", nullable: true, default: null } },
      { kind: "constraint", table: "MesocycleSeedRevision", name: "MesocycleSeedRevision_pkey", constraint: { type: "p", definition: "PRIMARY KEY (id)" } },
      { kind: "index", table: "Mesocycle", name: "Mesocycle_currentSeedRevisionId_key", index: { unique: true, columns: ["currentSeedRevisionId"], predicate: null } },
      { kind: "index", table: "MesocycleSeedRevision", name: "MesocycleSeedRevision_mesocycleId_revision_key", index: { unique: true, columns: ["mesocycleId", "revision"], predicate: null } },
      { kind: "index", table: "MesocycleSeedRevision", name: "MesocycleSeedRevision_mesocycleId_payloadHash_key", index: { unique: true, columns: ["mesocycleId", "payloadHash"], predicate: null } },
      { kind: "index", table: "MesocycleSeedRevision", name: "MesocycleSeedRevision_sourceRevisionId_idx", index: { unique: false, columns: ["sourceRevisionId"], predicate: null } },
      { kind: "index", table: "MesocycleSeedRevision", name: "MesocycleSeedRevision_mesocycleId_activatedAt_idx", index: { unique: false, columns: ["mesocycleId", "activatedAt"], predicate: null } },
      { kind: "index", table: "Workout", name: "Workout_seedRevisionId_idx", index: { unique: false, columns: ["seedRevisionId"], predicate: null } },
      { kind: "constraint", table: "MesocycleSeedRevision", name: "MesocycleSeedRevision_mesocycleId_fkey", constraint: { type: "f", definition: "FOREIGN KEY (\"mesocycleId\") REFERENCES \"Mesocycle\"(id) ON UPDATE CASCADE ON DELETE RESTRICT" } },
      { kind: "constraint", table: "MesocycleSeedRevision", name: "MesocycleSeedRevision_sourceRevisionId_fkey", constraint: { type: "f", definition: "FOREIGN KEY (\"sourceRevisionId\") REFERENCES \"MesocycleSeedRevision\"(id) ON UPDATE CASCADE ON DELETE RESTRICT" } },
      { kind: "constraint", table: "Mesocycle", name: "Mesocycle_currentSeedRevisionId_fkey", constraint: { type: "f", definition: "FOREIGN KEY (\"currentSeedRevisionId\") REFERENCES \"MesocycleSeedRevision\"(id) ON UPDATE CASCADE ON DELETE RESTRICT" } },
      { kind: "constraint", table: "Workout", name: "Workout_seedRevisionId_fkey", constraint: { type: "f", definition: "FOREIGN KEY (\"seedRevisionId\") REFERENCES \"MesocycleSeedRevision\"(id) ON UPDATE CASCADE ON DELETE RESTRICT" } },
      { kind: "function", name: "prevent_mesocycle_seed_revision_mutation", definitionIncludes: ["MesocycleSeedRevision rows are immutable"] },
      { kind: "trigger", table: "MesocycleSeedRevision", name: "MesocycleSeedRevision_immutable_mutation", definitionIncludes: ["BEFORE DELETE OR UPDATE", "prevent_mesocycle_seed_revision_mutation"] },
    ],
  },
  {
    migration: "20260714120000_add_workout_exercise_stimulus_snapshot",
    effect: "objects",
    objects: [{ kind: "column", table: "WorkoutExercise", name: "stimulusAccountingSnapshot", column: { type: "jsonb", nullable: true, default: null } }],
  },
  {
    migration: "20260714120000_retire_exercise_exposure_projection",
    effect: "comments_only",
    retainedObjects: ["ExerciseExposure"],
    objects: [],
  },
  {
    migration: "20260714180000_add_post_session_review_snapshots",
    effect: "objects",
    objects: [
      { kind: "table", name: "PostSessionReviewSnapshot" },
      ...[
        ["id", "text", false, null], ["workoutId", "text", false, null],
        ["contractVersion", "integer", false, null], ["computationPolicyVersion", "integer", false, null],
        ["payload", "jsonb", false, null], ["payloadHash", "text", false, null],
        ["evidenceFingerprint", "text", false, null], ["provenance", "text", false, null],
        ["finalizedAt", "timestamp(3) without time zone", false, null],
        ["createdAt", "timestamp(3) without time zone", false, "CURRENT_TIMESTAMP"],
      ].map(([name, type, nullable, defaultValue]) => ({ kind: "column" as const, table: "PostSessionReviewSnapshot", name: name as string, column: { type: type as string, nullable: nullable as boolean, default: defaultValue as string | null } })),
      { kind: "constraint", table: "PostSessionReviewSnapshot", name: "PostSessionReviewSnapshot_pkey", constraint: { type: "p", definition: "PRIMARY KEY (id)" } },
      { kind: "constraint", table: "PostSessionReviewSnapshot", name: "PostSessionReviewSnapshot_provenance_check", definitionIncludes: ["provenance", "legacy_derived", "legacy_unknown"] },
      { kind: "index", table: "PostSessionReviewSnapshot", name: "PostSessionReviewSnapshot_workoutId_key", index: { unique: true, columns: ["workoutId"], predicate: null } },
      { kind: "index", table: "PostSessionReviewSnapshot", name: "PostSessionReviewSnapshot_provenance_finalizedAt_idx", index: { unique: false, columns: ["provenance", "finalizedAt"], predicate: null } },
      { kind: "index", table: "PostSessionReviewSnapshot", name: "PostSessionReviewSnapshot_contractVersion_computationPolicyVers", index: { unique: false, columns: ["contractVersion", "computationPolicyVersion"], predicate: null } },
      { kind: "constraint", table: "PostSessionReviewSnapshot", name: "PostSessionReviewSnapshot_workoutId_fkey", constraint: { type: "f", definition: "FOREIGN KEY (\"workoutId\") REFERENCES \"Workout\"(id) ON UPDATE CASCADE ON DELETE RESTRICT" } },
      { kind: "function", name: "prevent_post_session_review_snapshot_mutation", definitionIncludes: ["PostSessionReviewSnapshot rows are immutable"] },
      { kind: "trigger", table: "PostSessionReviewSnapshot", name: "PostSessionReviewSnapshot_immutable_mutation", definitionIncludes: ["BEFORE DELETE OR UPDATE", "prevent_post_session_review_snapshot_mutation"] },
    ],
  },
  {
    migration: "20260714210000_make_pre_session_readiness_snapshots_atomic",
    effect: "objects",
    objects: [
      ...[
        "identityStatus", "identityContractVersion", "identityJson", "identityHash", "targetHash",
        "payloadHash", "readinessEvidenceFingerprint", "projectionFingerprint", "seedRevisionId",
        "seedRevisionNumber", "seedPayloadHash", "prescriptionFingerprint",
      ].map((name) => ({ kind: "column" as const, table: "PreSessionReadinessSnapshot", name, column: {
        type: ["identityContractVersion", "seedRevisionNumber"].includes(name) ? "integer" : ["identityJson"].includes(name) ? "jsonb" : "text",
        nullable: name !== "identityStatus",
        default: name === "identityStatus" ? "'LEGACY_UNKNOWN'::text" : null,
      } })),
      { kind: "constraint", table: "PreSessionReadinessSnapshot", name: "psrs_identity_status_check", definitionIncludes: ["identityStatus", "LEGACY_UNKNOWN", "EXACT"] },
      { kind: "constraint", table: "PreSessionReadinessSnapshot", name: "psrs_exact_identity_complete_check", definitionIncludes: ["identityContractVersion", "readinessEvidenceFingerprint", "projectionFingerprint"] },
      { kind: "index", table: "PreSessionReadinessSnapshot", name: "psrs_exact_identity_lookup_idx", index: { unique: false, columns: ["userId", "identityHash"], predicate: null } },
      { kind: "index", table: "PreSessionReadinessSnapshot", name: "psrs_target_history_idx", index: { unique: false, columns: ["userId", "targetHash", "createdAt DESC"], predicate: null } },
      { kind: "index", table: "PreSessionReadinessSnapshot", name: "psrs_one_active_exact_identity_uidx", index: { unique: true, columns: ["userId", "identityHash"], predicate: "(\"invalidatedAt\" IS NULL) AND (\"identityStatus\" = 'EXACT'::text)" } },
      { kind: "index", table: "PreSessionReadinessSnapshot", name: "psrs_one_active_target_uidx", index: { unique: true, columns: ["userId", "targetHash"], predicate: "(\"invalidatedAt\" IS NULL) AND (\"identityStatus\" = 'EXACT'::text)" } },
    ],
  },
  {
    migration: "20260726120000_add_active_macrocycle_foundation",
    effect: "objects",
    objects: [
      {
        kind: "column",
        table: "User",
        name: "activeMacroCycleId",
        column: { type: "text", nullable: true, default: null },
      },
      {
        kind: "index",
        table: "User",
        name: "User_activeMacroCycleId_key",
        index: {
          unique: true,
          columns: ["activeMacroCycleId"],
          predicate: null,
        },
      },
      {
        kind: "index",
        table: "Mesocycle",
        name: "Mesocycle_one_active_per_macrocycle",
        index: {
          unique: true,
          columns: ["macroCycleId"],
          predicate: "(\"isActive\" = true)",
        },
      },
      {
        kind: "constraint",
        table: "User",
        name: "User_activeMacroCycleId_fkey",
        definitionIncludes: [
          "activeMacroCycleId",
          "MacroCycle",
          "ON DELETE RESTRICT",
        ],
      },
      {
        kind: "constraint",
        table: "Mesocycle",
        name: "Mesocycle_active_state_check",
        definitionIncludes: [
          "isActive",
          "COMPLETED",
          "AWAITING_HANDOFF",
        ],
      },
    ],
  },
  {
    migration: "20260727010000_add_plan_management_fields",
    effect: "objects",
    objects: [
      {
        kind: "column",
        table: "MacroCycle",
        name: "name",
        column: {
          type: "character varying(60)",
          nullable: false,
          default: "'Hypertrophy Plan'::character varying",
        },
      },
      {
        kind: "column",
        table: "MacroCycle",
        name: "archivedAt",
        column: {
          type: "timestamp(3) without time zone",
          nullable: true,
          default: null,
        },
      },
      {
        kind: "index",
        table: "MacroCycle",
        name: "MacroCycle_userId_archivedAt_updatedAt_idx",
        index: {
          unique: false,
          columns: ["userId", "archivedAt", "updatedAt"],
          predicate: null,
        },
      },
      {
        kind: "constraint",
        table: "MacroCycle",
        name: "MacroCycle_name_length_check",
        definitionIncludes: ["char_length", "name", "60"],
      },
    ],
  },
  {
    migration: "20260804120000_add_custom_hypertrophy_plan_drafts",
    effect: "objects",
    objects: [
      { kind: "table", name: "HypertrophyPlanDraft" },
      {
        kind: "column",
        table: "MacroCycle",
        name: "scheduleAnchoredAt",
        column: {
          type: "timestamp(3) without time zone",
          nullable: true,
          default: "CURRENT_TIMESTAMP",
        },
      },
      ...[
        ["macroCycleId", "text", false, null],
        ["payload", "jsonb", false, null],
        ["revision", "integer", false, "1"],
        ["createdAt", "timestamp(3) without time zone", false, "CURRENT_TIMESTAMP"],
        ["updatedAt", "timestamp(3) without time zone", false, null],
      ].map(([name, type, nullable, defaultValue]) => ({
        kind: "column" as const,
        table: "HypertrophyPlanDraft",
        name: name as string,
        column: {
          type: type as string,
          nullable: nullable as boolean,
          default: defaultValue as string | null,
        },
      })),
      {
        kind: "constraint",
        table: "HypertrophyPlanDraft",
        name: "HypertrophyPlanDraft_pkey",
        definitionIncludes: ["PRIMARY KEY", "macroCycleId"],
      },
      {
        kind: "constraint",
        table: "HypertrophyPlanDraft",
        name: "HypertrophyPlanDraft_macroCycleId_fkey",
        definitionIncludes: ["MacroCycle", "ON DELETE CASCADE"],
      },
      {
        kind: "constraint",
        table: "HypertrophyPlanDraft",
        name: "HypertrophyPlanDraft_revision_check",
        definitionIncludes: ["revision", ">= 1"],
      },
    ],
  },
  {
    migration: "20260807120000_add_exercise_measurement_foundation",
    effect: "objects",
    objects: [
      ...["measurementProfile", "loadConvention", "repBasis"].flatMap((name) => [
        {
          kind: "column" as const,
          table: "Exercise",
          name,
          column: {
            type:
              name === "measurementProfile"
                ? '"MeasurementProfile"'
                : name === "loadConvention"
                  ? '"LoadConvention"'
                  : '"RepBasis"',
            nullable: true,
            default: null,
          },
        },
        {
          kind: "column" as const,
          table: "WorkoutExercise",
          name,
          column: {
            type:
              name === "measurementProfile"
                ? '"MeasurementProfile"'
                : name === "loadConvention"
                  ? '"LoadConvention"'
                  : '"RepBasis"',
            nullable: true,
            default: null,
          },
        },
      ]),
      {
        kind: "constraint",
        table: "Exercise",
        name: "Exercise_measurement_tuple_check",
        definitionIncludes: ["measurementProfile", "REPS_ASSISTED", "DISPLAYED_ASSISTANCE"],
      },
      {
        kind: "constraint",
        table: "WorkoutExercise",
        name: "WorkoutExercise_measurement_tuple_check",
        definitionIncludes: ["measurementProfile", "REPS_ASSISTED", "DISPLAYED_ASSISTANCE"],
      },
    ],
  },
  {
    migration: "20260813120000_add_anti_extension_movement_pattern",
    effect: "objects",
    objects: [
      {
        kind: "enum_value",
        enumName: "MovementPatternV2",
        name: "ANTI_EXTENSION",
      },
    ],
  },
  {
    migration: "20260823120000_add_zero_load_meaning",
    effect: "objects",
    objects: [
      {
        kind: "enum_value",
        enumName: "ZeroLoadMeaning",
        name: "BODYWEIGHT_NO_ADDED_LOAD",
      },
      {
        kind: "enum_value",
        enumName: "ZeroLoadMeaning",
        name: "MACHINE_DEFAULT_NO_ADDED_LOAD",
      },
      ...["Exercise", "WorkoutExercise"].map((table) => ({
        kind: "column" as const,
        table,
        name: "zeroLoadMeaning",
        column: {
          type: '"ZeroLoadMeaning"',
          nullable: true,
          default: null,
        },
      })),
    ],
  },
  {
    migration: "20260930010000_trainer2_exercise_swap", effect: "objects",
    objects: [
      { kind: "table", name: "Trainer2ExerciseSwap" },
      { kind: "column", table: "Trainer2SetResultRevision", name: "assignment", column: { type: "jsonb", nullable: true, default: null } },
      ...["trainer2_swap_immutable", "trainer2_swap_guard", "trainer2_swap_seal"].map(name => ({ kind: "trigger" as const, table: "Trainer2ExerciseSwap", name, definitionIncludes: [name] })),
    ],
  },
  {
    migration: "20261001010000_trainer2_add_set", effect: "objects",
    objects: [
      { kind: "table", name: "Trainer2SetAddition" },
      ...["trainer2_addition_immutable", "trainer2_addition_guard", "trainer2_addition_seal"].map(name => ({ kind: "trigger" as const, table: "Trainer2SetAddition", name, definitionIncludes: [name] })),
    ],
  },
  {
    migration: "20261002010000_trainer2_add_exercise", effect: "objects",
    objects: [
      { kind: "table", name: "Trainer2ExerciseAddition" },
      ...["trainer2_exercise_addition_immutable", "trainer2_exercise_addition_guard", "trainer2_exercise_addition_seal"].map(name => ({ kind: "trigger" as const, table: "Trainer2ExerciseAddition", name, definitionIncludes: [name] })),
    ],
  },
  {
    migration: "20261004010000_trainer2_current_week_selection", effect: "objects",
    objects: [
      { kind: "function", name: "trainer2_current_week_eligible", definitionIncludes: ["trainer2_occurrence_resolved"] },
    ],
  },
  {
    migration: "20261004020000_trainer2_explicit_week_advance", effect: "objects",
    objects: [
      { kind: "table", name: "Trainer2WeekAdvance" },
      { kind: "column", table: "Trainer2Plan", name: "currentWeekIndex", column: {type: "integer", nullable: false, default: "0"} },
      { kind: "function", name: "trainer2_authored_weeks", definitionIncludes: ["lag", "sum"] },
      { kind: "function", name: "trainer2_current_week_eligible", replacesExisting: true, definitionIncludes: ["trainer2_authored_weeks", "currentWeekIndex", "trainer2_occurrence_resolved"] },
      ...["trainer2_week_immutable","trainer2_week_guard","trainer2_week_seal"].map(name=>({kind:"trigger" as const,table:"Trainer2WeekAdvance",name,definitionIncludes:[name]})),
    ],
  },
  {
    migration: "20261118010000_trainer2_pending_exercise_amendment", effect: "objects",
    objects: [
      { kind: "table", name: "Trainer2PlanExerciseAmendment" },
      { kind: "function", name: "trainer2_amendment_binding", definitionIncludes: ["Trainer2PlanExerciseAmendment", "version"] },
      { kind: "function", name: "trainer2_amended_occurrence", definitionIncludes: ["Trainer2PlanExerciseAmendment", "replacements"] },
      { kind: "function", name: "trainer2_start_guard", replacesExisting: true, definitionIncludes: ["trainer2_amended_occurrence", "TRAINER2_START_AMENDMENT"] },
      { kind: "function", name: "trainer2_check_acceptance", replacesExisting: true, definitionIncludes: ["AmendPendingExercise", "Trainer2PlanExerciseAmendment"] },
      ...["trainer2_amendment_immutable", "trainer2_amendment_guard", "trainer2_amendment_seal"].map(name => ({ kind: "trigger" as const, table: "Trainer2PlanExerciseAmendment", name, definitionIncludes: [name] })),
    ],
  },
  {
    migration: "20261223000000_trainer2_conclude_plan", effect: "objects",
    objects: [
      { kind: "column", table: "Trainer2Plan", name: "conclusionActionId", column: { type: "uuid", nullable: true, default: null } },
      { kind: "function", name: "trainer2_activation_guard", replacesExisting: true, definitionIncludes: ["ConcludedEarly", "conclusionActionId"] },
      { kind: "function", name: "trainer2_check_acceptance", replacesExisting: true, definitionIncludes: ["AmendPendingExercise", "Trainer2PlanExerciseAmendment", "ConcludePlan"] },
      { kind: "function", name: "trainer2_conclusion_seal", definitionIncludes: ["TRAINER2_CONCLUSION_OUTCOME"] },
      { kind: "trigger", table: "Trainer2Plan", name: "trainer2_conclusion_seal", definitionIncludes: ["DEFERRABLE INITIALLY DEFERRED", "trainer2_conclusion_seal"] },
    ],
  },
  {
    migration: "20261223010000_trainer2_pending_prescription", effect: "objects",
    objects: [{ kind: "function", name: "trainer2_amendment_guard", replacesExisting: true, definitionIncludes: ["restSeconds", "TRAINER2_AMENDMENT_INTENT"] }],
  },
  {
    migration: "20261223020000_trainer2_remaining_workouts", effect: "objects",
    objects: [{ kind: "function", name: "trainer2_amendment_guard", replacesExisting: true, definitionIncludes: ["restSeconds", "TRAINER2_AMENDMENT_INTENT", "series"] }],
  },
  {
    migration: "20261224000000_trainer2_compose_substitutions", effect: "objects",
    objects: [{ kind: "function", name: "trainer2_amendment_guard", replacesExisting: true, definitionIncludes: ["restSeconds", "TRAINER2_AMENDMENT_INTENT", "series", "trainer2_amended_occurrence"] }],
  },
] as const;

type DefinitionExpectation =
  | ({ kind: "table"; name: string })
  | ({ kind: "column" } & ColumnFact)
  | ({ kind: "enum" } & EnumFact)
  | ({ kind: "index" } & IndexFact)
  | ({ kind: "constraint" } & ConstraintFact);

const column = (
  table: string,
  name: string,
  type: string,
  nullable: boolean,
  defaultValue: string | null = null,
): DefinitionExpectation => ({ kind: "column", table, name, type, nullable, default: defaultValue });

export const APPLIED_SCHEMA_EXPECTATIONS: readonly DefinitionExpectation[] = [
  { kind: "table", name: "ExerciseExposure" },
  column("Constraints", "weeklySchedule", '"WorkoutSessionIntent"[]', true, "ARRAY[]::\"WorkoutSessionIntent\"[]"),
  { kind: "enum", name: "PrimaryGoal", values: ["HYPERTROPHY", "STRENGTH", "FAT_LOSS", "ATHLETICISM", "GENERAL_HEALTH", "STRENGTH_HYPERTROPHY"] },
  { kind: "enum", name: "SecondaryGoal", values: ["POSTURE", "CONDITIONING", "INJURY_PREVENTION", "NONE", "STRENGTH"] },
  { kind: "enum", name: "MesocycleState", values: ["ACTIVE_ACCUMULATION", "ACTIVE_DELOAD", "COMPLETED", "AWAITING_HANDOFF"] },
  { kind: "enum", name: "MesocyclePhase", values: ["ACCUMULATION", "DELOAD"] },
  { kind: "enum", name: "MesocycleExerciseRoleType", values: ["CORE_COMPOUND", "ACCESSORY"] },
  { kind: "enum", name: "MesocycleWeekCloseStatus", values: ["PENDING_OPTIONAL_GAP_FILL", "RESOLVED"] },
  { kind: "enum", name: "MesocycleWeekCloseResolution", values: ["NO_GAP_FILL_NEEDED", "GAP_FILL_COMPLETED", "GAP_FILL_DISMISSED", "AUTO_DISMISSED"] },
  { kind: "enum", name: "SetIntent", values: ["WORK", "WARMUP"] },
  ...[
    ["accumulationSessionsCompleted", "integer", false, "0"],
    ["daysPerWeek", "integer", false, "3"],
    ["deloadSessionsCompleted", "integer", false, "0"],
    ["rirBandConfig", "jsonb", true, null],
    ["sessionsPerWeek", "integer", false, "3"],
    ["splitType", '"SplitType"', false, "'PPL'::\"SplitType\""],
    ["state", '"MesocycleState"', false, "'ACTIVE_ACCUMULATION'::\"MesocycleState\""],
    ["volumeRampConfig", "jsonb", true, null],
    ["closedAt", "timestamp(3) without time zone", true, null],
    ["handoffSummaryJson", "jsonb", true, null],
    ["nextSeedDraftJson", "jsonb", true, null],
    ["slotSequenceJson", "jsonb", true, null],
    ["slotPlanSeedJson", "jsonb", true, null],
  ].map(([name, type, nullable, defaultValue]) => column("Mesocycle", name as string, type as string, nullable as boolean, defaultValue as string | null)),
  ...[
    ["mesoSessionSnapshot", "integer"], ["mesocycleId", "text"],
    ["mesocyclePhaseSnapshot", '"MesocyclePhase"'], ["mesocycleWeekSnapshot", "integer"],
  ].map(([name, type]) => column("Workout", name, type, true)),
  column("SetLog", "setIntent", '"SetIntent"', false, "'WORK'::\"SetIntent\""),
  { kind: "table", name: "MesocycleExerciseRole" },
  ...[
    ["id", "text", false, null], ["mesocycleId", "text", false, null],
    ["exerciseId", "text", false, null], ["sessionIntent", '"WorkoutSessionIntent"', false, null],
    ["role", '"MesocycleExerciseRoleType"', false, null], ["addedInWeek", "integer", false, null],
    ["createdAt", "timestamp(3) without time zone", false, "CURRENT_TIMESTAMP"],
    ["updatedAt", "timestamp(3) without time zone", false, null],
  ].map(([name, type, nullable, defaultValue]) => column("MesocycleExerciseRole", name as string, type as string, nullable as boolean, defaultValue as string | null)),
  { kind: "table", name: "MesocycleWeekClose" },
  ...[
    ["id", "text", false, null], ["mesocycleId", "text", false, null],
    ["targetWeek", "integer", false, null], ["targetPhase", '"MesocyclePhase"', false, null],
    ["status", '"MesocycleWeekCloseStatus"', false, null], ["resolution", '"MesocycleWeekCloseResolution"', true, null],
    ["optionalWorkoutId", "text", true, null], ["deficitSnapshotJson", "jsonb", true, null],
    ["triggeredAt", "timestamp(3) without time zone", false, "CURRENT_TIMESTAMP"],
    ["resolvedAt", "timestamp(3) without time zone", true, null],
    ["createdAt", "timestamp(3) without time zone", false, "CURRENT_TIMESTAMP"],
    ["updatedAt", "timestamp(3) without time zone", false, null],
  ].map(([name, type, nullable, defaultValue]) => column("MesocycleWeekClose", name as string, type as string, nullable as boolean, defaultValue as string | null)),
  { kind: "table", name: "PreSessionReadinessSnapshot" },
  ...[
    ["id", "text", false, null], ["userId", "text", false, null],
    ["activeMesocycleId", "text", false, null], ["mesocycleState", '"MesocycleState"', false, null],
    ["weekInMeso", "integer", false, null], ["sessionInWeek", "integer", false, null],
    ["slotId", "text", false, null], ["slotIntent", "text", false, null],
    ["plannedWorkoutId", "text", true, null], ["plannedWorkoutRevision", "integer", true, null],
    ["contractVersion", "integer", false, null], ["contractJson", "jsonb", false, null],
    ["sourceStateHash", "text", true, null], ["slotPlanSeedHash", "text", true, null],
    ["slotSequenceHash", "text", true, null], ["createdAt", "timestamp(3) without time zone", false, "CURRENT_TIMESTAMP"],
    ["expiresAt", "timestamp(3) without time zone", true, null], ["invalidatedAt", "timestamp(3) without time zone", true, null],
    ["invalidatedReason", "text", true, null],
  ].map(([name, type, nullable, defaultValue]) => column("PreSessionReadinessSnapshot", name as string, type as string, nullable as boolean, defaultValue as string | null)),
  { kind: "constraint", table: "MesocycleExerciseRole", name: "MesocycleExerciseRole_pkey", type: "p", definition: "PRIMARY KEY (id)" },
  { kind: "index", table: "MesocycleExerciseRole", name: "MesocycleExerciseRole_mesocycleId_sessionIntent_idx", unique: false, columns: ["mesocycleId", "sessionIntent"], predicate: null },
  { kind: "index", table: "MesocycleExerciseRole", name: "MesocycleExerciseRole_exerciseId_idx", unique: false, columns: ["exerciseId"], predicate: null },
  { kind: "index", table: "MesocycleExerciseRole", name: "MesocycleExerciseRole_mesocycleId_exerciseId_sessionIntent_key", unique: true, columns: ["mesocycleId", "exerciseId", "sessionIntent"], predicate: null },
  { kind: "constraint", table: "MesocycleExerciseRole", name: "MesocycleExerciseRole_mesocycleId_fkey", type: "f", definition: "FOREIGN KEY (\"mesocycleId\") REFERENCES \"Mesocycle\"(id) ON UPDATE CASCADE ON DELETE CASCADE" },
  { kind: "constraint", table: "MesocycleExerciseRole", name: "MesocycleExerciseRole_exerciseId_fkey", type: "f", definition: "FOREIGN KEY (\"exerciseId\") REFERENCES \"Exercise\"(id) ON UPDATE CASCADE ON DELETE RESTRICT" },
  { kind: "constraint", table: "MesocycleWeekClose", name: "MesocycleWeekClose_pkey", type: "p", definition: "PRIMARY KEY (id)" },
  { kind: "index", table: "MesocycleWeekClose", name: "MesocycleWeekClose_optionalWorkoutId_key", unique: true, columns: ["optionalWorkoutId"], predicate: null },
  { kind: "index", table: "MesocycleWeekClose", name: "MesocycleWeekClose_mesocycleId_status_idx", unique: false, columns: ["mesocycleId", "status"], predicate: null },
  { kind: "index", table: "MesocycleWeekClose", name: "MesocycleWeekClose_mesocycleId_targetWeek_key", unique: true, columns: ["mesocycleId", "targetWeek"], predicate: null },
  { kind: "constraint", table: "MesocycleWeekClose", name: "MesocycleWeekClose_mesocycleId_fkey", type: "f", definition: "FOREIGN KEY (\"mesocycleId\") REFERENCES \"Mesocycle\"(id) ON UPDATE CASCADE ON DELETE CASCADE" },
  { kind: "constraint", table: "MesocycleWeekClose", name: "MesocycleWeekClose_optionalWorkoutId_fkey", type: "f", definition: "FOREIGN KEY (\"optionalWorkoutId\") REFERENCES \"Workout\"(id) ON UPDATE CASCADE ON DELETE SET NULL" },
  { kind: "constraint", table: "PreSessionReadinessSnapshot", name: "PreSessionReadinessSnapshot_pkey", type: "p", definition: "PRIMARY KEY (id)" },
  { kind: "constraint", table: "PreSessionReadinessSnapshot", name: "PreSessionReadinessSnapshot_userId_fkey", type: "f", definition: "FOREIGN KEY (\"userId\") REFERENCES \"User\"(id) ON UPDATE CASCADE ON DELETE CASCADE" },
  { kind: "constraint", table: "PreSessionReadinessSnapshot", name: "PreSessionReadinessSnapshot_activeMesocycleId_fkey", type: "f", definition: "FOREIGN KEY (\"activeMesocycleId\") REFERENCES \"Mesocycle\"(id) ON UPDATE CASCADE ON DELETE CASCADE" },
  { kind: "constraint", table: "PreSessionReadinessSnapshot", name: "PreSessionReadinessSnapshot_plannedWorkoutId_fkey", type: "f", definition: "FOREIGN KEY (\"plannedWorkoutId\") REFERENCES \"Workout\"(id) ON UPDATE CASCADE ON DELETE SET NULL" },
  { kind: "index", table: "Mesocycle", name: "Mesocycle_macroCycleId_isActive_state_idx", unique: false, columns: ["macroCycleId", "isActive", "state"], predicate: null },
  { kind: "index", table: "Mesocycle", name: "Mesocycle_macroCycleId_state_idx", unique: false, columns: ["macroCycleId", "state"], predicate: null },
  { kind: "index", table: "Workout", name: "Workout_mesocycleId_idx", unique: false, columns: ["mesocycleId"], predicate: null },
  { kind: "constraint", table: "Workout", name: "Workout_mesocycleId_fkey", type: "f", definition: "FOREIGN KEY (\"mesocycleId\") REFERENCES \"Mesocycle\"(id) ON UPDATE CASCADE ON DELETE SET NULL" },
  ...[
    ["psrs_user_created_idx", ["userId", "createdAt DESC"]],
    ["psrs_identity_lookup_idx", ["userId", "activeMesocycleId", "weekInMeso", "sessionInWeek", "slotId", "contractVersion"]],
    ["psrs_planned_workout_idx", ["plannedWorkoutId"]],
    ["psrs_freshness_idx", ["userId", "invalidatedAt", "expiresAt", "createdAt DESC"]],
  ].map(([name, columns]) => ({ kind: "index" as const, table: "PreSessionReadinessSnapshot", name: name as string, unique: false, columns: columns as string[], predicate: null })),
];

export function checksumMigrationSql(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export function prismaCompatibleMigrationSqlChecksums(
  bytes: Uint8Array,
): string[] {
  const script = Buffer.from(bytes).toString("utf8");
  return Array.from(
    new Set(
      [
        script,
        script.replaceAll("\r\n", "\n"),
        script.replaceAll("\n", "\r\n"),
      ].map((candidate) =>
        checksumMigrationSql(Buffer.from(candidate, "utf8")),
      ),
    ),
  );
}

export function migrationChecksumMatches(
  migration: CheckedInMigration,
  ledgerChecksum: string | null,
): boolean {
  return (
    ledgerChecksum != null &&
    (migration.compatibleChecksums ?? [migration.checksum]).includes(
      ledgerChecksum,
    )
  );
}

export function loadCheckedInMigrations(root = join(process.cwd(), "prisma", "migrations")): CheckedInMigration[] {
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => {
      const sqlPath = join(root, entry.name, "migration.sql");
      const bytes = readFileSync(sqlPath);
      const compatibleChecksums = prismaCompatibleMigrationSqlChecksums(bytes);
      // Retained release bytes and ledger corroborate this one mixed LF/CRLF
      // variant. Never accept it for another name or changed canonical SQL.
      // Evidence: docs/operations/TRAINER2_SWAP_CHECKSUM_PROVENANCE.md.
      if (
        entry.name === "20260930010000_trainer2_exercise_swap" &&
        checksumMigrationSql(
          Buffer.from(bytes.toString("utf8").replaceAll("\r\n", "\n")),
        ) === "07dd467143b8b2b09aba088f11a6e9505c7b55dcb4824b9b1634c247b2329af9"
      ) {
        compatibleChecksums.push(
          "7eb597895c8c9655a353fbac25ac252288589b4c3a6da4fb79fcaec1f72219b9",
        );
      }
      return {
        name: entry.name,
        checksum: compatibleChecksums[0],
        compatibleChecksums,
        sqlPath,
      };
    })
    .sort((left, right) => left.name.localeCompare(right.name));
}

function normalize(value: string | null): string | null {
  return value?.replace(/\s+/g, " ").trim() ?? null;
}

function stripRedundantOuterParentheses(value: string): string {
  let result = value;
  while (result.startsWith("(") && result.endsWith(")")) {
    let depth = 0;
    let enclosesWholeExpression = true;
    for (let index = 0; index < result.length; index += 1) {
      if (result[index] === "(") depth += 1;
      if (result[index] === ")") depth -= 1;
      if (depth === 0 && index < result.length - 1) {
        enclosesWholeExpression = false;
        break;
      }
    }
    if (!enclosesWholeExpression || depth !== 0) break;
    result = result.slice(1, -1).trim();
  }
  return result;
}

function normalizeIndexPart(value: string | null): string | null {
  const normalized = normalize(value)
    ?.replace(/"([^"]+)"/g, "$1")
    .replace(/ DESC NULLS FIRST$/i, " DESC")
    .replace(/ ASC NULLS LAST$/i, " ASC") ?? null;
  return normalized ? stripRedundantOuterParentheses(normalized) : null;
}

function objectKey(object: ObjectExpectation): string {
  if (object.kind === "enum_value") {
    return `${object.kind}:${object.enumName}.${object.name}`;
  }
  return `${object.kind}:${object.table ? `${object.table}.` : ""}${object.name}`;
}

function objectExists(snapshot: CatalogSnapshot, object: ObjectExpectation): boolean {
  if (object.kind === "table") return snapshot.tables.includes(object.name);
  if (object.kind === "column") return snapshot.columns.some((item) => item.table === object.table && item.name === object.name);
  if (object.kind === "enum_value") {
    return snapshot.enums.some(
      (item) => item.name === object.enumName && item.values.includes(object.name),
    );
  }
  if (object.kind === "index") return snapshot.indexes.some((item) => item.table === object.table && item.name === object.name);
  if (object.kind === "constraint") return snapshot.constraints.some((item) => item.table === object.table && item.name === object.name);
  if (object.kind === "trigger") return snapshot.triggers.some((item) => item.table === object.table && item.name === object.name);
  return snapshot.functions.some((item) => item.name === object.name);
}

function pendingObjectCompatible(snapshot: CatalogSnapshot, object: ObjectExpectation): boolean {
  if (object.kind === "table") return true;
  if (object.kind === "enum_value") return true;
  if (object.kind === "column") {
    const actual = snapshot.columns.find((item) => item.table === object.table && item.name === object.name);
    return Boolean(actual && object.column && actual.type === object.column.type && actual.nullable === object.column.nullable && normalize(actual.default) === normalize(object.column.default));
  }
  if (object.kind === "index") {
    const actual = snapshot.indexes.find((item) => item.table === object.table && item.name === object.name);
    return Boolean(
      actual && object.index && actual.unique === object.index.unique &&
      JSON.stringify(actual.columns.map((part) => normalizeIndexPart(part))) === JSON.stringify(object.index.columns.map((part) => normalizeIndexPart(part))) &&
      normalizeIndexPart(actual.predicate) === normalizeIndexPart(object.index.predicate),
    );
  }
  if (object.kind === "constraint") {
    const actual = snapshot.constraints.find((item) => item.table === object.table && item.name === object.name);
    if (!actual) return false;
    if (object.constraint) return actual.type === object.constraint.type && normalize(actual.definition) === normalize(object.constraint.definition);
    return (object.definitionIncludes ?? []).every((token) => actual.definition.includes(token));
  }
  const definition = object.kind === "trigger"
    ? snapshot.triggers.find((item) => item.table === object.table && item.name === object.name)?.definition
    : snapshot.functions.find((item) => item.name === object.name)?.definition;
  return Boolean(definition && (object.definitionIncludes ?? []).every((token) => definition.includes(token)));
}

function definitionIssue(snapshot: CatalogSnapshot, expected: DefinitionExpectation): string | null {
  if (expected.kind === "table") return snapshot.tables.includes(expected.name) ? null : `table:${expected.name}:missing`;
  if (expected.kind === "column") {
    const actual = snapshot.columns.find((item) => item.table === expected.table && item.name === expected.name);
    if (!actual) return `column:${expected.table}.${expected.name}:missing`;
    const compatible = actual.type === expected.type && actual.nullable === expected.nullable && normalize(actual.default) === normalize(expected.default);
    return compatible ? null : `column:${expected.table}.${expected.name}:incompatible`;
  }
  if (expected.kind === "enum") {
    const actual = snapshot.enums.find((item) => item.name === expected.name);
    if (!actual) return `enum:${expected.name}:missing`;
    return JSON.stringify(actual.values) === JSON.stringify(expected.values) ? null : `enum:${expected.name}:incompatible`;
  }
  if (expected.kind === "index") {
    const actual = snapshot.indexes.find((item) => item.table === expected.table && item.name === expected.name);
    if (!actual) return `index:${expected.table}.${expected.name}:missing`;
    const compatible =
      actual.unique === expected.unique &&
      JSON.stringify(actual.columns.map((column) => normalizeIndexPart(column))) ===
        JSON.stringify(expected.columns.map((column) => normalizeIndexPart(column))) &&
      normalizeIndexPart(actual.predicate) === normalizeIndexPart(expected.predicate);
    return compatible
      ? null
      : `index:${expected.table}.${expected.name}:incompatible:expected=${JSON.stringify(expected.columns)}:actual=${JSON.stringify(actual.columns)}`;
  }
  const actual = snapshot.constraints.find((item) => item.table === expected.table && item.name === expected.name);
  if (!actual) return `constraint:${expected.table}.${expected.name}:missing`;
  return actual.type === expected.type && normalize(actual.definition) === normalize(expected.definition)
    ? null
    : `constraint:${expected.table}.${expected.name}:incompatible`;
}

type LedgerRowState = "successful" | "failed" | "rolled_back" | "incomplete";

function classifyLedgerRow(row: LedgerRow): LedgerRowState {
  const requiredFieldsPresent = Boolean(row.id.trim() && row.migrationName.trim() && row.checksum?.trim());
  const stepCountValid = Number.isInteger(row.appliedStepsCount) && row.appliedStepsCount >= 0;
  if (!requiredFieldsPresent || !stepCountValid) return "incomplete";
  if (row.finishedAt && row.rolledBackAt) return "incomplete";
  if (row.rolledBackAt) return row.finishedAt ? "incomplete" : "rolled_back";
  if (row.logs?.trim()) return "failed";
  if (row.finishedAt) return "successful";
  return "incomplete";
}

function uniquenessRepresentation(index: IndexFact | undefined): UniquenessRepresentation {
  if (!index) return "missing";
  if (!index.unique && !index.constraintName) return "standalone_non_unique_index";
  if (!index.constraintName) return "standalone_unique_index";
  return index.constraintType === "u"
    ? "unique_constraint_backed_index"
    : "incompatible_constraint_backed_index";
}

function assessBaselineUniqueness(snapshot: CatalogSnapshot, expected: BaselineUniquenessExpectation) {
  const actual = snapshot.indexes.find((index) => index.table === expected.table && index.name === expected.name);
  const sameNamedConstraint = snapshot.constraints.find((constraint) => constraint.table === expected.table && constraint.name === expected.name);
  const actualRepresentation = uniquenessRepresentation(actual);
  const semanticDifferences: string[] = [];
  if (!actual) {
    semanticDifferences.push("missing uniqueness object");
  } else {
    if (!actual.unique) semanticDifferences.push("object is not unique");
    if (actual.valid === false || actual.ready === false || actual.live === false) {
      semanticDifferences.push("unique enforcement is not valid, ready, and live");
    }
    if (
      JSON.stringify(actual.columns.map((part) => normalizeIndexPart(part))) !==
      JSON.stringify(expected.columns.map((part) => normalizeIndexPart(part)))
    ) {
      semanticDifferences.push("ordered columns differ");
    }
    if (normalizeIndexPart(actual.predicate) !== normalizeIndexPart(expected.predicate)) {
      semanticDifferences.push("predicate differs");
    }
    if ((actual.nullsNotDistinct ?? false) !== expected.nullsNotDistinct) {
      semanticDifferences.push("null semantics differ");
    }
    if (actualRepresentation === "incompatible_constraint_backed_index") {
      semanticDifferences.push("same-name object has an incompatible constraint linkage");
    }
    if (actualRepresentation === "standalone_unique_index" && sameNamedConstraint) {
      semanticDifferences.push("same-name constraint conflicts with the standalone index representation");
    }
  }

  const semanticEquivalent = semanticDifferences.length === 0;
  const catalogRepresentationEquivalent = semanticEquivalent && actualRepresentation === expected.expectedRepresentation;
  const nonBlockingRepresentationDifference =
    semanticEquivalent &&
    actualRepresentation === "unique_constraint_backed_index" &&
    !expected.pendingMigrationDependsOnRepresentation;
  const migrationBlocking = !semanticEquivalent || (!catalogRepresentationEquivalent && !nonBlockingRepresentationDifference);
  const diagnosticWarning = semanticEquivalent && !catalogRepresentationEquivalent && !migrationBlocking;
  const whyItDoesNotBlock = diagnosticWarning
    ? "The named unique constraint is backed by the same valid unique index, with identical ordered columns, predicate, null semantics, and enforcement; no pending migration depends on the object kind."
    : null;

  return {
    objectName: expected.name,
    table: expected.table,
    expectedRepresentation: expected.expectedRepresentation,
    actualRepresentation,
    semanticEquivalent,
    catalogRepresentationEquivalent,
    migrationBlocking,
    diagnosticWarning,
    semanticDifferences,
    whyItDoesNotBlock,
    pendingMigrationDependsOnDistinction: expected.pendingMigrationDependsOnRepresentation,
  };
}

function migrationSchemaEffectsVerified(input: {
  migrationName: string;
  catalog: CatalogSnapshot;
  definitionIssues: string[];
  uniquenessAssessments: ReturnType<typeof assessBaselineUniqueness>[];
  allAppliedSchemaVerified: boolean;
}): boolean {
  if (input.migrationName === EXPECTED_MIGRATION_CHAIN[0]) {
    return (
      input.catalog.tables.includes("ExerciseAlias") &&
      input.catalog.tables.includes("WorkoutTemplateExercise") &&
      input.uniquenessAssessments.every((assessment) => assessment.semanticEquivalent)
    );
  }
  if (input.migrationName === EXPECTED_MIGRATION_CHAIN[9]) {
    return !input.definitionIssues.some((issue) => issue.startsWith("enum:SetIntent:") || issue.startsWith("column:SetLog.setIntent:"));
  }
  return input.allAppliedSchemaVerified;
}

export function buildMigrationIntegrityReport(input: {
  target: { classification: "local" | "disposable" | "remote"; fingerprint: string };
  checkedIn: CheckedInMigration[];
  ledgerRows: LedgerRow[];
  catalog: CatalogSnapshot;
  writes?: number;
}) {
  const checkedInNames = input.checkedIn.map((migration) => migration.name);
  const checkedInByName = new Map(input.checkedIn.map((migration) => [migration.name, migration]));
  const rowsByName = new Map<string, LedgerRow[]>();
  for (const row of input.ledgerRows) rowsByName.set(row.migrationName, [...(rowsByName.get(row.migrationName) ?? []), row]);

  const successfulRows: LedgerRow[] = [];
  const failed: string[] = [];
  const rolledBack: string[] = [];
  const rolledBackHistory: string[] = [];
  const incomplete: string[] = [];
  const duplicates: string[] = [];
  for (const [migrationName, rows] of rowsByName) {
    const rowsByState = new Map<LedgerRowState, LedgerRow[]>([
      ["successful", []],
      ["failed", []],
      ["rolled_back", []],
      ["incomplete", []],
    ]);
    for (const row of rows) rowsByState.get(classifyLedgerRow(row))!.push(row);
    const cleanSuccessful = rowsByState.get("successful")!;
    const failedRows = rowsByState.get("failed")!;
    const rolledBackRows = rowsByState.get("rolled_back")!;
    const incompleteRows = rowsByState.get("incomplete")!;
    const cleanReplacement = cleanSuccessful.length === 1 && failedRows.length === 0 && incompleteRows.length === 0;

    if (cleanReplacement) {
      successfulRows.push(cleanSuccessful[0]);
      if (rolledBackRows.length > 0) rolledBackHistory.push(migrationName);
      continue;
    }
    if (rows.length > 1) duplicates.push(migrationName);
    if (failedRows.length > 0) failed.push(migrationName);
    if (incompleteRows.length > 0 || cleanSuccessful.length > 0) incomplete.push(migrationName);
    if (cleanSuccessful.length === 0 && failedRows.length === 0 && incompleteRows.length === 0 && rolledBackRows.length > 0) {
      rolledBack.push(migrationName);
    }
  }

  failed.sort();
  rolledBack.sort();
  rolledBackHistory.sort();
  incomplete.sort();
  duplicates.sort();
  const unknown = [...rowsByName.keys()].filter((name) => !checkedInByName.has(name)).sort();
  const appliedNames = new Set(successfulRows.map((row) => row.migrationName));
  const pendingNames = checkedInNames.filter((name) => !appliedNames.has(name));
  const orderViolations = checkedInNames.filter((name, index) => appliedNames.has(name) && checkedInNames.slice(0, index).some((predecessor) => !appliedNames.has(predecessor)));

  const mismatched: string[] = [];
  const mismatchContext: Array<{
    migrationName: string;
    ledgerChecksum: string | null;
    repositoryChecksum: string;
    compatibleRepositoryChecksums: string[];
  }> = [];
  const missingCheckedIn: string[] = [];
  const missingLedgerChecksum = input.ledgerRows
    .filter((row) => row.finishedAt && !row.rolledBackAt && !row.logs?.trim() && !row.checksum?.trim())
    .map((row) => row.migrationName);
  let matched = 0;
  for (const row of successfulRows) {
    const migration = checkedInByName.get(row.migrationName);
    if (!migration) {
      missingCheckedIn.push(row.migrationName);
    } else if (!migrationChecksumMatches(migration, row.checksum)) {
      mismatched.push(row.migrationName);
      mismatchContext.push({
        migrationName: row.migrationName,
        ledgerChecksum: row.checksum,
        repositoryChecksum: migration.checksum,
        compatibleRepositoryChecksums:
          migration.compatibleChecksums ?? [migration.checksum],
      });
    } else {
      matched += 1;
    }
  }

  const unexpectedPresent: string[] = [];
  const partiallyPresent: string[] = [];
  const incompatible: string[] = [];
  const appliedManifestMissing: string[] = [];
  const appliedManifestIncompatible: string[] = [];
  const commentsOnly: string[] = [];
  for (const migration of PENDING_ARCHITECTURE_MANIFEST) {
    if (appliedNames.has(migration.migration)) {
      if (migration.effect === "comments_only") continue;
      for (const object of migration.objects) {
        if (!objectExists(input.catalog, object)) {
          appliedManifestMissing.push(
            `${migration.migration}:${objectKey(object)}:missing`,
          );
        } else if (!pendingObjectCompatible(input.catalog, object)) {
          appliedManifestIncompatible.push(
            `${migration.migration}:${objectKey(object)}:incompatible`,
          );
        }
      }
      continue;
    }
    if (migration.effect === "comments_only") {
      commentsOnly.push(`${migration.migration}:retains:${migration.retainedObjects?.join(",") ?? "none"}`);
      continue;
    }
    // Replacement helpers already exist before this migration; only new objects
    // establish an unledgered partial application. Applied definitions remain checked.
    const newObjects = migration.objects.filter((object) => !object.replacesExisting);
    const present = newObjects.filter((object) => objectExists(input.catalog, object));
    const incompatiblePresent = present.filter((object) => !pendingObjectCompatible(input.catalog, object));
    if (incompatiblePresent.length > 0) {
      incompatible.push(...incompatiblePresent.map((object) => `${migration.migration}:${objectKey(object)}:incompatible`));
    } else if (present.length === newObjects.length && present.length > 0) {
      unexpectedPresent.push(`${migration.migration}:fully_present_without_ledger`);
    } else if (present.length > 0) {
      partiallyPresent.push(...present.map((object) => `${migration.migration}:${objectKey(object)}`));
    }
  }

  const definitionIssues = APPLIED_SCHEMA_EXPECTATIONS.map((expected) => definitionIssue(input.catalog, expected)).filter((issue): issue is string => Boolean(issue));
  incompatible.push(...definitionIssues.filter((issue) => issue.includes(":incompatible")));
  const missingDefinitions = definitionIssues.filter((issue) => issue.endsWith(":missing"));
  const uniquenessAssessments = BASELINE_UNIQUENESS_EXPECTATIONS.map((expected) => assessBaselineUniqueness(input.catalog, expected));
  const uniquenessBlockingDifferences = uniquenessAssessments
    .filter((assessment) => assessment.migrationBlocking)
    .map((assessment) => ({
      objectName: assessment.objectName,
      table: assessment.table,
      semanticEquivalent: assessment.semanticEquivalent,
      catalogRepresentationEquivalent: assessment.catalogRepresentationEquivalent,
      expectedRepresentation: assessment.expectedRepresentation,
      actualRepresentation: assessment.actualRepresentation,
      reasons: assessment.semanticDifferences,
      pendingMigrationDependsOnDistinction: assessment.pendingMigrationDependsOnDistinction,
    }));
  const representationWarnings = uniquenessAssessments
    .filter((assessment) => assessment.diagnosticWarning)
    .map((assessment) => ({
      objectName: assessment.objectName,
      table: assessment.table,
      expectedRepresentation: assessment.expectedRepresentation,
      actualRepresentation: assessment.actualRepresentation,
      semanticEquivalent: assessment.semanticEquivalent,
      whyItDoesNotBlock: assessment.whyItDoesNotBlock,
      pendingMigrationDependsOnDistinction: assessment.pendingMigrationDependsOnDistinction,
    }));
  const semanticBlockingDifferences = [
    ...incompatible.map((difference) => ({ category: "incompatible_definition" as const, difference })),
    ...missingDefinitions.map((difference) => ({ category: "missing_definition" as const, difference })),
    ...appliedManifestMissing.map((difference) => ({
      category: "applied_migration_object_missing" as const,
      difference,
    })),
    ...appliedManifestIncompatible.map((difference) => ({
      category: "applied_migration_object_incompatible" as const,
      difference,
    })),
    ...uniquenessBlockingDifferences.map((difference) => ({ category: "baseline_uniqueness" as const, ...difference })),
  ];

  const appliedSchemaVerified =
    definitionIssues.length === 0 &&
    uniquenessBlockingDifferences.length === 0 &&
    appliedManifestMissing.length === 0 &&
    appliedManifestIncompatible.length === 0;
  const executed: string[] = [];
  const resolvedApplied: string[] = [];
  const unknownSuccessful: string[] = [];
  for (const row of successfulRows) {
    if (row.appliedStepsCount > 0) {
      executed.push(row.migrationName);
      continue;
    }
    const checkedInMigration = checkedInByName.get(row.migrationName);
    if (
      row.appliedStepsCount === 0 &&
      checkedInMigration != null &&
      migrationChecksumMatches(checkedInMigration, row.checksum) &&
      migrationSchemaEffectsVerified({
        migrationName: row.migrationName,
        catalog: input.catalog,
        definitionIssues,
        uniquenessAssessments,
        allAppliedSchemaVerified: appliedSchemaVerified,
      })
    ) {
      resolvedApplied.push(row.migrationName);
    } else {
      unknownSuccessful.push(row.migrationName);
    }
  }
  executed.sort();
  resolvedApplied.sort();
  unknownSuccessful.sort();
  const successfulDetails = successfulRows
    .map((row) => ({
      migrationName: row.migrationName,
      appliedMode: executed.includes(row.migrationName)
        ? "executed" as const
        : resolvedApplied.includes(row.migrationName)
          ? "resolved_applied" as const
          : "unknown_successful" as const,
      appliedStepsCount: row.appliedStepsCount,
    }))
    .sort((left, right) => left.migrationName.localeCompare(right.migrationName));

  const unableToVerify = [...(input.catalog.unableToVerify ?? [])].sort();
  const blockingDifferences = [
    ...semanticBlockingDifferences,
    ...unexpectedPresent.map((difference) => ({ category: "pending_object_fully_present" as const, difference })),
    ...partiallyPresent.map((difference) => ({ category: "pending_object_partially_present" as const, difference })),
    ...unableToVerify.map((difference) => ({ category: "unable_to_verify" as const, difference })),
  ];
  const writes = input.writes ?? 0;
  const exactChain =
    JSON.stringify(checkedInNames) === JSON.stringify(EXPECTED_MIGRATION_CHAIN);
  const ledgerClean =
    failed.length +
      rolledBack.length +
      incomplete.length +
      duplicates.length +
      unknown.length +
      orderViolations.length ===
    0;
  const checksumsClean =
    mismatched.length +
      missingCheckedIn.length +
      missingLedgerChecksum.length ===
      0 && matched === successfulRows.length;
  const schemaClean = blockingDifferences.length === 0;
  const migrationOrderValid = orderViolations.length === 0;
  const migrationChecksumsValid = checksumsClean;
  const schemaPreflightValid = schemaClean;
  const migrationIntegrityValid =
    exactChain &&
    ledgerClean &&
    migrationOrderValid &&
    migrationChecksumsValid &&
    schemaPreflightValid &&
    writes === 0;
  const unexpectedMigrations = [...unknown].sort();
  const blockingReasons: string[] = [];
  if (!exactChain) blockingReasons.push("repository_migration_chain_mismatch");
  if (!ledgerClean) blockingReasons.push("migration_ledger_not_clean");
  if (!migrationOrderValid) blockingReasons.push("migration_order_invalid");
  if (!migrationChecksumsValid) blockingReasons.push("migration_checksum_drift");
  if (!schemaPreflightValid) blockingReasons.push("schema_drift_detected");
  if (writes !== 0) blockingReasons.push("inspection_writes_detected");
  const lineEndingCompatibilityUsed = successfulRows
    .filter((row) => {
      const migration = checkedInByName.get(row.migrationName);
      return (
        migration != null &&
        row.checksum !== migration.checksum &&
        migrationChecksumMatches(migration, row.checksum)
      );
    })
    .map((row) => row.migrationName)
    .sort();
  const warnings = [
    ...representationWarnings.map(
      (warning) =>
        `catalog_representation_diff:${warning.table}.${warning.objectName}`,
    ),
    ...rolledBackHistory.map(
      (migration) => `rolled_back_history_replaced:${migration}`,
    ),
    ...lineEndingCompatibilityUsed.map(
      (migration) => `line_ending_compatible_checksum:${migration}`,
    ),
  ].sort();

  return {
    appliedMigrations: checkedInNames.filter((name) => appliedNames.has(name)),
    pendingMigrations: pendingNames,
    unexpectedMigrations,
    failedMigrations: failed,
    migrationOrderValid,
    migrationChecksumsValid,
    schemaPreflightValid,
    migrationIntegrityValid,
    blockingReasons,
    warnings,
    target: input.target,
    chain: {
      checkedIn: checkedInNames.length,
      applied: appliedNames.size,
      pending: pendingNames.length,
      pendingNames,
      exactExpectedChain: exactChain,
    },
    checksums: {
      matched,
      mismatched: mismatched.sort(),
      mismatchContext: mismatchContext.sort((left, right) =>
        left.migrationName.localeCompare(right.migrationName),
      ),
      missingCheckedIn: missingCheckedIn.sort(),
      missingLedgerChecksum: missingLedgerChecksum.sort(),
      lineEndingCompatibilityUsed,
    },
    ledger: {
      successful: [...appliedNames].sort(),
      successfulDetails,
      executed,
      resolvedApplied,
      unknownSuccessful,
      failed,
      rolledBack,
      rolledBackHistory,
      incomplete,
      duplicates,
      unknown,
      orderViolations,
    },
    partialObjects: { unexpectedPresent, partiallyPresent, incompatible, unableToVerify, commentsOnly },
    definitions: {
      checked: APPLIED_SCHEMA_EXPECTATIONS.length,
      missing: missingDefinitions,
      incompatible,
      appliedManifestMissing,
      appliedManifestIncompatible,
    },
    schemaIntegrity: {
      semanticDriftBlocking: semanticBlockingDifferences.length,
      representationWarningCount: representationWarnings.length,
      blockingDifferences,
      representationWarnings,
      uniquenessAssessments,
    },
    writes,
  };
}
