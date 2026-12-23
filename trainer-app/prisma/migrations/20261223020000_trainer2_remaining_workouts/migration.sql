CREATE OR REPLACE FUNCTION trainer2_amendment_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p "Trainer2Plan";r "Trainer2PlanRevision";e jsonb;binding jsonb;replacement jsonb;original jsonb;selected jsonb; change jsonb;
 cfg jsonb; workout jsonb; row_key text; ex jsonb; amount int; item jsonb; targets jsonb; h text;
BEGIN
 PERFORM 1 FROM "Trainer2AccountTrainingState" WHERE "accountId"=NEW."accountId" FOR UPDATE;
 SELECT * INTO p FROM "Trainer2Plan" WHERE "accountId"=NEW."accountId" AND "id"=NEW."planId";
 SELECT * INTO r FROM "Trainer2PlanRevision" WHERE "accountId"=NEW."accountId" AND "planId"=NEW."planId" AND "id"=NEW."revisionId";
 SELECT "submittedEnvelope"::jsonb INTO e FROM "Trainer2DurableAction" WHERE "accountId"=NEW."accountId" AND "actionId"=NEW."actionId";
 binding:=trainer2_amendment_binding(NEW."accountId",NEW."planId");
 IF p."lifecycle" IS DISTINCT FROM 'Active' OR p."tombstonedAt" IS NOT NULL OR r."id" IS NULL
 OR p."currentRevisionId" IS DISTINCT FROM NEW."revisionId" OR p."initialApprovedRevisionId" IS DISTINCT FROM NEW."revisionId"
 OR NEW."version" IS DISTINCT FROM coalesce((binding->>'version')::integer,0)+1
 OR NEW."instructionEpoch" IS DISTINCT FROM (SELECT "instructionEpoch" FROM "Trainer2AccountTrainingState" WHERE "accountId"=NEW."accountId")
 OR e->>'commandType' IS DISTINCT FROM 'AmendPendingExercise'
 OR e->'target' IS DISTINCT FROM jsonb_build_object('planId',NEW."planId"::text)
 OR e->'expected' IS DISTINCT FROM jsonb_build_object('planRevisionId',NEW."revisionId"::text,'amendmentVersion',NEW."version"-1,'instructionEpoch',NEW."instructionEpoch",'effectiveHash',NEW."contentHash")
 OR NEW."content"->>'policyVersion' IS DISTINCT FROM 'trainer2-plan-exercise-amendment-v1'
 OR (NEW."content"-'policyVersion'-'replacements') IS DISTINCT FROM '{}'::jsonb
 OR jsonb_typeof(NEW."content"->'replacements') IS DISTINCT FROM 'array'
 OR NEW."createdTx"<>txid_current()
 OR EXISTS (SELECT 1 FROM "Trainer2ActionOutcome" WHERE "accountId"=NEW."accountId" AND "actionId"=NEW."actionId")
 THEN RAISE EXCEPTION 'TRAINER2_AMENDMENT_SOURCE'; END IF;
 IF jsonb_array_length(NEW."content"->'replacements') NOT BETWEEN 1 AND 500
 OR EXISTS (SELECT 1 FROM jsonb_array_elements(NEW."content"->'replacements') v GROUP BY v->>'occurrenceId',v->>'positionId' HAVING count(*)>1)
 THEN RAISE EXCEPTION 'TRAINER2_AMENDMENT_SELECTION'; END IF;
 SELECT jsonb_agg(jsonb_build_object('occurrenceId',v->>'occurrenceId','positionId',v->>'positionId') ORDER BY n) INTO selected
 FROM jsonb_array_elements(NEW."content"->'replacements') WITH ORDINALITY a(v,n);
 change:=e->'intent';
 IF change ? 'series' THEN
  cfg := change->'series';
  IF jsonb_array_length(selected)>100 OR change IS DISTINCT FROM jsonb_build_object('positions',selected,'series',cfg)
    OR cfg IS DISTINCT FROM jsonb_build_object('sets',cfg->'sets','exercise',cfg->'exercise')
    OR (cfg->'sets'<>'null' AND (jsonb_typeof(cfg->'sets')<>'number' OR (cfg->>'sets')::int NOT BETWEEN 1 AND 10))
    OR (cfg->'sets'='null' AND cfg->'exercise'='null')
  THEN RAISE EXCEPTION 'TRAINER2_SERIES_INTENT'; END IF;
  FOR replacement IN SELECT value FROM jsonb_array_elements(NEW."content"->'replacements') LOOP
   SELECT trainer2_amended_occurrence(NEW."accountId",NEW."planId",o) INTO workout
     FROM jsonb_array_elements(r."document"->'occurrences') o WHERE o->>'id'=replacement->>'occurrenceId';
   SELECT pos INTO original FROM jsonb_array_elements(workout->'positions') pos WHERE pos->>'id'=replacement->>'positionId';
   row_key := coalesce(row_key,original->>'sourceKey');
   IF row_key IS NULL OR row_key IS DISTINCT FROM original->>'sourceKey'
    OR original->'exercise'->>'kind' IS DISTINCT FROM 'catalogSnapshot'
    OR jsonb_array_length(original->'targets')=0
    OR EXISTS (SELECT FROM jsonb_array_elements(original->'targets') t WHERE t->>'classification'<>'working' OR t->'required'<>'true')
    OR EXISTS (SELECT FROM "Trainer2Execution" WHERE "accountId"=NEW."accountId" AND "planId"=NEW."planId" AND "occurrenceId"::text=replacement->>'occurrenceId')
    OR EXISTS (SELECT FROM "Trainer2OccurrenceSkip" WHERE "accountId"=NEW."accountId" AND "planId"=NEW."planId" AND "occurrenceId"::text=replacement->>'occurrenceId')
   THEN RAISE EXCEPTION 'TRAINER2_SERIES_POSITION'; END IF;
   ex:=original->'exercise';
   IF cfg->'exercise'<>'null' THEN
    ex:=cfg->'exercise';
    IF ex->>'kind' IS DISTINCT FROM 'catalogSnapshot' OR ex->>'catalogId' IS NULL
     OR ex->'purpose' IS DISTINCT FROM original->'exercise'->'purpose'
     OR ex->'repBasis' IS DISTINCT FROM original->'exercise'->'repBasis'
     OR EXISTS (SELECT FROM jsonb_array_elements(workout->'positions') p0 WHERE p0->'exercise'->'catalogId'=ex->'catalogId')
    THEN RAISE EXCEPTION 'TRAINER2_SERIES_EXERCISE'; END IF;
   END IF;
   amount:=(cfg->>'sets')::int;
   IF amount IS NULL THEN amount:=jsonb_array_length(original->'targets');
   ELSIF EXISTS (SELECT FROM jsonb_array_elements(r."document"->'builder'->'weeks') w
     WHERE w->'stageId'=workout->'stageId' AND w->'deload'='true') THEN amount:=(amount+1)/2; END IF;
   targets:='[]';
   FOR i IN 1..amount LOOP
    item:=original->'targets'->(i-1);
    IF item IS NULL THEN
     h:=encode(sha256(convert_to(concat_ws(':',NEW."revisionId",original->>'id',NEW."version",i),'UTF8')),'hex');
     item:=(original->'targets'->(-1)) || jsonb_build_object('id',
       (substr(h,1,12)||'8'||substr(h,14,3)||'a'||substr(h,18,15))::uuid);
    END IF;
    IF cfg->'exercise'<>'null' THEN
     item:=item || jsonb_build_object('measurement',CASE WHEN ex->>'loadKind'='bodyweight'
       THEN '{"kind":"bodyweight","convention":"bodyweightOnly"}'::jsonb ELSE 'null'::jsonb END);
    END IF;
    targets:=targets || jsonb_build_array(item);
   END LOOP;
   IF replacement IS DISTINCT FROM jsonb_build_object('occurrenceId',workout->'id','positionId',original->'id','exercise',ex,'targets',targets)
   THEN RAISE EXCEPTION 'TRAINER2_SERIES_REPLACEMENT'; END IF;
  END LOOP;
  NEW."createdAt":=clock_timestamp(); RETURN NEW;
 END IF;
 IF change ? 'restSeconds' THEN
  IF jsonb_array_length(selected)<>1 OR change IS DISTINCT FROM jsonb_build_object(
    'positions',selected,'min',(change->>'min')::int,'max',(change->>'max')::int,'restSeconds',(change->>'restSeconds')::int)
    OR NOT coalesce((change->>'min')::int BETWEEN 1 AND (change->>'max')::int AND (change->>'max')::int<=100
      AND (change->>'restSeconds')::int BETWEEN 0 AND 900,false)
  THEN RAISE EXCEPTION 'TRAINER2_AMENDMENT_INTENT'; END IF;
  replacement:=NEW."content"->'replacements'->0;
  SELECT pos INTO original FROM jsonb_array_elements(r."document"->'occurrences') o,
   jsonb_array_elements(trainer2_amended_occurrence(NEW."accountId",NEW."planId",o)->'positions') pos
   WHERE o->>'id'=replacement->>'occurrenceId' AND pos->>'id'=replacement->>'positionId';
  IF original IS NULL OR NOT EXISTS (SELECT FROM jsonb_array_elements(original->'targets') t WHERE t->>'classification'='working')
    OR replacement IS DISTINCT FROM ((selected->0) || jsonb_build_object('exercise',original->'exercise','targets',
      (SELECT jsonb_agg(CASE WHEN t->>'classification'='working' THEN t || jsonb_build_object(
        'reps',(t->'reps') || jsonb_build_object('min',change->'min','max',change->'max'),
        'restSeconds',change->>'restSeconds') ELSE t END ORDER BY n)
       FROM jsonb_array_elements(original->'targets') WITH ORDINALITY a(t,n))))
    OR EXISTS (SELECT FROM "Trainer2Execution" WHERE "accountId"=NEW."accountId" AND "planId"=NEW."planId" AND "occurrenceId"::text=replacement->>'occurrenceId')
    OR EXISTS (SELECT FROM "Trainer2OccurrenceSkip" WHERE "accountId"=NEW."accountId" AND "planId"=NEW."planId" AND "occurrenceId"::text=replacement->>'occurrenceId')
  THEN RAISE EXCEPTION 'TRAINER2_AMENDMENT_POSITION'; END IF;
  NEW."createdAt":=clock_timestamp(); RETURN NEW;
 END IF;
 IF e->'intent' IS DISTINCT FROM jsonb_build_object('positions',selected,'catalogId','t2:45-degree-back-extension')
 THEN RAISE EXCEPTION 'TRAINER2_AMENDMENT_INTENT'; END IF;
 FOR replacement IN SELECT value FROM jsonb_array_elements(NEW."content"->'replacements') LOOP
  SELECT pos INTO original FROM jsonb_array_elements(r."document"->'occurrences') o,jsonb_array_elements(o->'positions') pos
  WHERE o->>'id'=replacement->>'occurrenceId' AND pos->>'id'=replacement->>'positionId';
  IF original IS NULL OR original->'exercise'->>'catalogId' IS DISTINCT FROM 't2:bodyweight-45-degree-back-extension'
  OR original->'exercise'->>'kind' IS DISTINCT FROM 'catalogSnapshot'
  OR (replacement-'occurrenceId'-'positionId'-'exercise'-'targets') IS DISTINCT FROM '{}'::jsonb
  OR replacement->'exercise' IS DISTINCT FROM '{"kind": "catalogSnapshot", "catalogVersion": 1, "catalogId": "t2:45-degree-back-extension", "name": "45-Degree Back Extension", "variation": "Fixed 45-degree bench, feet secured, both legs together. One controlled lower and return is one rep. Log total external weight held (e.g. plates); 0 means bodyweight only.", "equipment": ["Machine", "Bodyweight"], "purpose": "extension", "repBasis": "total", "loadKind": "addedLoad", "convention": "addedExternal", "catalogFacts": {"movementPatterns": ["extension"], "primaryMuscles": ["Glutes", "Hamstrings", "Lower Back"], "secondaryMuscles": [], "externalZeroMeaning": null, "repDefaults": {"min": 6, "max": 12}}}'::jsonb
  OR replacement->'targets' IS DISTINCT FROM (SELECT jsonb_agg(t || jsonb_build_object('measurement',NULL) ORDER BY n) FROM jsonb_array_elements(original->'targets') WITH ORDINALITY a(t,n))
  OR EXISTS (SELECT 1 FROM "Trainer2Execution" WHERE "accountId"=NEW."accountId" AND "planId"=NEW."planId" AND "occurrenceId"::text=replacement->>'occurrenceId')
  OR EXISTS (SELECT 1 FROM "Trainer2OccurrenceSkip" WHERE "accountId"=NEW."accountId" AND "planId"=NEW."planId" AND "occurrenceId"::text=replacement->>'occurrenceId')
  OR EXISTS (SELECT 1 FROM "Trainer2PlanExerciseAmendment" m,jsonb_array_elements(m."content"->'replacements') v WHERE m."accountId"=NEW."accountId" AND m."planId"=NEW."planId" AND v->>'occurrenceId'=replacement->>'occurrenceId' AND v->>'positionId'=replacement->>'positionId')
  THEN RAISE EXCEPTION 'TRAINER2_AMENDMENT_POSITION'; END IF;
 END LOOP;
 NEW."createdAt":=clock_timestamp();RETURN NEW;
END $$;
