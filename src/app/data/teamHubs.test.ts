import { describe, expect, it } from 'vitest';
import { ALL_CLUB_HUBS, MORE_CLUB_HUBS, NFL_CLUB_HUBS, resolveTeamHub, teamNewsPath } from './teamHubs';

describe('club hub registry', () => {
  it('has unique slugs and unique ESPN team ids', () => {
    const slugs = ALL_CLUB_HUBS.map((h) => h.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    const ids = ALL_CLUB_HUBS.map((h) => `${h.sportPath}:${h.espnTeamId}`);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('gives every hub the fields the schedule feed and SEO pipeline need', () => {
    for (const hub of ALL_CLUB_HUBS) {
      expect(hub.sportPath, `${hub.slug} sportPath`).toBeTruthy();
      expect(hub.leagueSlug, `${hub.slug} leagueSlug`).toBeTruthy();
      expect(hub.espnTeamId, `${hub.slug} espnTeamId`).toBeTruthy();
      expect(hub.blurb.length, `${hub.slug} blurb`).toBeGreaterThan(20);
      expect(hub.keywords.length, `${hub.slug} keywords`).toBeGreaterThan(0);
      // Crests come from the ESPN logo CDN; soccer hubs use the numeric-id
      // pattern, basketball hubs use the abbreviation pattern.
      expect(hub.crest, `${hub.slug} crest`).toContain('a.espncdn.com/i/teamlogos/');
      if (hub.sportPath === 'soccer') {
        expect(hub.crest, `${hub.slug} crest id`).toContain(hub.espnTeamId);
      }
      // NFL crests are keyed by abbreviation, not by the numeric id: a hub that
      // pasted the id into the URL would 404 silently behind an empty alt.
      if (hub.sportPath === 'football') {
        expect(hub.crest, `${hub.slug} crest abbr`).toContain(
          `/nfl/500/${hub.abbr.toLowerCase()}.png`,
        );
      }
    }
  });

  it('launches every extended club indexable for search', () => {
    expect(MORE_CLUB_HUBS.length).toBeGreaterThan(0);
    for (const hub of MORE_CLUB_HUBS) {
      expect(hub.indexable, `${hub.slug} must launch indexable`).not.toBe(false);
    }
  });

  it('covers all thirty-two NFL clubs, each with a real ESPN id', () => {
    // The number is the point: a partial league is an arbitrary subset, and the
    // /nfl-scores page links into these as the league's own web.
    expect(NFL_CLUB_HUBS).toHaveLength(32);
    expect(NFL_CLUB_HUBS.map((hub) => hub.slug)).toEqual(
      expect.arrayContaining([
        'arizona-cardinals',
        'kansas-city-chiefs',
        'san-francisco-49ers',
        'washington-commanders',
      ]),
    );
    // ESPN's NFL ids are 1–34 with 31 and 32 unused; anything outside that range
    // is a typo that would 404 the schedule feed and leave the page thin.
    for (const hub of NFL_CLUB_HUBS) {
      const id = Number(hub.espnTeamId);
      expect(Number.isInteger(id), `${hub.slug} id`).toBe(true);
      expect(id, `${hub.slug} id`).toBeGreaterThan(0);
      expect(id, `${hub.slug} id`).toBeLessThanOrEqual(34);
      expect(hub.sportPath, `${hub.slug} sport`).toBe('football');
      expect(hub.leagueSlug, `${hub.slug} league`).toBe('nfl');
      expect(hub.leagueLabel, `${hub.slug} label`).toBe('NFL');
    }
    // 31 and 32 are not NFL team ids. If either appears, an id was invented.
    expect(NFL_CLUB_HUBS.map((hub) => hub.espnTeamId)).not.toEqual(
      expect.arrayContaining(['31', '32']),
    );
  });

  it('gives every NFL club a blurb that is only true of that club', () => {
    // The duplicate-cluster failure this registry already had to fix: a page
    // set that differs only by a swapped noun reads as one page to a crawler.
    const blurbs = NFL_CLUB_HUBS.map((hub) => hub.blurb);
    expect(new Set(blurbs).size).toBe(blurbs.length);
    for (const hub of NFL_CLUB_HUBS) {
      expect(hub.keywords, `${hub.slug} keywords`).toContain(hub.shortName.toLowerCase());
      expect(hub.blurb.length, `${hub.slug} blurb length`).toBeGreaterThan(90);
    }
  });

  it('links the NFL page only to clubs that exist', () => {
    // `seoPages` hard-codes the featured slugs; this is the guard that a rename
    // in the registry cannot silently empty the link block.
    const slugs = new Set(NFL_CLUB_HUBS.map((hub) => hub.slug));
    for (const featured of [
      'dallas-cowboys',
      'kansas-city-chiefs',
      'philadelphia-eagles',
      'san-francisco-49ers',
      'green-bay-packers',
      'pittsburgh-steelers',
      'buffalo-bills',
      'baltimore-ravens',
    ]) {
      expect(slugs.has(featured), `${featured} is not in NFL_CLUB_HUBS`).toBe(true);
    }
  });

  it('resolves every registered slug through the route lookup', () => {
    for (const hub of ALL_CLUB_HUBS) {
      expect(resolveTeamHub(hub.slug)?.name).toBe(hub.name);
      expect(resolveTeamHub(hub.slug.toUpperCase())?.name).toBe(hub.name);
      expect(teamNewsPath(hub.slug)).toBe(`/team/${hub.slug}`);
    }
  });

  it('covers the big European leagues fans search for', () => {
    const slugs = ALL_CLUB_HUBS.map((h) => h.slug);
    for (const expected of [
      'real-madrid',
      'barcelona',
      'bayern-munich',
      'paris-saint-germain',
      'juventus',
      'inter-milan',
      'ac-milan',
      'newcastle-united',
    ]) {
      expect(slugs, `${expected} missing from the registry`).toContain(expected);
    }
  });
});
