import { ProgramHistory } from '@/components/trainer2/ProgramHistory';
import { HistoryExchange } from '@/components/trainer2/HistoryExchange';
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { requestContext, hostedEnabled } from "@/lib/api/trainer2/access";
import { developmentEnabled } from "@/lib/api/trainer2/development";
import { DraftAccessError } from "@/lib/api/trainer2/principal";
import { readTrainingHome } from "@/lib/api/trainer2/training-home";
import Link from 'next/link';
import styles from '@/components/trainer2/Trainer2Shell.module.css';

export const dynamic = "force-dynamic";
export default async function TrainingPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  if (!developmentEnabled() && !hostedEnabled()) notFound();
  const request = new Request("http://localhost/trainer2", { headers: await headers() });
  const program = (await searchParams).view === 'program';
  let home, accountId;
  try {
    const { db, principal } = await requestContext(request, "read", false);
    accountId = principal.accountId;
    home = await readTrainingHome(db, principal, program ? "program" : "entry");
  } catch (error) {
    if (error instanceof DraftAccessError) redirect("/trainer2/auth");
    throw error;
  }
  if (home.activePlanId) redirect(`/trainer2/dev/drafts?planId=${encodeURIComponent(home.activePlanId)}`);
  return <main className={styles.home}>
    <header className={styles.title}><h1>{program ? 'Program' : 'Training'}</h1>
      <p className={styles.subtitle}>{program ? 'Your saved plans and prescriptions.' : 'Your training, one workout at a time.'}</p></header>
    <details className={styles.card}>
      <summary className="cursor-pointer py-3">Export training data</summary>
      <p>Portable training records only. A full database backup is required for recovery. Private Trainer2 programs, instructions, workouts and all set revisions. Store this file securely. Legacy records and device-only settings, drafts and reviews are excluded.</p>
      <a className={styles.planLink} href="/api/trainer2/export" download>Download training JSON · v1</a>
    </details>
    <HistoryExchange accountId={accountId} plans={home.plans} />
    {(['current', 'completed'] as const).map(group => {
      const plans = home.plans.filter(plan => (['Completed', 'ConcludedEarly'].includes(plan.lifecycle)) === (group === 'completed'));
      return <section key={group} className={styles.card} aria-label={group === 'completed' ? 'Completed programs' : 'Current programs'}>
        <h2>{group === 'completed' ? 'Previous programs' : home.plans.length ? 'Current programs' : program ? 'No program yet' : 'Ready when you are'}</h2>
        {group === 'completed' && <p>Review previous programs, saved prescriptions and workout results. Opening history does not change your current program.</p>}
        {plans.length ? <ul className={styles.planList}>{plans.map(plan => <li key={plan.id}>
          <h3>{plan.name ?? 'Saved program'}</h3>
          <p>{plan.lifecycle === 'ConcludedEarly' ? 'Ended early' : plan.lifecycle}{plan.savedAt ? ` · Saved ${plan.savedAt.slice(0, 10)}` : ''}</p>
          <Link className={styles.planLink} href={`/trainer2/dev/drafts?planId=${encodeURIComponent(plan.id)}${plan.lifecycle !== 'Draft' ? '&view=program' : ''}`}>Open {plan.lifecycle === 'ConcludedEarly' ? 'previous' : plan.lifecycle.toLowerCase()} plan</Link>
          {group === 'completed' && <ProgramHistory accountId={accountId} planId={plan.id} />}
          {plan.sessions && <details><summary className="cursor-pointer py-3">Saved workouts ({plan.sessions.length})</summary>
            {plan.sessions.map((row, i) => <Link key={row.id} className="block py-3 underline" href={'/trainer2/dev/executions/' + row.id}>
              Workout {plan.sessions!.length - i} · {row.date.slice(0, 10)} UTC
            </Link>)}
          </details>}
        </li>)}</ul> : <p>{group === 'completed' ? 'No completed programs yet.' : home.plans.length ? 'No current program.' : 'You have no plan yet. Create a plan to build your training program.'}</p>}
        {group === 'current' && <Link className={styles.primary} href="/trainer2/dev/drafts?view=builder">Create plan</Link>}
      </section>;
    })}
  </main>;
}
