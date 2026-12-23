ALTER TABLE "Trainer2Plan" ADD COLUMN "conclusionActionId" uuid,
 ADD FOREIGN KEY ("accountId","conclusionActionId") REFERENCES "Trainer2DurableAction" ("accountId","actionId"),
 ADD CHECK (("lifecycle"='ConcludedEarly')=("conclusionActionId" IS NOT NULL)) NOT VALID;

CREATE OR REPLACE FUNCTION trainer2_activation_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM 1 FROM "Trainer2AccountTrainingState" WHERE "accountId"=NEW."accountId" FOR UPDATE;
 IF TG_OP='INSERT' THEN
   IF NEW."lifecycle"<>'Draft' OR NEW."currentWeekIndex"<>0 THEN RAISE EXCEPTION 'TRAINER2_CREATE_DRAFT_REQUIRED'; END IF;
 ELSE
   IF OLD."lifecycle"='Active' AND NEW."lifecycle"='ConcludedEarly'
     AND (to_jsonb(NEW)-'lifecycle'-'conclusionActionId')=(to_jsonb(OLD)-'lifecycle'-'conclusionActionId')
     AND NOT EXISTS (SELECT FROM "Trainer2Execution" WHERE "accountId"=OLD."accountId" AND "lifecycle"='Open')
     AND EXISTS (
       SELECT FROM "Trainer2DurableAction" a JOIN "Trainer2AccountTrainingState" s USING ("accountId")
       WHERE a."accountId"=OLD."accountId" AND a."actionId"=NEW."conclusionActionId"
       AND a."submittedEnvelope"::jsonb @> jsonb_build_object('commandType','ConcludePlan',
         'target',jsonb_build_object('planId',OLD."id"),
         'expected',jsonb_build_object('planRevisionId',OLD."currentRevisionId",'acceptedSequence',s."acceptedSequence"::text))
       AND NOT EXISTS (SELECT FROM "Trainer2ActionOutcome" o WHERE o."accountId"=a."accountId" AND o."actionId"=a."actionId")
     ) THEN RETURN NEW; END IF;
   IF OLD."lifecycle"='Active' AND (to_jsonb(NEW)-'lifecycle'-'currentWeekIndex')=(to_jsonb(OLD)-'lifecycle'-'currentWeekIndex') AND EXISTS (
     SELECT 1 FROM "Trainer2WeekAdvance" w WHERE w."accountId"=OLD."accountId" AND w."planId"=OLD."id" AND w."fromWeek"=OLD."currentWeekIndex"
     AND w."toWeek"=NEW."currentWeekIndex" AND w."createdTx"=txid_current()
     AND NEW."lifecycle"=CASE WHEN w."planCompleted" THEN 'Completed' ELSE 'Active' END
   ) THEN RETURN NEW; END IF;
   IF NEW."currentWeekIndex" IS DISTINCT FROM OLD."currentWeekIndex" THEN RAISE EXCEPTION 'TRAINER2_WEEK_CURSOR'; END IF;
   IF OLD."lifecycle"<>'Draft' AND NEW IS DISTINCT FROM OLD THEN RAISE EXCEPTION 'TRAINER2_ACTIVE_IMMUTABLE'; END IF;
   IF NEW."lifecycle"<>OLD."lifecycle" AND (OLD."lifecycle"<>'Draft' OR NEW."lifecycle"<>'Active' OR
     NEW."currentRevisionId"<>OLD."currentRevisionId" OR NEW."initialApprovedRevisionId" IS DISTINCT FROM OLD."currentRevisionId" OR NEW."tombstonedAt" IS NOT NULL)
   THEN RAISE EXCEPTION 'TRAINER2_INVALID_ACTIVATION'; END IF;
 END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION trainer2_conclusion_seal() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS (SELECT FROM "Trainer2ActionOutcome" WHERE "accountId"=NEW."accountId"
   AND "actionId"=NEW."conclusionActionId" AND "status"='Accepted' AND "outcome"->>'commandType'='ConcludePlan')
 THEN RAISE EXCEPTION 'TRAINER2_CONCLUSION_OUTCOME'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER trainer2_conclusion_seal AFTER UPDATE ON "Trainer2Plan"
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW."lifecycle"='ConcludedEarly')
 EXECUTE FUNCTION trainer2_conclusion_seal();

CREATE OR REPLACE FUNCTION trainer2_check_acceptance(account_id text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS (
   SELECT 1 FROM "Trainer2ActionOutcome" o
   LEFT JOIN "Trainer2DurableAction" a ON a."accountId"=o."accountId" AND a."actionId"=o."actionId"
   LEFT JOIN "Trainer2PlanRevision" r ON r."accountId"=o."accountId" AND r."actionId"=o."actionId"
   LEFT JOIN "Trainer2Plan" p ON p."accountId"=r."accountId" AND p."id"=r."planId"
   WHERE o."accountId"=account_id AND o."status"='Accepted' AND a."submittedEnvelope"::jsonb->>'commandType' IN ('CreateDraft','EditDraft') AND (
     p."id" IS NULL OR
     (a."submittedEnvelope"::jsonb->>'commandType' IN ('CreateDraft','EditDraft')) IS NOT TRUE OR
     o."outcome"->>'commandType' IS DISTINCT FROM a."submittedEnvelope"::jsonb->>'commandType' OR
     a."submittedEnvelope"::jsonb->'target'->>'planId' IS DISTINCT FROM r."planId"::text OR
     o."outcome"->'result' IS DISTINCT FROM jsonb_build_object(
       'planId',r."planId"::text,'revisionId',r."id"::text,
       'revisionNumber',r."revisionNumber",'contentHash',r."contentHash") OR
     CASE a."submittedEnvelope"::jsonb->>'commandType'
       WHEN 'CreateDraft' THEN r."parentRevisionId" IS NOT NULL OR r."revisionNumber"<>1
       WHEN 'EditDraft' THEN r."parentRevisionId" IS NULL OR
         a."submittedEnvelope"::jsonb->'expected'->>'planRevisionId' IS DISTINCT FROM r."parentRevisionId"::text
       ELSE true END
   )
 ) THEN
   RAISE EXCEPTION 'TRAINER2_ACCEPTANCE_REVISION' USING ERRCODE='23514', CONSTRAINT='trainer2_acceptance_revision';
 END IF;
 IF EXISTS (
   SELECT 1 FROM "Trainer2ActionOutcome" o JOIN "Trainer2DurableAction" a USING ("accountId","actionId")
   LEFT JOIN "Trainer2PlanDecision" d USING ("accountId","actionId")
   LEFT JOIN "Trainer2InstructionRevision" i ON i."accountId"=o."accountId" AND i."actionId"=o."actionId"
   WHERE o."accountId"=account_id AND o."status"='Accepted' AND (
     o."outcome"->>'commandType' IS DISTINCT FROM a."submittedEnvelope"::jsonb->>'commandType' OR
     CASE a."submittedEnvelope"::jsonb->>'commandType'
       WHEN 'CreateDraft' THEN false
       WHEN 'EditDraft' THEN false
       WHEN 'ActivatePlan' THEN d."id" IS NULL OR o."outcome"->'result' IS DISTINCT FROM jsonb_build_object(
         'planId',d."planId"::text,'revisionId',d."revisionId"::text,'decisionId',d."id"::text,'lifecycle','Active')
       WHEN 'ChangeInstructions' THEN i."id" IS NULL OR o."outcome"->'result' IS DISTINCT FROM jsonb_build_object(
         'instructionRevisionId',i."id"::text,'instructionEpoch',i."epoch")
       WHEN 'RecordSetResult' THEN NOT EXISTS (SELECT 1 FROM "Trainer2SetResultRevision" r WHERE r."accountId"=o."accountId" AND r."actionId"=o."actionId"
         AND r."version"=1 AND o."outcome"->'result'=jsonb_build_object('executionId',r."executionId"::text,'targetId',r."targetId"::text,'performedSetId',r."performedSetId"::text,'version',r."version"))
       WHEN 'CorrectSetResult' THEN NOT EXISTS (SELECT 1 FROM "Trainer2SetResultRevision" r WHERE r."accountId"=o."accountId" AND r."actionId"=o."actionId"
         AND r."version">1 AND o."outcome"->'result'=jsonb_build_object('executionId',r."executionId"::text,'targetId',r."targetId"::text,'performedSetId',r."performedSetId"::text,'version',r."version"))
       WHEN 'CorrectHistoricalSetResult' THEN NOT EXISTS (SELECT 1 FROM "Trainer2SetResultRevision" r WHERE r."accountId"=o."accountId" AND r."actionId"=o."actionId"
         AND r."version">1 AND o."outcome"->'result'=jsonb_build_object('executionId',r."executionId"::text,'targetId',r."targetId"::text,'performedSetId',r."performedSetId"::text,'version',r."version"))
       WHEN 'DiscardEmptyExecution' THEN NOT EXISTS (SELECT 1 FROM "Trainer2ExecutionDiscard" d JOIN "Trainer2Execution" x ON x."id"=d."executionId"
         WHERE d."accountId"=o."accountId" AND d."actionId"=o."actionId" AND o."outcome"->'result'=jsonb_build_object('executionId',x."id"::text,'planId',x."planId"::text,'occurrenceId',x."occurrenceId"::text))
       WHEN 'FinishExecution'  THEN NOT EXISTS (SELECT 1 FROM "Trainer2ExecutionFinish" f WHERE f."accountId"=o."accountId" AND f."actionId"=o."actionId"
         AND o."outcome"->'result'=jsonb_build_object('executionId',f."executionId"::text,'planId',f."planId"::text,'occurrenceId',f."occurrenceId"::text,'planCompleted',f."planCompleted"))
       WHEN 'ConcludePlan' THEN NOT EXISTS (SELECT FROM "Trainer2Plan" p WHERE p."accountId"=o."accountId"
         AND p."conclusionActionId"=o."actionId" AND p."lifecycle"='ConcludedEarly'
         AND o."outcome"->'result'=jsonb_build_object('planId',p."id",'revisionId',p."currentRevisionId",'lifecycle','ConcludedEarly'))
       WHEN 'AdvanceWeek' THEN NOT EXISTS (SELECT 1 FROM "Trainer2WeekAdvance" w WHERE w."accountId"=o."accountId" AND w."actionId"=o."actionId"
         AND o."outcome"->'result'=jsonb_build_object('planId',w."planId"::text,'revisionId',w."revisionId"::text,'fromWeek',w."fromWeek",'toWeek',w."toWeek",'planCompleted',w."planCompleted"))
       WHEN 'AddExercise'  THEN NOT EXISTS (SELECT 1 FROM "Trainer2ExerciseAddition" a WHERE a."accountId"=o."accountId" AND a."actionId"=o."actionId"
 AND o."outcome"->'result'=jsonb_build_object('executionId',a."executionId"::text,'positionId',a."positionId"::text,'ordinal',a."ordinal",'contentHash',a."contentHash"))
       WHEN 'AddSet' THEN NOT EXISTS (SELECT 1 FROM "Trainer2SetAddition" a WHERE a."accountId"=o."accountId" AND a."actionId"=o."actionId"
 AND o."outcome"->'result'=jsonb_build_object('executionId',a."executionId"::text,'positionId',a."positionId"::text,'targetId',a."targetId"::text,'ordinal',a."ordinal",'contentHash',a."contentHash"))
       WHEN 'AmendPendingExercise' THEN NOT EXISTS (SELECT 1 FROM "Trainer2PlanExerciseAmendment" m WHERE m."accountId"=o."accountId" AND m."actionId"=o."actionId"
 AND o."outcome"->'result'=jsonb_build_object('planId',m."planId"::text,'version',m."version",'contentHash',m."contentHash"))
       WHEN 'SwapExercise'  THEN NOT EXISTS (SELECT 1 FROM "Trainer2ExerciseSwap" s WHERE s."accountId"=o."accountId" AND s."actionId"=o."actionId"
 AND o."outcome"->'result'=jsonb_build_object('executionId',s."executionId"::text,'positionId',s."positionId"::text,'version',s."version",'contentHash',s."contentHash"))
       WHEN 'SkipSet' THEN NOT EXISTS (SELECT 1 FROM "Trainer2SetSkip" s WHERE s."accountId"=o."accountId" AND s."actionId"=o."actionId"
         AND o."outcome"->'result'=jsonb_build_object('executionId',s."executionId"::text,'targetId',s."targetId"::text))
       WHEN 'SkipOccurrence' THEN NOT EXISTS (SELECT 1 FROM "Trainer2OccurrenceSkip" s WHERE s."accountId"=o."accountId" AND s."actionId"=o."actionId"
         AND o."outcome"->'result'=jsonb_build_object('planId',s."planId"::text,'revisionId',s."revisionId"::text,'occurrenceId',s."occurrenceId"::text,'planCompleted',s."planCompleted"))
       WHEN 'StartOccurrence' THEN NOT EXISTS (SELECT 1 FROM "Trainer2Execution" x WHERE x."accountId"=o."accountId" AND x."actionId"=o."actionId"
         AND o."outcome"->'result'=jsonb_build_object('executionId',x."id"::text,'planId',x."planId"::text,'revisionId',x."revisionId"::text,'occurrenceId',x."occurrenceId"::text,'contentHash',x."contentHash"))
       ELSE true END
   )
 ) THEN RAISE EXCEPTION 'TRAINER2_ACCEPTANCE_OWNER'; END IF;
 -- Accepted commands alone advance the counter, exactly once in outcome order.
 -- Comparing JSON avoids casts of untrusted sequence text and rejects missing,
 -- duplicated, fabricated, noncanonical or out-of-order acceptance sequences.
 IF EXISTS (
   SELECT 1 FROM (
     SELECT "outcome", row_number() OVER (ORDER BY "outcomeCursor") AS sequence
     FROM "Trainer2ActionOutcome" WHERE "accountId"=account_id AND "status"='Accepted'
   ) accepted WHERE "outcome"->'acceptedSequence' IS DISTINCT FROM to_jsonb(sequence::text)
 ) OR NOT EXISTS (
   SELECT 1 FROM "Trainer2AccountTrainingState" s WHERE s."accountId"=account_id AND s."acceptedSequence"=(
     SELECT count(*) FROM "Trainer2ActionOutcome" WHERE "accountId"=account_id AND "status"='Accepted'
   )
 ) THEN
   RAISE EXCEPTION 'TRAINER2_ACCEPTANCE_SEQUENCE' USING ERRCODE='23514', CONSTRAINT='trainer2_acceptance_sequence';
 END IF;
END $$;
