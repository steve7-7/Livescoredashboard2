import { describe, expect, it } from 'vitest';

import { ALL_CLUB_HUBS, teamNewsPath } from '../app/data/teamHubs';
import { SEO_PAGE_DEFINITIONS } from './seoPages';
// `?raw` reads the route table as text, the same way seo.test.ts checks the
// sitemap against it: this suite must not pull the router into the test graph.
import routesSource from '../app/routes.tsx?raw';

/**
 * Internal link graph of the prerendered documents.
 *
 * This file exists because of a specific, measured failure. Before the club
 * index existed, every one of the thirty `/team/*` pages had **zero** inbound
 * internal links: nothing on the site pointed at them, and they were reachable
 * only from `sitemap.xml`. Google discovered them and then parked them in
 * "Discovered – currently not indexed", which is what an orphan in the crawl
 * graph looks like from the outside.
 *
 * Nothing else in the suite could have caught that. Every page was individually
 * correct — right title, right canonical, 200, indexable, in the sitemap. The
 * defect only exists in the *edges between* pages, so the assertions below are
 * about edges.
 *
 * The graph is built from `SEO_PAGE_DEFINITIONS`, which is exactly what the
 * Vite prerender walks to emit every document, so this describes the HTML
 * Google receives rather than the hydrated app.
 */

/** path → the internal paths its prerendered document links to. */
const OUTBOUND: Record<string, string[]> = Object.fromEntries(
  Object.entries(SEO_PAGE_DEFINITIONS).map(([path, definition]) => [
    path,
    definition.links.map((link) => link.href.split('#')[0]),
  ]),
);

/** path → the pages whose prerendered document links to it. */
function buildInbound(): Record<string, string[]> {
  const inbound: Record<string, string[]> = {};
  for (const [from, targets] of Object.entries(OUTBOUND)) {
    for (const target of new Set(targets)) {
      if (!OUTBOUND[target]) continue;
      if (target === from) continue;
      (inbound[target] ??= []).push(from);
    }
  }
  return inbound;
}

const INBOUND = buildInbound();

const INDEXABLE_CLUBS = ALL_CLUB_HUBS.filter((hub) => hub.indexable !== false);
const CLUB_PATHS = INDEXABLE_CLUBS.map((hub) => teamNewsPath(hub.slug));

describe('club pages are not orphans', () => {
  it('every indexable club page has at least one inbound internal link', () => {
    const orphans = CLUB_PATHS.filter((path) => (INBOUND[path] ?? []).length === 0);
    // Reported as a list, not a count, so a failure names the pages.
    expect(orphans, `club pages with no inbound internal link: ${orphans.join(', ')}`).toEqual([]);
  });

  it('every club page has several inbound links, not just the one from the index', () => {
    // One link from /teams would technically fix the orphan, but a page only
    // reachable through a single edge stays low priority. The floor of three is
    // one hop from the index plus the two peers in the smallest covered league;
    // measured today the range is 3–10, median 6, against zero before.
    const barelyLinked = CLUB_PATHS.filter((path) => (INBOUND[path] ?? []).length < 3);
    expect(
      barelyLinked,
      `club pages with fewer than three inbound links: ${barelyLinked.join(', ')}`,
    ).toEqual([]);
  });

  it('the club index links to every indexable club and nothing gated', () => {
    const targets = OUTBOUND['/teams'];
    expect(targets, '/teams is missing from SEO_PAGE_DEFINITIONS').toBeTruthy();

    for (const hub of INDEXABLE_CLUBS) {
      expect(targets, `/teams does not link to ${hub.slug}`).toContain(teamNewsPath(hub.slug));
    }

    for (const hub of ALL_CLUB_HUBS.filter((entry) => entry.indexable === false)) {
      expect(targets, `/teams links to the gated club ${hub.slug}`).not.toContain(
        teamNewsPath(hub.slug),
      );
    }
  });

  it('spreads sibling links instead of piling them onto the first clubs', () => {
    // The naive "link to the first five clubs" would leave the last ten clubs
    // in a league with no league-peer links at all. Rotation is what makes the
    // coverage even, so this pins the property rather than the implementation.
    const leagueOf = (path: string) =>
      INDEXABLE_CLUBS.find((hub) => teamNewsPath(hub.slug) === path)?.leagueSlug;

    const eng = CLUB_PATHS.filter((path) => leagueOf(path) === 'eng.1');
    expect(eng.length).toBeGreaterThan(6);

    for (const path of eng) {
      const fromLeaguePeers = (INBOUND[path] ?? []).filter(
        (source) => source.startsWith('/team/') && leagueOf(source) === 'eng.1',
      );
      expect(fromLeaguePeers.length, `${path} has no Premier League sibling linking to it`).toBeGreaterThan(0);
    }
  });

  it('the club index itself is reachable from the rest of the site', () => {
    const sources = INBOUND['/teams'] ?? [];
    // It gets there through the shared link block, so any page using it counts.
    expect(sources.length, '/teams has no inbound links').toBeGreaterThan(5);
    expect(sources).not.toContain('/teams');
  });

  it('club pages link back out to the index and to football-wide hubs', () => {
    for (const path of CLUB_PATHS) {
      expect(OUTBOUND[path], `${path} lost its link to the club index`).toContain('/teams');
      expect(OUTBOUND[path], `${path} lost its link to the match center`).toContain('/matches');
    }
  });
});

describe('no page in the graph is a dead end', () => {
  it('every prerendered page links somewhere', () => {
    const deadEnds = Object.entries(OUTBOUND)
      .filter(([, targets]) => targets.length === 0)
      .map(([path]) => path);
    expect(deadEnds, `pages with no outbound internal links: ${deadEnds.join(', ')}`).toEqual([]);
  });

  it('every outbound internal link resolves to a real route', () => {
    // A link to a path with no definition and no route is a soft 404 — the
    // catch-all serves the SPA shell with a 200 and the homepage canonical.
    // Prerendered pages satisfy this directly; dynamic routes (`/sport/:sport`)
    // are real but are not prerendered, so routes.tsx is the authority for them.
    const declared = [...routesSource.matchAll(/path:\s*"([^"]+)"/g)].map((match) =>
      match[1] === '/' ? '/' : `/${match[1]}`,
    );
    const dynamicPrefixes = declared
      .filter((path) => path.includes('/:'))
      .map((path) => path.slice(0, path.indexOf('/:')) + '/');
    const resolves = (target: string) =>
      Boolean(OUTBOUND[target]) ||
      declared.includes(target) ||
      dynamicPrefixes.some((prefix) => target.startsWith(prefix));

    const dangling: string[] = [];
    for (const [from, targets] of Object.entries(OUTBOUND)) {
      for (const target of targets) {
        if (!target.startsWith('/')) continue;
        if (resolves(target)) continue;
        dangling.push(`${from} → ${target}`);
      }
    }
    expect(dangling, `links to paths that are neither prerendered nor routed: ${dangling.join(', ')}`).toEqual([]);
  });
});
