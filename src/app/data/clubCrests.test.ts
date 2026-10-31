import { describe, expect, it } from 'vitest';
import { ALL_CLUB_HUBS } from './teamHubs';
import { CLUB_CREST_CODES, crestUrl } from './clubCrests';

// `clubCrests.ts` is a compact copy of the crests in `teamHubs.ts`: the crest
// layer runs on every card, so it lives in the entry chunk, and importing the
// hubs there cost 25 kB of blurbs. These tests are the contract that keeps the
// copy honest — add a club to the registry and this suite tells you to add it
// here too, and no count (63 hubs) or url can silently drift.

const key = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Every crest the hub registry knows, with the names it is looked up by. */
function expected(): Map<string, string> {
  const map = new Map<string, string>();
  for (const hub of ALL_CLUB_HUBS) {
    for (const name of [hub.name, hub.shortName, hub.abbr]) {
      const k = key(name);
      if (k && !map.has(k)) map.set(k, hub.crest);
    }
  }
  return map;
}

describe('clubCrests', () => {
  it('maps every way a hub club is named to that club crest', () => {
    const missing: string[] = [];
    const wrong: string[] = [];
    for (const [k, url] of expected()) {
      const resolved = crestUrl(CLUB_CREST_CODES[k]);
      if (!resolved) missing.push(k);
      else if (resolved !== url) wrong.push(`${k}: ${resolved} !== ${url}`);
    }
    expect(missing).toEqual([]);
    expect(wrong).toEqual([]);
  });

  it('holds no key or crest that the hub registry does not know', () => {
    // Stray rows would mean a club was renamed in `teamHubs.ts` and left behind
    // here, quietly keeping a stale url alive.
    const known = new Set(expected().keys());
    const knownUrls = new Set(ALL_CLUB_HUBS.map((hub) => hub.crest));

    const strayKeys = Object.keys(CLUB_CREST_CODES).filter((k) => !known.has(k));
    const strayUrls = Object.values(CLUB_CREST_CODES)
      .map(crestUrl)
      .filter((url) => !url || !knownUrls.has(url));

    expect(strayKeys).toEqual([]);
    expect(strayUrls).toEqual([]);
  });

  it('covers every hub club under its full name', () => {
    for (const hub of ALL_CLUB_HUBS) {
      expect(crestUrl(CLUB_CREST_CODES[key(hub.name)])).toBe(hub.crest);
    }
    expect(ALL_CLUB_HUBS.length).toBeGreaterThan(50);
  });

  it('expands the sport letters to the right CDN folder', () => {
    expect(crestUrl('s359')).toBe('https://a.espncdn.com/i/teamlogos/soccer/500/359.png');
    expect(crestUrl('blal')).toBe('https://a.espncdn.com/i/teamlogos/nba/500/lal.png');
    expect(crestUrl('fkc')).toBe('https://a.espncdn.com/i/teamlogos/nfl/500/kc.png');
  });

  it('returns undefined for an unknown sport letter or junk code', () => {
    expect(crestUrl('x359')).toBeUndefined();
    expect(crestUrl('s')).toBeUndefined();
    expect(crestUrl('s../etc')).toBeUndefined();
    expect(crestUrl('')).toBeUndefined();
    expect(crestUrl(null)).toBeUndefined();
  });
});
