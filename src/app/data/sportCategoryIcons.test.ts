// The sport-chip glyphs.
//
// Two things are worth pinning: every category the app ships a fallback list for
// has a hand-picked glyph (so a new sport does not silently arrive wearing the
// trophy), and an id nobody has seen still renders something rather than an
// empty square.

import { describe, expect, it } from 'vitest';
import {
  NAV_SPORT_WITH_ICON,
  SPORT_CATEGORY_FALLBACK_ICON,
  SPORT_CATEGORY_WITH_ICON,
  navSportIcon,
  sportCategoryIcon,
} from './sportCategoryIcons';
import { SPORTSRC_FALLBACK_CATEGORIES } from '../services/sportSrcStreams';

describe('sportCategoryIcon', () => {
  it('gives every shipped category its own glyph', () => {
    for (const category of SPORTSRC_FALLBACK_CATEGORIES) {
      const icon = sportCategoryIcon(category.id);
      expect(icon, `no glyph for "${category.id}"`).not.toBe(SPORT_CATEGORY_FALLBACK_ICON);
      expect(icon.length).toBeGreaterThan(0);
    }
  });

  it('keeps the categories distinct where the sports are', () => {
    // Two different sports sharing a glyph is a bug the eye forgives once and
    // then reads as a copy-paste mistake. `other` and `afl` are different
    // sports, so they must not collide.
    const ids = SPORTSRC_FALLBACK_CATEGORIES.map((category) => category.id);
    const glyphs = ids.map(sportCategoryIcon);
    expect(new Set(glyphs).size).toBe(ids.length);
  });

  it('matches case-insensitively and ignores stray space', () => {
    expect(sportCategoryIcon('Basketball')).toBe(sportCategoryIcon('basketball'));
    expect(sportCategoryIcon(' american-football ')).toBe('🏈');
  });

  it('falls back rather than leaving a gap for an unknown category', () => {
    expect(sportCategoryIcon('kabaddi')).toBe(SPORT_CATEGORY_FALLBACK_ICON);
    expect(sportCategoryIcon('')).toBe(SPORT_CATEGORY_FALLBACK_ICON);
  });

  it('covers the sports the catalogue is known to carry', () => {
    // The ids below are the ones V1 actually answers with today.
    for (const id of [
      'football',
      'basketball',
      'american-football',
      'baseball',
      'tennis',
      'hockey',
      'cricket',
      'rugby',
      'golf',
      'motor-sports',
      'fight',
      'darts',
      'billiards',
      'afl',
    ]) {
      expect(SPORT_CATEGORY_WITH_ICON).toContain(id);
    }
  });
});

describe('navSportIcon', () => {
  it('gives every header sport a glyph, and none to "all"', () => {
    for (const key of ['soccer', 'football', 'basketball', 'baseball', 'tennis', 'hockey', 'golf', 'mma', 'motorsport']) {
      expect(navSportIcon(key), `no glyph for "${key}"`).not.toBeNull();
    }
    // "All Sports" is navigation, not a competition — it keeps its grid icon.
    expect(navSportIcon('all')).toBeNull();
    expect(NAV_SPORT_WITH_ICON).not.toContain('all');
  });

  it('does not copy the provider vocabulary, where football means soccer', () => {
    // The trap this map exists for: in V1's catalogue `football` is association
    // football, but in the app's Sport union `football` is the NFL. Reusing the
    // category map would put a soccer ball on the NFL tab.
    expect(navSportIcon('football')).toBe('🏈');
    expect(navSportIcon('soccer')).toBe('⚽');
    expect(navSportIcon('football')).not.toBe(sportCategoryIcon('football'));
    expect(sportCategoryIcon('football')).toBe('⚽');
    expect(sportCategoryIcon('american-football')).toBe('🏈');
  });

  it('returns null rather than a wrong-sport fallback for the unknown', () => {
    // A trophy on code that is not a sport would be worse than the caller
    // keeping whatever icon it already had.
    expect(navSportIcon('kabaddi')).toBeNull();
    expect(navSportIcon('')).toBeNull();
  });

  it('matches case-insensitively', () => {
    expect(navSportIcon('Basketball')).toBe('🏀');
    expect(navSportIcon(' motorsport ')).toBe('🏁');
  });
});

describe('sportCategoryIcon — SportSRC V3 catalogue ids', () => {
  it('gives every V3 sport id a glyph of its own', () => {
    // `?type=sports` on the V3 upstream (probed 2026-12-15) lists these fifteen
    // ids; six of them are not in the V1 catalogue the fallback list ships.
    const v3Ids = [
      'football',
      'basketball',
      'american-football',
      'hockey',
      'baseball',
      'tennis',
      'rugby',
      'cricket',
      'golf',
      'motor-sports',
      'fight',
      'darts',
      'billiards',
      'afl',
      'boxing',
      'volleyball',
      'handball',
      'badminton',
      'cycling',
      'aussie-rules',
      'motorsport',
    ];
    for (const id of v3Ids) {
      expect(sportCategoryIcon(id), `no glyph for "${id}"`).not.toBe(SPORT_CATEGORY_FALLBACK_ICON);
    }
    // Aliases the two APIs spell differently resolve to the same glyph.
    expect(sportCategoryIcon('motorsport')).toBe(sportCategoryIcon('motor-sports'));
  });
});
