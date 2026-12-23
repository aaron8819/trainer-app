import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ProgramExchange } from './ProgramExchange';

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

it('binds program import to the latest private request and only opens an editable draft', async () => {
  const draft = vi.fn();
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  render(<ProgramExchange accountId="a" onDraft={draft} />);
  fireEvent.click(screen.getByText('Create with ChatGPT or Codex'));
  fireEvent.change(screen.getByLabelText(/Goals, available/), { target: { value: 'Four sessions, bench and barbell' } });
  const request = () => {
    fireEvent.click(screen.getByText('Copy personalized program request'));
    return JSON.parse(localStorage.getItem('trainer2-program-request:a')!).id;
  };
  const old = request(), current = request();
  expect(writeText.mock.calls[1][0]).toContain(current);
  const respond = (context: string) => {
    const reply = { context, version: 1, name: 'Second block', workouts: [1, 2, 3, 4].map(n => ({
      name: 'Day ' + n, exercises: [{ catalogId: 't2:barbell-bench-press', role: 'Main lift', sets: 2, min: 8, max: 10, restSeconds: 120 }],
    })) };
    fireEvent.change(screen.getByLabelText('Paste program JSON'), { target: { value: JSON.stringify(reply) } });
    fireEvent.click(screen.getByText('Open as unsaved draft'));
  };
  respond(old);
  expect(draft).not.toHaveBeenCalled();
  respond(current);
  expect(draft).toHaveBeenCalledTimes(1);
  expect(draft.mock.calls[0][0].occurrences).toHaveLength(20);
  expect(localStorage.getItem('trainer2-program-request:a')).toBeNull();
});
