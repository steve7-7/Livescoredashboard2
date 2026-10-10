import { describe, expect, it } from 'vitest';
import { ALL_CLUB_HUBS, MORE_CLUB_HUBS, resolveTeamHub, teamNewsPath } from './teamHubs';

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
    }
  });

  it('launches every extended club indexable for search', () => {
    expect(MORE_CLUB_HUBS.length).toBeGreaterThan(0);
    for (const hub of MORE_CLUB_HUBS) {
      expect(hub.indexable, `${hub.slug} must launch indexable`).not.toBe(false);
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
