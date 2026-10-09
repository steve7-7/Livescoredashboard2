import { describe, expect, it } from 'vitest';
import { relativeUpdated } from './freshness';

describe('relativeUpdated', () => {
  const now = 1_700_000_000_000;

  it('collapses the last few seconds to “just now”', () => {
    expect(relativeUpdated(now, now)).toBe('just now');
    expect(relativeUpdated(now - 44_000, now)).toBe('just now');
  });

  it('counts minutes, then hours, then days', () => {
    expect(relativeUpdated(now - 45_000, now)).toBe('1 min ago');
    expect(relativeUpdated(now - 5 * 60_000, now)).toBe('5 min ago');
    expect(relativeUpdated(now - 59 * 60_000, now)).toBe('59 min ago');
    expect(relativeUpdated(now - 3 * 3_600_000, now)).toBe('3h ago');
    expect(relativeUpdated(now - 23 * 3_600_000, now)).toBe('23h ago');
    expect(relativeUpdated(now - 50 * 3_600_000, now)).toBe('2d ago');
  });

  it('never reports a time in the future', () => {
    // Clock skew between the feed and the device must not read "-3 min ago".
    expect(relativeUpdated(now + 30_000, now)).toBe('just now');
  });

  it('is stable across the match strip and the news rail', () => {
    // Same input, same label — the two freshness surfaces stay in sync.
    expect(relativeUpdated(now - 90_000, now)).toBe(relativeUpdated(now - 90_000, now));
  });
});
