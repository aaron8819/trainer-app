import { expect, it } from 'vitest';
import { resolveRestSeconds } from './rest';

it('resolves exercise, session, authored and role rest including zero', () => {
  expect(resolveRestSeconds('Main lift', '90', 60, '0')).toBe(0);
  expect(resolveRestSeconds('Main lift', '90', 0, '')).toBe(0);
  expect(resolveRestSeconds('Main lift', '0')).toBe(0);
  expect(resolveRestSeconds('Main lift', '90')).toBe(90);
  expect(resolveRestSeconds('Main lift', null)).toBe(180);
  expect(resolveRestSeconds('Accessory')).toBe(120);
});
