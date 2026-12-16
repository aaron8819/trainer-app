// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createHypertrophyPlan } from '@/lib/engine/trainer2/plan-builder';
import type { SavedSetResult } from '@/lib/trainer2-contracts/set-results';
import { SetResultRow } from './SetResultRow';
import { ExercisePreferences } from './StudioPreferences';
import { readSetup, setupSchema } from './studio-preferences';

vi.mock('./studio', () => ({ studioEnabled: true, pilotLogger: true }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear(); sessionStorage.clear(); });

it('saves setup locally, starts at 2.5 lb and accepts fractional equipment steps', () => {
  const save = vi.fn();
  render(<ExercisePreferences storageKey="bench" noteKey="note" onSave={save} />);
  fireEvent.click(screen.getByText('Setup'));
  const step = screen.getByRole('spinbutton');
  expect(step).toHaveAttribute('step', '2.5');
  expect(step).toHaveValue(2.5);
  fireEvent.change(step, { target: { value: '1.25' } });
  fireEvent.click(screen.getByText('Save setup'));
  expect(save).toHaveBeenCalledOnce();
  expect(readSetup('bench').increment).toBe('1.25');
  expect(readSetup('row').increment).toBe('');
  for (const value of ['0', '-2.5', 'NaN', '0.1', '101']) {
    expect(setupSchema.shape.increment.safeParse(value).success).toBe(false);
  }
});

it('undo corrects the exact performed set and re-entry advances without recording a second event', async () => {
  const id = () => crypto.randomUUID();
  const executionId = id(), targetId = id(), performedSetId = id();
  const saved: SavedSetResult = {
    executionId, targetId, performedSetId, actionId: id(), version: 1, reason: null,
    recordedAt: new Date().toISOString(), result: { measurement: null, reps: { value: 6, basis: 'total' }, rir: '2' },
  };
  const position = createHypertrophyPlan().occurrences[0].positions[0];
  const onClear = vi.fn(), advance = vi.fn(), recorded = vi.fn();
  let latest = saved;
  const send = vi.fn(async (_url: string, init: RequestInit) => {
    const command = JSON.parse(String(init.body));
    latest = { ...latest, ...command.intent, version: latest.version + 1, actionId: command.actionId };
    return Response.json({ replayed: false, outcomeCursor: '1', outcome: {
      status: 'Accepted', actionId: command.actionId, commandType: command.commandType, acceptedSequence: '1',
      result: { executionId, targetId, performedSetId, version: latest.version },
    } });
  });
  vi.stubGlobal('fetch', send);
  const props = {
    accountId: 'sample', ownershipEpoch: 0, executionId, targetId, number: 1,
    activePanel: true, prescription: position.targets[0], refresh: async () => [latest],
    onSubmission: () => advance, onRecorded: recorded,
    pilot: { step: 2.5, extra: false, goal: null, notice: document.body, undo: vi.fn(), onClear, openTimer: vi.fn(), add: vi.fn() },
  };
  const view = render(<SetResultRow {...props} saved={saved} active={false} />);
  fireEvent.click(await screen.findByText('Undo'));
  await waitFor(() => expect(onClear).toHaveBeenCalledWith(saved.actionId));
  expect(latest.result).toBeNull();
  expect(JSON.parse(String(send.mock.calls[0][1].body))).toMatchObject({
    commandType: 'CorrectSetResult', expected: { resultVersion: 1, performedSetId }, intent: { result: null },
  });
  view.rerender(<SetResultRow {...props} saved={latest} />);
  fireEvent.change(screen.getByLabelText('Set 1 Actual reps'), { target: { value: '6' } });
  fireEvent.click(screen.getByText('Update set'));
  await waitFor(() => expect(advance).toHaveBeenCalledOnce());
  expect(recorded).not.toHaveBeenCalled();
});
