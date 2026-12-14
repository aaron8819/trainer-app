# Trainer 3 in the Trainer 2 application

The build-time setting `NEXT_PUBLIC_TRAINER_STUDIO=1` enables the integrated experience at the existing authenticated Trainer 2 routes. An absent setting keeps the previous experience. Changing the setting requires a new build. This branch does not alter hosted configuration.

## What changes

| Area | Integrated behavior | Remaining difference from the prototype |
| --- | --- | --- |
| Today | The selected workout drives the heading, planned volume, effort and time estimate. | Time estimates can exclude optional sets. They never skip or remove exercises. |
| Train | The existing logger keeps its recovery, skip, swap and correction actions. A barbell-total plate guide applies only a confirmed weight to the editable field. | Rack choices reset on close. No local beta save or automatic synchronization runs. |
| Progress | Program weeks show finished and skipped workouts separately. Finished workout review compares corrected working-set reps with the saved ranges. Exercise history compares consecutive first sets at matching external loads and rep basis with known effort and non-deload status. | History lacks prior target ranges, set classifications and equipment increments. First-set comparisons are descriptive. They cannot establish eligibility for a load increase. |
| Program | Saved weeks remain browsable. The existing builder, amendments and explicit week advancement own plan changes. | The prototype's next-block recommendations and automatic progression are outside this release. |

Trainer 2 remains the only writer. No data import, acceptance, schema change, account transition or credential change is part of this build. A personal beta workout can exist only in the separate beta store. Check for such records before retiring that workspace. Do not replay them through the logger automatically.

## Cutover checks

1. Compare the deployment revision with the reviewed branch base. Qualify the actual release tree under the repository release procedure.
2. In an authorized disposable environment, exercise a complete week including interrupted saves, exact retry, concurrent changes, a substitution, a skipped workout, an amended pending workout, a historical correction and explicit advancement. Confirm the next program opens and old results still resolve.
3. Check the enabled build on phone and desktop. Verify keyboard clearance, plate-guide controls, history, session review and recovery after reload. Check the same account with the fallback build.
4. Keep the prior build available. Stop rollout if a confirmed set disappears, retry duplicates an action, prescriptions change unexpectedly, account access differs or the logger cannot resume. Restore the previous build and preserve pending device data. Follow the existing recovery procedure before retrying.

A hosted deployment, a database-backed rehearsal and retiring the personal beta each require their own explicit scope. Component tests cover synthetic data only.
