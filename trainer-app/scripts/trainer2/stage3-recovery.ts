import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Pool } from 'pg';

// Called only with the fixture's generated connection. Never accept a configured target.
export function recoveryDrill(artifact: string, bin: string, connection: string,
  command: (exe: string, args: string[], env: NodeJS.ProcessEnv) => string, platform: NodeJS.ProcessEnv) {
  const url = new URL(connection);
  const database = url.pathname.slice(1);
  assert(url.hostname === '127.0.0.1' && /^trainer2_disposable_[0-9a-f]{8}$/.test(database));
  const dir = resolve(artifact, 'baseline');
  cpSync('prisma/migrations', resolve(dir, 'migrations'), {
    recursive: true, filter: p => !/[\\/]2026122[34]\d+_trainer2_/.test(p),
  });
  const config = resolve(dir, 'prisma.config.ts');
  writeFileSync(config, 'export default ' + JSON.stringify({
    schema: resolve('prisma/schema.prisma'), migrations: { path: resolve(dir, 'migrations') },
  }).replace(/}$/, ',datasource:{url:process.env.DATABASE_URL}}'));
  const env = { ...platform, PGHOST: url.hostname, PGPORT: url.port, PGUSER: 'postgres', PGPASSWORD: url.password };
  async function inventory(pool: Pool, migrating = false) {
    const tables = await pool.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename");
    const manifest = [];
    for (const { tablename } of tables.rows) {
      if (migrating && tablename === '_prisma_migrations') continue;
      assert(/^[a-zA-Z0-9_]+$/.test(tablename));
      const row = migrating && tablename === 'Trainer2Plan' ? "to_jsonb(t)-'conclusionActionId'" : 'to_jsonb(t)';
      const rows = await pool.query(`SELECT (${row})::text AS data FROM "${tablename}" t ORDER BY 1`);
      manifest.push({ tablename, count: rows.rowCount, hash: createHash('sha256').update(JSON.stringify(rows.rows)).digest('hex') });
    }
    return manifest;
  }
  async function restore(admin: Pool, phase: 'before' | 'after') {
    const file = resolve(artifact, phase + '.dump');
    const restored = database + '_' + phase;
    const expected = await inventory(admin);
    command(resolve(bin, 'pg_dump.exe'), ['-Fc', '--file', file, database], env);
    await admin.query('CREATE DATABASE "' + restored + '"');
    command(resolve(bin, 'pg_restore.exe'), ['--single-transaction', '--exit-on-error', '-d', restored, file], env);
    const copy = new Pool({ connectionString: connection.replace('/' + database, '/' + restored) });
    try {
      assert.deepEqual(await inventory(copy), expected);
      const legacy = await copy.query(`SELECT s."targetReps", l."actualReps", l."actualLoad", l."actualRpe", e.name
        FROM "SetLog" l JOIN "WorkoutSet" s ON s.id=l."workoutSetId"
        JOIN "WorkoutExercise" x ON x.id=s."workoutExerciseId"
        JOIN "Exercise" e ON e.id=x."exerciseId" JOIN "Workout" w ON w.id=x."workoutId"
        JOIN "Trainer2Owner" o ON o."accountId"=w."userId" WHERE w.status='COMPLETED' AND l.id='log'`);
      assert.deepEqual(legacy.rows, [{ targetReps: 9, actualReps: 8, actualLoad: 72.5, actualRpe: 8.5, name: 'Synthetic row' }]);
      const actions = await copy.query('SELECT "accountId" FROM "Trainer2AccountTrainingState"');
      for (const row of actions.rows) await copy.query('SELECT trainer2_check_acceptance($1)', [row.accountId]);
      writeFileSync(resolve(artifact, phase + '-restore.json'), JSON.stringify({
        archiveSha256: createHash('sha256').update(readFileSync(file)).digest('hex'), tables: expected,
      }, null, 2));
    } finally { await copy.end(); }
  }
  return { config, restore, inventory };
}
