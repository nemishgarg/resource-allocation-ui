import { LocalDatePipe } from './local-date.pipe';

describe('LocalDatePipe', () => {
  const pipe = new LocalDatePipe('en-US');

  it('displays the date-only value without a timezone shift', () => {
    expect(pipe.transform('2026-01-05')).toBe('05 Jan 2026');
  });

  it('returns null for absent values', () => {
    expect(pipe.transform(null)).toBeNull();
    expect(pipe.transform(undefined)).toBeNull();
  });

  it('does not silently accept invalid date values', () => {
    expect(() => pipe.transform('not-a-date')).toThrow();
  });
});
