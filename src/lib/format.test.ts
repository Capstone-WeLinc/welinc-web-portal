import { describe, expect, it } from 'vitest';
import { formatDate, formatDateTime, formatIsoDate, formatReadableDate } from './format';

// Suite spec 0023: words on screen, ISO for exports.
const NOW = new Date('2026-12-07T04:00:00Z');

describe('dates', () => {
  it('drops the year in the current Manila year and keeps it otherwise', () => {
    expect(formatDate('2026-11-30T02:00:00Z', NOW)).toBe('Nov 30');
    expect(formatDate('2025-11-30T02:00:00Z', NOW)).toBe('Nov 30, 2025');
  });

  it('reads the Manila day, not the UTC one', () => {
    expect(formatDate('2026-11-30T18:00:00Z', NOW)).toBe('Dec 1');
  });

  it('adds a 24 hour time', () => {
    expect(formatDateTime('2026-11-30T02:25:00Z', NOW)).toBe('Nov 30 10:25');
  });

  it('shows the year in the readable form', () => {
    expect(formatReadableDate('2026-11-30T02:00:00Z')).toBe('Nov 30, 2026');
  });

  it('keeps ISO for exports', () => {
    expect(formatIsoDate('2026-11-30T18:00:00Z')).toBe('2026-12-01');
  });
});
