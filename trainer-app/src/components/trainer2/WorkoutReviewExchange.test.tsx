import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ExecutionRead } from '@/lib/trainer2-contracts/execution';
import { createHypertrophyPlan } from '@/lib/engine/trainer2/plan-builder';
import { WorkoutReviewExchange } from './WorkoutReviewExchange';

vi.mock('@/lib/trainer2-contracts/execution', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/trainer2-contracts/execution')>(),
  validateExecutionRead: async (value: ExecutionRead) => value,
}));

afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals(); });

it('copies a private workout request and restores a cited review as text without sending commands', async () => {
  const occurrence = createHypertrophyPlan().occurrences[0];
  const position = occurrence.positions[0];
  occurrence.positions = [position];
  const execution = {
    lifecycle: 'Finished', executionId: 'session', finish: { finishedAt: '2026-10-01T13:00:00Z' },
    initial: { occurrence, accountId: 'private-account', revisionId: 'revision',
      startedAt: '2026-10-01T12:00:00Z', positions: [{ id: 'position', sourcePositionId: position.id,
        targets: position.targets.map((t, i) => ({ id: 'set-' + i, sourceTargetId: t.id })) }] },
    results: [],
  } as unknown as ExecutionRead;
  const writeText = vi.fn().mockResolvedValue(undefined), fetch = vi.fn(async () => Response.json(execution));
  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  function mount() {
    const view = render(<WorkoutReviewExchange execution={execution} />);
    fireEvent.click(screen.getByText('Review with ChatGPT or Codex'));
    return view;
  }
  const view = mount();
  fireEvent.click(await screen.findByText('Copy workout review request'));
  await screen.findByText(/Copied/);
  const request = writeText.mock.calls[0][0];
  expect(request).not.toContain('private-account');
  const { context } = JSON.parse(request.split('Workout evidence\n')[1]);
  const response = JSON.stringify({ version: 1, context, findings: [{
    setIds: ['set-0'], observation: 'No reps recorded', interpretation: 'Incomplete',
    uncertainty: 'No effort evidence', recommendation: '<img src=x onerror=alert(1)>',
  }] });
  fireEvent.change(screen.getByRole('textbox'), { target: { value: response } });
  fireEvent.click(screen.getByText('Save review on this device'));
  expect(await screen.findByText(/Review saved/)).toBeVisible();
  view.unmount();
  mount();
  expect(await screen.findByText('No reps recorded')).toBeVisible();
  expect(screen.getByText(/<img src=x/)).toBeVisible();
  expect(document.querySelector('img')).toBeNull();
  expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/trainer2/executions/session?view=results', { cache: 'no-store' });
});
