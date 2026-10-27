// The sport-chip glyphs.
//
// Two things are worth pinning: every category the app ships a fallback list for
// has a hand-picked glyph (so a new sport does not silently arrive wearing the
// trophy), and an id nobody has seen still renders something rather than an
// empty square.

import { describe, expect, it } from 'vitest';
import {
  SPORT_CATEGORY_FALLBACK_ICON,
  SPORT_CATEGORY_WITH_ICON,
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
