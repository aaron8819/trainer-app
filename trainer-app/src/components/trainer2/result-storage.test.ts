import { beforeEach, expect, it } from 'vitest';
import { readResultDraft, replaceResultDraft } from './result-storage';
import { queueOrder, restoreNavigation } from './workout-navigation';

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });

it('carries the exact earlier request across tab loss without clearing a newer edit', () => {
  const pending = '{"pending":{"actionId":"original"}}';
  sessionStorage.setItem('account:workout:set', pending);
  expect(readResultDraft('account:workout:set')).toBe(pending);
  sessionStorage.clear();
  expect(readResultDraft('other:workout:set')).toBeNull();
  expect(readResultDraft('account:workout:set')).toBe(pending);
  localStorage.setItem('account:workout:set', 'newer');
  expect(replaceResultDraft('account:workout:set', pending, null)).toBe(false);
  expect(readResultDraft('account:workout:set')).toBe('newer');
});

it('leaves conflicting retained drafts intact', () => {
  sessionStorage.setItem('set', 'earlier');
  localStorage.setItem('set', 'other');
  expect(() => readResultDraft('set')).toThrow();
  expect(sessionStorage.getItem('set')).toBe('earlier');
  expect(localStorage.getItem('set')).toBe('other');
});

it('reconciles stale positions and targets while preserving the order of additions', () => {
  const positions = ['a', 'b', 'c', 'd'].map(id => ({ id, targets: [{ id: id + '1' }] }));
  localStorage.setItem('nav', JSON.stringify({ order: ['b', 'removed', 'b', 'a'], selected: 'removed1' }));
  const { order, selected } = restoreNavigation('nav', positions);
  expect(selected).toBeNull();
  expect(queueOrder(positions, order).map(p => p.id)).toEqual(['b', 'a', 'c', 'd']);
});
