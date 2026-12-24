import type { ExerciseHistoryRead } from '@/lib/trainer2-contracts/exercise-history';

// Only compare adjacent first sets with the same recording convention.
export function historyTrend(sessions: ExerciseHistoryRead['sessions']) {
  const rows: { reps: number; rir: number }[] = [];
  let baseline: string | undefined;
  for (const session of sessions.slice(0, 3)) {
    const first = session.sets.find(set => set.number === 1)?.result;
    if (session.deload !== false || !first?.reps || first.rirSource !== 'reported' || first.rir === null ||
        first.measurement?.kind !== 'externalLoad') break;
    const { value, unit, convention, zeroMeaning } = first.measurement;
    const key = [value, unit, convention, zeroMeaning, first.reps.basis].join('/');
    if (baseline && baseline !== key) break;
    baseline = key;
    rows.unshift({ reps: first.reps.value, rir: Number(first.rir) });
  }
  const last = rows.at(-1);
  const prior = rows.at(-2);
  if (!last || !prior) return null;
  const delta=last.reps-prior.reps;
  const effort=last.rir-prior.rir;
  const change=delta===0?'Same reps':(delta>0?'+':'')+delta+' rep'+(Math.abs(delta)===1?'':'s');
  const detail=change+' · '+(effort===0?'same effort':effort<0?'more effort':'less effort');
  if(rows.length===3&&rows.every(r=>r.reps===last.reps&&r.rir===last.rir))
    return {rows,label:'Steady ×3',detail};
  if(rows.length===3&&rows[0].reps>prior.reps&&delta<0)
    return {rows,label:'Lower rep counts',detail};
  if(delta>=0&&effort>=0&&(delta||effort))return {rows,label:'More reps or reserve',detail};
  return {rows,label:effort<0?'Higher effort':delta<0?'Fewer reps':'Steady',detail};
}
