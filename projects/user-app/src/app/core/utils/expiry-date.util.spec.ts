import { describe, expect, it } from 'vitest';
import { addDaysToIsoDate, dateAfterDays, daysUntil } from './expiry-date.util';

describe('expiry-date.util', () => {
  it('computes whole-day difference relative to local midnight', () => {
    const now = new Date(2026, 4, 10, 23, 45, 0); // 2026-05-10 23:45 local
    expect(daysUntil('2026-05-10', now)).toBe(0);
    expect(daysUntil('2026-05-11', now)).toBe(1);
    expect(daysUntil('2026-05-08T15:00:00Z', now)).toBe(-2);
  });

  it('formats local calendar dates when adding days', () => {
    const base = new Date(2026, 4, 10, 0, 15, 0); // 2026-05-10 00:15 local
    expect(dateAfterDays(7, base)).toBe('2026-05-17');
    expect(addDaysToIsoDate('2026-05-29', 5, base)).toBe('2026-06-03');
    expect(addDaysToIsoDate('', 3, base)).toBe('2026-05-13');
  });
});
