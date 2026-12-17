import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const app = fileURLToPath(new URL('../', import.meta.url));
const suites = ['Trainer2Shell', 'Workout', 'PilotLogger', 'SetResultRow', 'BlockInsights', 'Studio']
  .map(name => `src/components/trainer2/${name}.test.tsx`);

for (const mode of ['legacy', 'studio', 'pilot', 'v6-classic', 'v6']) {
  console.log(`Testing Trainer2 ${mode}`);
  const result = spawnSync(process.execPath, [
    'node_modules/vitest/vitest.mjs', 'run', '--maxWorkers=1', '--testTimeout=30000', ...suites,
  ], {
    cwd: app,
    stdio: 'inherit',
    env: {
      ...process.env,
      NEXT_PUBLIC_TRAINER_STUDIO: mode === 'legacy' ? '0' : '1',
      NEXT_PUBLIC_TRAINER_PILOT_LOGGER: ['pilot', 'v6'].includes(mode) ? '1' : '0',
      NEXT_PUBLIC_TRAINER_V6: mode.startsWith('v6') ? '1' : '0',
    },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exitCode = 1;
}
