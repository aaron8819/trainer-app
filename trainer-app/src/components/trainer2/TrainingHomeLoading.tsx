import { v6Shell } from './studio';
import styles from './TrainingOverview.module.css';

/** Keep the home layout visible without inventing plan or workout facts. */
export function TrainingHomeLoading({
  name, program = false, today = true, error, onRetry,
}: {
  name?: string;
  today?: boolean;
  program?: boolean;
  error?: string;
  onRetry?: () => void;
}) {
  if (v6Shell && today && !program && !error) return <TodayLoading />;
  return <div className={`${styles.screen} ${styles.loading}`} aria-busy={!error}>
    <header className={`${styles.title} ${program ? styles.programTitle : styles.trainingTitle}`}>
      <p className={styles.eyebrow}>{program ? 'Program' : 'Your training'}</p>
      <h1>{program ? name ?? 'Program' : 'Training'}</h1>
      <p className={styles.subtitle}>{name ?? 'Your training, one workout at a time.'}</p>
    </header>
    <div className={program ? styles.program : styles.layout}>
      <div className={styles.stack}>
        <section className={`${styles.card} ${styles.hero} ${styles.loadingHero} ${program ? styles.programHero : ''}`}>
          <p role={error ? 'alert' : 'status'}>
            {error ?? 'Getting your training ready…'}
          </p>
          {error && onRetry && <button type="button" onClick={onRetry}>Try again</button>}
          {!error && <div className={styles.loadingLine} aria-hidden="true" />}
        </section>
        {!error && <div className={styles.loadingChoices} aria-hidden="true">
          {[0, 1].map(row => <div className={styles.loadingChoice} key={row}>
            <span className={styles.loadingCircle} /><span className={styles.loadingLine} />
          </div>)}
        </div>}
      </div>
      <section className={`${styles.card} ${styles.preview}`} aria-hidden="true">
        <div className={styles.loadingLine} />
        <div className={styles.loadingLine} />
        <div className={styles.loadingLine} />
      </section>
    </div>
  </div>;
}

function TodayLoading() {
  return <div className={styles.screen} data-studio data-daily aria-busy="true">
    <header className={styles.intro}>
      <h1>Today</h1>
      <span aria-hidden="true" className={styles.weekPlaceholder} />
    </header>
    <p role="status" className="sr-only">Getting your training ready…</p>
    <div className={styles.layout} aria-hidden="true">
      <div className={styles.session}>
        <div className={styles.workoutPreview}>
          <div className={styles.heroPlaceholder}>
            <span className={styles.loadingLine} />
            <span className={styles.loadingLine} />
            <span className={styles.loadingLine} />
            <span className={styles.loadingLine} />
            <div className={styles.firstSet}>
              <span className={styles.loadingLine} />
              <span className={styles.loadingLine} />
              <span className={styles.loadingLine} />
            </div>
            <div className={styles.startPlaceholder} />
          </div>
          <div className={styles.lineupLink}><span className={styles.loadingLine} /></div>
          <div className={styles.weightsPlaceholder}><span className={styles.loadingLine} /></div>
          <section className={styles.card}>
            <div className={styles.exerciseHeading}><h3>Session plan</h3></div>
            {[0, 1, 2].map(row => <div className={styles.setPlaceholder} key={row}>
              <span className={styles.exerciseNumber} />
              <span className={styles.loadingLine} />
            </div>)}
          </section>
        </div>
      </div>
      <div className={`${styles.card} ${styles.hero}`}>
        <span className={styles.loadingLine} />
        <span className={styles.loadingLine} />
        <span className={styles.loadingLine} />
      </div>
    </div>
  </div>;
}
