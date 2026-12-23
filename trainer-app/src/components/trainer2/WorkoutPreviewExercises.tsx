'use client';

import { resolveRestSeconds } from '@/lib/engine/trainer2/rest';
import { studioEnabled } from './studio';
import { useState } from 'react';
import { PreviousSets } from './PreviousSets';
import { muscleGroups } from './MuscleTags';
import { WorkoutWarmup } from './WorkoutWarmup';
import { exerciseTitle } from './exercise-title';
import { targetGroups, type WorkoutIntent } from './training-summary';
import styles from './TrainingOverview.module.css';

export function WorkoutPreviewExercises({ workout }: { workout: WorkoutIntent }) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const allOpen = workout.positions.length > 0 && expanded.size === workout.positions.length;
  const listId = `preview-exercises-${workout.id}`;
  return <section aria-label="Planned workout">
    <WorkoutWarmup text={workout.warmup} />
    <div className={styles.exerciseHeading}>
      <h3>{studioEnabled ? 'Session plan' : 'Exercises'}</h3>
      <button type="button" aria-controls={listId} aria-expanded={allOpen}
        onClick={() => setExpanded(allOpen ? new Set() : new Set(workout.positions.map(p => p.id)))}>
        {allOpen ? 'Collapse all' : 'Expand all'}
      </button>
    </div>
    <ol className={styles.exerciseCards} id={listId}>
      {workout.positions.map((position, index) => <li key={position.id}>
        <details open={expanded.has(position.id)} onToggle={event => {
          const open = event.currentTarget.open;
          setExpanded(previous => {
            if (previous.has(position.id) === open) return previous;
            const next = new Set(previous);
            if (open) next.add(position.id); else next.delete(position.id);
            return next;
          });
        }}>
          <summary>
            <span className={styles.exerciseNumber} aria-hidden="true">{studioEnabled ? String(index + 1).padStart(2, '0') : index + 1}</span>
            <span className={styles.exerciseSummary}>
              <h4>{studioEnabled && position.exercise.name === 'Standing calf raise (machine/load to calibrate)'
                ? 'Standing Calf Raise' : exerciseTitle(position.exercise)}</h4>
              {studioEnabled && position.exercise.name === 'Standing calf raise (machine/load to calibrate)' &&
                <span>Confirm machine and load before logging</span>}
              {targetGroups(position.targets.map(target => ({ ...target, measurement: null })))
                .map(group => <span key={group.first}>{group.count} {'\u00d7'} {group.label}</span>)}
            </span>
            <svg aria-hidden="true" className={styles.chevron} viewBox="0 0 24 24"
              fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="m9 5 7 7-7 7" />
            </svg>
          </summary>
          {expanded.has(position.id) && <PreviousSets position={position} />}
          <ExerciseDetails position={position} />
        </details>
      </li>)}
    </ol>
  </section>;
}

function ExerciseDetails({ position }: { position: WorkoutIntent['positions'][number] }) {
  const { exercise, targets, role } = position;
  const muscles = muscleGroups(exercise);
  const rir = targets[0]?.rir;
  const rest = resolveRestSeconds(role, targets[0]?.restSeconds);
  const catalog = exercise.kind === 'catalogSnapshot' ? exercise : null;
  const recording = catalog && {
    perImplement: catalog.equipment.includes('Dumbbell') ? 'Weight of one dumbbell' : 'Weight per implement',
    displayedAssistance: 'Displayed assistance. More assistance makes the lift easier.',
    barbellTotal: 'Total weight including the bar',
    machineDisplayed: 'Weight shown on the machine',
    machinePlatesPerArm: 'Plates added to one arm',
    machineAddedPlatesTotal: 'Plates added across both sides',
    smithPlatesTotal: 'Total plates added to the Smith machine',
    addedExternal: 'Added weight only',
    bodyweightOnly: 'Bodyweight reps',
  }[catalog.convention];
  return <dl className={styles.exerciseInformation}>
    {muscles?.primary.length ? <><dt>Targets</dt><dd>{muscles.primary.join(', ')}</dd></> : null}
    {muscles?.secondary.length ? <><dt>Also works</dt><dd>{muscles.secondary.join(', ')}</dd></> : null}
    {rir != null && targets.every(t => t.rir === rir) && <>
      <dt>Effort</dt><dd>{rir} {Number(rir) === 1 ? 'rep' : 'reps'} in reserve per set</dd>
    </>}
    {targets.length > 0 && targets.every(t => resolveRestSeconds(role, t.restSeconds) === rest) && <>
      <dt>Rest</dt><dd>{rest} seconds between sets</dd>
    </>}
    {recording && <><dt>Log</dt><dd>{recording}</dd></>}
    {catalog && <><dt>Equipment</dt><dd>{catalog.equipment.join(' · ')}</dd></>}
    {role && <><dt>Role</dt><dd>{role}</dd></>}
  </dl>;
}
