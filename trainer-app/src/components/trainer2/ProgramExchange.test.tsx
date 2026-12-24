import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ProgramExchange } from './ProgramExchange';

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('binds program import to the latest private request and only opens an editable draft', async () => {
  let instructionEpoch = 0;
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ accountId: 'a', instructionEpoch, exclusions: [] })));
  const draft = vi.fn();
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  render(<ProgramExchange accountId="a" onDraft={draft} />);
  fireEvent.click(screen.getByText('Create with ChatGPT or Codex'));
  fireEvent.change(screen.getByLabelText(/Goals, available/), { target: { value: 'Four sessions, bench and barbell' } });
  const request = async () => {
    const count = writeText.mock.calls.length;
    fireEvent.click(screen.getByText('Copy personalized program request'));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(count + 1));
    return JSON.parse(localStorage.getItem('trainer2-program-request:a')!).id;
  };
  const old = await request(), current = await request();
  expect(writeText.mock.calls[1][0]).toContain(current);
  const respond = (context: string) => {
    const reply = { context, version: 1, name: 'Second block', workouts: [1, 2, 3, 4].map(n => ({
      name: 'Day ' + n, exercises: [{ catalogId: 't2:barbell-bench-press', role: 'Main lift', sets: 2, min: 8, max: 10, restSeconds: 120 }],
    })) };
    fireEvent.change(screen.getByLabelText('Paste program JSON'), { target: { value: JSON.stringify(reply) } });
    fireEvent.click(screen.getByText('Review proposal'));
  };
  respond(old);
  await screen.findByRole('alert');
  expect(draft).not.toHaveBeenCalled();
  respond(current);
  await screen.findByText(/AI proposal/);
  expect(draft).not.toHaveBeenCalled();
  instructionEpoch++;
  fireEvent.click(screen.getByText('Open as unsaved draft'));
  await screen.findByRole('alert');
  expect(draft).not.toHaveBeenCalled();
  respond(await request());
  fireEvent.click(await screen.findByText('Open as unsaved draft'));
  await waitFor(() => expect(draft).toHaveBeenCalledTimes(1));
  expect(draft.mock.calls[0][0].occurrences).toHaveLength(20);
  expect(localStorage.getItem('trainer2-program-request:a')).toBeNull();
});
