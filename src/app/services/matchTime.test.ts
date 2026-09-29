import { describe, expect, it } from 'vitest';
import {
  formatKickoffLabel,
  formatKickoffTime,
  formatMatchDay,
  formatMinute,
  matchProgressPercent,
  relativeKickoffLabel,
  toIsoTimestamp,
} from './matchTime';

/**
 * The match clock is read from three unrelated places (provider state, a
 * period object, a flat field) and displayed in three different ways
 * (elapsed minute, period clock, wall-clock kickoff). These helpers are the
 * single funnel for that, so they get their own coverage.
 */

describe('formatMinute', () => {
  it('formats a numeric clock in minutes', () => {
    expect(formatMinute(67)).toBe("67'");
    expect(formatMinute('67')).toBe("67'");
  });

  it('takes the minute part of a mm:ss clock', () => {
    expect(formatMinute('67:30')).toBe("67'");
  });

  it('preserves stoppage time rather than flattening it', () => {
    // "90+3'" is a different moment from "90'", and a non-digit-stripping
    // implementation renders it as "903'".
    expect(formatMinute("90+3'")).toBe("90+3'");
    expect(formatMinute('45+1')).toBe('45+1\'');
  });

  it('returns undefined for zero — "not started" is not a 0th minute', () => {
    // This is the exact value that used to render as a confident `0'` on a
    // fixture that had not kicked off.
    expect(formatMinute(0)).toBeUndefined();
    expect(formatMinute('0')).toBeUndefined();
    expect(formatMinute('00:00')).toBeUndefined();
  });

  it('returns undefined for missing or unusable clocks', () => {
    expect(formatMinute(undefined)).toBeUndefined();
    expect(formatMinute(null)).toBeUndefined();
    expect(formatMinute('')).toBeUndefined();
    expect(formatMinute('TBD')).toBeUndefined();
    expect(formatMinute(Number.NaN)).toBeUndefined();
  });

  it('floors fractional minutes', () => {
    expect(formatMinute(67.9)).toBe("67'");
  });

  it('rejects period clocks, which are not elapsed minutes', () => {
    // These all start with a digit, so a leading-number parse yields nonsense
    // ("Q3 8:42" → 3'). They are display strings, not minutes.
    expect(formatMinute('Q3 8:42')).toBeUndefined();
    expect(formatMinute('Top 7th')).toBeUndefined();
    expect(formatMinute('Set 2')).toBeUndefined();
    expect(formatMinute('Q4 0:45')).toBeUndefined();
  });
});

describe('toIsoTimestamp', () => {
  it('passes through an ISO string', () => {
    expect(toIsoTimestamp('2026-09-19T18:30:00.000Z')).toBe('2026-09-19T18:30:00.000Z');
  });

  it('treats a 10-digit number as unix seconds, not milliseconds', () => {
    // A naive `new Date(value)` here would date every AllSports fixture to 1970.
    const seconds = Date.UTC(2026, 8, 19, 18, 30) / 1000;
    expect(toIsoTimestamp(seconds)).toBe('2026-09-19T18:30:00.000Z');
  });

  it('treats a 13-digit number as unix milliseconds', () => {
    expect(toIsoTimestamp(Date.UTC(2026, 8, 19, 18, 30))).toBe('2026-09-19T18:30:00.000Z');
  });

  it('parses a numeric string as a timestamp', () => {
    const seconds = Date.UTC(2026, 8, 19, 18, 30) / 1000;
    expect(toIsoTimestamp(String(seconds))).toBe('2026-09-19T18:30:00.000Z');
  });

  it('returns undefined for empty and garbage values', () => {
    expect(toIsoTimestamp(undefined)).toBeUndefined();
    expect(toIsoTimestamp(null)).toBeUndefined();
    expect(toIsoTimestamp('')).toBeUndefined();
    expect(toIsoTimestamp('not a date')).toBeUndefined();
    expect(toIsoTimestamp({})).toBeUndefined();
    expect(toIsoTimestamp(Number.NaN)).toBeUndefined();
  });
});

describe('formatMatchDay', () => {
  const now = new Date(2026, 8, 19, 12, 0); // Sat 19 Sep 2026, local noon

  it('labels the current calendar day', () => {
    expect(formatMatchDay(new Date(2026, 8, 19, 23, 45).toISOString(), now)).toBe('Today');
  });

  it('labels adjacent days', () => {
    expect(formatMatchDay(new Date(2026, 8, 20, 0, 30).toISOString(), now)).toBe('Tomorrow');
    expect(formatMatchDay(new Date(2026, 8, 18, 22, 0).toISOString(), now)).toBe('Yesterday');
  });

  it('falls back to a dated label beyond that window', () => {
    const label = formatMatchDay(new Date(2026, 8, 25, 15, 0).toISOString(), now);
    expect(label).toMatch(/Fri/);
    expect(label).toMatch(/25/);
  });

  it('adds the year only for a different year', () => {
    expect(formatMatchDay(new Date(2027, 0, 4, 15, 0).toISOString(), now)).toMatch(/2027/);
    expect(formatMatchDay(new Date(2026, 8, 25, 15, 0).toISOString(), now)).not.toMatch(/2026/);
  });

  it('returns undefined without a usable timestamp', () => {
    expect(formatMatchDay(undefined, now)).toBeUndefined();
    expect(formatMatchDay('nope', now)).toBeUndefined();
  });
});

describe('formatKickoffTime', () => {
  it('formats a wall-clock time', () => {
    const iso = new Date(2026, 8, 19, 20, 0).toISOString();
    expect(formatKickoffTime(iso)).toMatch(/8:00\s?PM/i);
  });

  it('returns undefined without a usable timestamp', () => {
    expect(formatKickoffTime(undefined)).toBeUndefined();
    expect(formatKickoffTime('nope')).toBeUndefined();
  });
});

describe('formatKickoffLabel', () => {
  const now = new Date(2026, 8, 19, 12, 0);

  it('combines the day and the clock', () => {
    const iso = new Date(2026, 8, 19, 20, 0).toISOString();
    expect(formatKickoffLabel(iso, now)).toBe('Today, 8:00 PM');
  });

  it('returns undefined rather than a half-empty label', () => {
    expect(formatKickoffLabel(undefined, now)).toBeUndefined();
  });
});

describe('matchProgressPercent', () => {
  it('maps an elapsed football minute onto a 90-minute scale', () => {
    expect(matchProgressPercent("45'")).toBe(50);
    expect(matchProgressPercent("90'")).toBe(100);
    expect(matchProgressPercent("8'")).toBe(9);
  });

  it('adds stoppage time before scaling', () => {
    expect(matchProgressPercent('45+2')).toBe(52);
    expect(matchProgressPercent("90+3'")).toBe(100);
  });

  it('clamps to the visible 2–100 band', () => {
    expect(matchProgressPercent("1'")).toBe(2);
    expect(matchProgressPercent("120'")).toBe(100);
  });

  it('treats half-time as the midpoint', () => {
    expect(matchProgressPercent('HT')).toBe(50);
  });

  it('returns undefined for period clocks and unusable input', () => {
    expect(matchProgressPercent('Q3 8:42')).toBeUndefined();
    expect(matchProgressPercent('Set 2')).toBeUndefined();
    expect(matchProgressPercent(undefined)).toBeUndefined();
    expect(matchProgressPercent("0'")).toBeUndefined();
  });
});

describe('relativeKickoffLabel', () => {
  const now = Date.UTC(2026, 8, 29, 12, 0, 0);

  it('counts minutes under an hour', () => {
    expect(relativeKickoffLabel(new Date(now + 45 * 60_000).toISOString(), now)).toBe('in 45m');
  });

  it('counts hours with leftover minutes', () => {
    expect(relativeKickoffLabel(new Date(now + 2 * 3_600_000 + 15 * 60_000).toISOString(), now)).toBe('in 2h 15m');
    expect(relativeKickoffLabel(new Date(now + 3 * 3_600_000).toISOString(), now)).toBe('in 3h');
  });

  it('counts days beyond a day', () => {
    expect(relativeKickoffLabel(new Date(now + 3 * 24 * 3_600_000).toISOString(), now)).toBe('in 3d');
  });

  it('says kicking off when the moment has arrived or passed', () => {
    expect(relativeKickoffLabel(new Date(now + 20_000).toISOString(), now)).toBe('Kicking off');
    expect(relativeKickoffLabel(new Date(now - 3_600_000).toISOString(), now)).toBe('Kicking off');
  });

  it('returns undefined for missing or unusable timestamps', () => {
    expect(relativeKickoffLabel(undefined, now)).toBeUndefined();
    expect(relativeKickoffLabel('not-a-date', now)).toBeUndefined();
  });
});
