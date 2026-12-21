import { formatDate, parseDate } from './date.utils';

describe('date utilities', () => {
  it('round-trips date-only values using local calendar dates', () => {
    const date = parseDate('2024-02-29');

    expect(date.getFullYear()).toBe(2024);
    expect(date.getMonth()).toBe(1);
    expect(date.getDate()).toBe(29);
    expect(formatDate(date)).toBe('2024-02-29');
  });

  it('formats local dates with zero-padded months and days', () => {
    expect(formatDate(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
});
