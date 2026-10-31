import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  bestCrestFor,
  cachedCrest,
  clearCrestMemory,
  crestKey,
  isCrestUrl,
  isPlaceholderCrest,
  pickCrest,
  rememberCrest,
  staticCrest,
} from './teamCrest';

/**
 * Crest resolution and memory.
 *
 * Two defects are pinned here, both of which showed as "the crests are
 * unstable":
 *
 *   1. Reading `logos[0]` gave the same club a different file on every ESPN
 *      feed (the scoreboard, the teams directory and the summary order the
 *      variants differently). `pickCrest` must therefore be order-independent.
 *   2. A failed ESPN pass dropped every crest to initials, and the failure was
 *      then cached for the session. The memory below is what keeps a crest on
 *      screen through an outage.
 */

const ARSENAL = 'https://a.espncdn.com/i/teamlogos/soccer/500/359.png';

beforeEach(() => {
  clearCrestMemory();
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  clearCrestMemory();
});

describe('placeholder detection', () => {
  it('separates a real crest from a remote-initials placeholder', () => {
    expect(isCrestUrl(ARSENAL)).toBe(true);
    expect(isCrestUrl('//a.espncdn.com/i/teamlogos/soccer/500/359.png')).toBe(true);
    expect(isCrestUrl('https://ui-avatars.com/api/?name=Arsenal')).toBe(false);
    expect(isCrestUrl('')).toBe(false);
    expect(isCrestUrl(undefined)).toBe(false);
    expect(isCrestUrl('not-a-url')).toBe(false);

    expect(isPlaceholderCrest('https://ui-avatars.com/api/?name=Arsenal')).toBe(true);
    expect(isPlaceholderCrest(ARSENAL)).toBe(false);
  });

  it('normalizes club names to one key', () => {
    expect(crestKey('Manchester United')).toBe('manchesterunited');
    expect(crestKey('man united')).toBe('manunited');
    expect(crestKey('  ')).toBe('');
    expect(crestKey(undefined)).toBe('');
  });
});

describe('pickCrest', () => {
  /**
   * The three orders ESPN actually returns for one club, plus the `dark`
   * variant the scoreboard carries. Every order must resolve to the same url.
   */
  const full = [
    { href: ARSENAL, rel: ['full', 'default'], width: 500, height: 500 },
    { href: 'https://a.espncdn.com/i/teamlogos/soccer/500-dark/359.png', rel: ['full', 'dark'], width: 500, height: 500 },
    { href: 'https://a.espncdn.com/i/teamlogos/soccer/500/359.png', rel: ['full'], width: 500, height: 500 },
  ];

  it('picks the same crest regardless of payload order', () => {
    expect(pickCrest(full)).toBe(ARSENAL);
    expect(pickCrest([...full].reverse())).toBe(ARSENAL);
    expect(pickCrest([full[2], full[0], full[1]])).toBe(ARSENAL);
  });

  it('keeps a dark-only variant out of the canonical slot', () => {
    const darkFirst = [
      { href: 'https://a.espncdn.com/i/teamlogos/soccer/500-dark/359.png', rel: ['default', 'dark'], width: 500 },
      { href: ARSENAL, rel: ['default'], width: 500 },
    ];
    expect(pickCrest(darkFirst)).toBe(ARSENAL);
    // With nothing else to choose, a dark crest still beats no crest.
    expect(pickCrest([darkFirst[0]])).toBe('https://a.espncdn.com/i/teamlogos/soccer/500-dark/359.png');
  });

  it('prefers the widest source among equivalent variants', () => {
    const sizes = [
      { href: 'https://a.espncdn.com/i/teamlogos/soccer/500/359.png', rel: ['default'], width: 500 },
      { href: 'https://a.espncdn.com/i/teamlogos/soccer/500/359-small.png', rel: ['default'], width: 32 },
    ];
    expect(pickCrest(sizes)).toBe('https://a.espncdn.com/i/teamlogos/soccer/500/359.png');
    expect(pickCrest([...sizes].reverse())).toBe('https://a.espncdn.com/i/teamlogos/soccer/500/359.png');
  });

  it('upgrades http and protocol-relative urls to https', () => {
    expect(pickCrest([{ href: 'http://a.espncdn.com/i/teamlogos/soccer/500/359.png' }])).toBe(ARSENAL);
    expect(pickCrest([{ href: '//a.espncdn.com/i/teamlogos/soccer/500/359.png' }])).toBe(ARSENAL);
  });

  it('falls back to team.logo only when the array yields nothing', () => {
    expect(pickCrest(undefined, ARSENAL)).toBe(ARSENAL);
    expect(pickCrest([], 'http://a.espncdn.com/i/teamlogos/soccer/500/359.png')).toBe(ARSENAL);
    expect(pickCrest([{ rel: ['default'] }], ARSENAL)).toBe(ARSENAL);
    expect(pickCrest(undefined, undefined)).toBeUndefined();
  });
});

describe('crest memory', () => {
  it('remembers a resolved crest and serves it back by name', () => {
    rememberCrest('Arsenal', ARSENAL);
    expect(cachedCrest('Arsenal')).toBe(ARSENAL);
    // Same club, provider spelling.
    expect(cachedCrest('arsenal')).toBe(ARSENAL);
    expect(cachedCrest('Chelsea')).toBeUndefined();
  });

  it('refuses to remember a placeholder', () => {
    // Remembering initials would make them permanent — the exact failure this
    // module exists to prevent.
    rememberCrest('Arsenal', 'https://ui-avatars.com/api/?name=Arsenal');
    expect(cachedCrest('Arsenal')).toBeUndefined();
    expect(localStorage.getItem('scorehub.crest.v1')).toBeNull();
  });

  it('expires an entry after a week', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-01T00:00:00Z'));
    rememberCrest('Arsenal', ARSENAL);
    expect(cachedCrest('Arsenal')).toBe(ARSENAL);

    vi.setSystemTime(new Date('2026-11-07T23:00:00Z'));
    expect(cachedCrest('Arsenal')).toBe(ARSENAL);

    vi.setSystemTime(new Date('2026-11-09T00:00:00Z'));
    expect(cachedCrest('Arsenal')).toBeUndefined();
  });

  it('survives a corrupt store rather than throwing', () => {
    localStorage.setItem('scorehub.crest.v1', '{not json');
    expect(cachedCrest('Arsenal')).toBeUndefined();
    rememberCrest('Arsenal', ARSENAL);
    expect(cachedCrest('Arsenal')).toBe(ARSENAL);
  });

  it('ignores junk entries on read', () => {
    localStorage.setItem(
      'scorehub.crest.v1',
      JSON.stringify({
        arsenal: { url: 'https://ui-avatars.com/api/?name=Arsenal', ts: Date.now() },
        chelsea: { url: 'https://a.espncdn.com/i/teamlogos/soccer/500/363.png', ts: 'yesterday' },
      }),
    );
    expect(cachedCrest('Arsenal')).toBeUndefined();
    expect(cachedCrest('Chelsea')).toBeUndefined();
  });
});

describe('staticCrest', () => {
  it('knows the big clubs without asking ESPN', () => {
    expect(staticCrest('Arsenal')).toMatch(/a\.espncdn\.com/);
    expect(staticCrest('Liverpool')).toMatch(/a\.espncdn\.com/);
    expect(staticCrest('No Such Club FC')).toBeUndefined();
  });
});

describe('bestCrestFor', () => {
  it('prefers a fresh crest over everything else', () => {
    rememberCrest('Arsenal', 'https://a.espncdn.com/i/teamlogos/soccer/500/359-old.png');
    expect(bestCrestFor('Arsenal', ARSENAL)).toBe(ARSENAL);
  });

  it('falls back to the remembered crest when the fresh one is gone', () => {
    rememberCrest('Arsenal', ARSENAL);
    // This is the ESPN-outage case: the pass resolved nothing and the provider
    // only offers its initials placeholder.
    expect(bestCrestFor('Arsenal', undefined, 'https://ui-avatars.com/api/?name=Arsenal')).toBe(ARSENAL);
  });

  it('falls back to the static registry for a club it knows', () => {
    const known = staticCrest('Arsenal');
    expect(bestCrestFor('Arsenal', 'https://ui-avatars.com/api/?name=Arsenal')).toBe(known);
  });

  it('still returns a placeholder rather than nothing when that is all there is', () => {
    const placeholder = 'https://ui-avatars.com/api/?name=Unknown+FC';
    expect(bestCrestFor('Unknown FC', placeholder)).toBe(placeholder);
    expect(bestCrestFor('Unknown FC')).toBeUndefined();
  });
});
