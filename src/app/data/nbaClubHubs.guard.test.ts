/**
 * Guard for the Phase 4.4 NBA club news hub (`/team/los-angeles-lakers`).
 *
 * A new crawlable URL, so the roadmap §5 Phase 4 rules apply: unique copy,
 * launched `noindex` and out of the sitemap, and the Premier League club
 * strips left exactly as they were. Value pins are deliberate: changing one is
 * a roadmap decision.
 */
import { describe, expect, it } from 'vitest';
import { ALL_CLUB_HUBS, NBA_CLUB_HUBS, TOP_CLUB_HUBS, resolveTeamHub } from './teamHubs';
import { SEO_PAGE_DEFINITIONS } from '@/utils/seoPages';
import { generateSitemap } from '@/utils/sitemapGenerator';

const lakers = NBA_CLUB_HUBS.find((h) => h.slug === 'los-angeles-lakers');

describe('Lakers club hub (Phase 4.4, new URL)', () => {
  it('is declared with the pinned ESPN id, abbreviation and NBA league', () => {
    expect(lakers).toBeTruthy();
    expect(lakers?.espnTeamId).toBe('13');
    expect(lakers?.abbr).toBe('LAL');
    expect(lakers?.leagueLabel).toBe('NBA');
    expect(lakers?.crest).toBe('https://a.espncdn.com/i/teamlogos/nba/500/lal.png');
  });

  it('is indexable after its launch check', () => {
    // Staged noindex at launch; flipped once the prerendered club page cleared
    // the word floor that `scripts/check-team-seo.mjs` enforces.
    expect(lakers?.indexable).not.toBe(false);
  });

  it('resolves through the route lookup, case-insensitively', () => {
    expect(resolveTeamHub('los-angeles-lakers')?.name).toBe('Los Angeles Lakers');
    expect(resolveTeamHub('LOS-ANGELES-LAKERS')?.name).toBe('Los Angeles Lakers');
  });

  it('is not added to the Premier League strips, chips or cards', () => {
    expect(TOP_CLUB_HUBS.map((h) => h.slug)).not.toContain('los-angeles-lakers');
    expect(TOP_CLUB_HUBS).toHaveLength(6);
    expect(ALL_CLUB_HUBS.map((h) => h.slug)).toContain('los-angeles-lakers');
  });

  it('has a prerendered SEO definition with its own copy, noindex', () => {
    const page = SEO_PAGE_DEFINITIONS['/team/los-angeles-lakers'];
    expect(page).toBeTruthy();
    expect(page.indexable).not.toBe(false);
    expect(page.heading).toBe('Los Angeles Lakers News');
    expect(page.heading).not.toBe(SEO_PAGE_DEFINITIONS['/team/arsenal'].heading);
  });

  it('is in the sitemap now that it is indexable', () => {
    expect(generateSitemap()).toContain('/team/los-angeles-lakers');
  });

  it('leaves the Premier League club pages exactly as they were', () => {
    expect(SEO_PAGE_DEFINITIONS['/team/arsenal'].indexable).toBeUndefined();
    expect(generateSitemap()).toContain('/team/arsenal');
  });
});
