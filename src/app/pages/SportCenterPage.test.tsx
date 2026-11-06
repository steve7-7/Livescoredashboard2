/// <reference types="node" />
// Node types, for this file only. The app tsconfig deliberately ships
// without them so browser code cannot reach for `fs`; the stylesheet
// assertions below need the file as text, which Vite's CSS pipeline does
// not hand to tests.
/**
 * The two sport-centre layouts imported from `src/nba-nfl`.
 *
 * They are third-party-ish pages: written standalone, with their own
 * stylesheet, their own theme and their own demonstration data. The rules this
 * file pins are the ones that keep them from being a second app inside this
 * one:
 *
 *   1. they render, with their own copy and their own panels;
 *   2. they keep saying their scores are demonstrations — the label is the
 *      whole licence for shipping sample rows;
 *   3. they never take over the document: one `<main>`, and no theme/global
 *      selectors leaking into the rest of the site;
 *   4. they are mounted `noindex`, because a demo scoreline is not a result.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

import { readFileSync } from 'node:fs';

vi.mock('@/app/components/sports/SportCenterNews',()=>({SportCenterNews:()=>null}));
vi.mock('@/app/hooks/useSportCenterData', () => ({ useSportCenterData: () => ({ props: null, source: 'demo', loading: false }) }));

import { SportCenterPage, SPORT_CENTER_PAGES } from './SportCenterPage';
import { seoMetaData } from '@/utils/seoMeta';
import routesSource from '@/app/routes.tsx?raw';
import appLayoutSource from '@/app/components/sports/AppLayout.tsx?raw';

/* Read as text: Vite's CSS pipeline hands tests an empty module, so `?raw`
   cannot see a stylesheet. Paths are relative to the repo root, which is where
   `vitest` is run from — and no `process`/node globals are referenced, so the
   app's tsconfig (which has no node types) still typechecks this file. */
const stylesSource = readFileSync('src/nba-nfl/styles.css', 'utf8');
/** The pages themselves, to pin what was and was not edited. */
const basketballSource = readFileSync('src/nba-nfl/BasketballPage.jsx', 'utf8');
const nflSource = readFileSync('src/nba-nfl/NFLPage.jsx', 'utf8');
const sharedSource = readFileSync('src/nba-nfl/Shared.jsx', 'utf8');

afterEach(cleanup);

describe('basketball centre', () => {
  it('renders its own heading, panels and disclaimer', () => {
    render(<SportCenterPage sport="basketball" />);

    expect(screen.getByRole('heading', { level: 1, name: 'Basketball Center' })).toBeTruthy();
    expect(screen.getByText('Global basketball')).toBeTruthy();
    expect(screen.getByText('Basketball scores & fixtures')).toBeTruthy();
    expect(screen.getByText('League standings')).toBeTruthy();
    expect(screen.getByText('Player statistics leaders')).toBeTruthy();
    // The label that makes sample rows publishable.
    expect(screen.getByText(/Scores shown are demonstration data/i)).toBeTruthy();
    expect(screen.getByText(/Demo data · connect API for live updates/i)).toBeTruthy();
  });

  it('filters the board down to final games, leaving the rest of the page alone', () => {
    render(<SportCenterPage sport="basketball" />);

    /** The board's own cards — the standings table sits outside them. */
    const cards = () => screen.getByText('Basketball scores & fixtures').closest('.sh-panel')!
      .querySelectorAll('.sh-game');

    expect(cards()).toHaveLength(6);
    fireEvent.click(screen.getByRole('button', { name: 'FINAL' }));

    // Two sample games are final: Las Vegas/New York and Sydney/Melbourne.
    expect(cards()).toHaveLength(2);
    expect(within(screen.getByText('Basketball scores & fixtures').closest('.sh-panel') as HTMLElement)
      .getByText('Las Vegas Aces')).toBeTruthy();
    // The standings table below is not a filter target and keeps its rows.
    expect(screen.getAllByText(/Boston Celtics/).length).toBeGreaterThan(0);
  });

  it('shows an honest empty state rather than resurrecting rows', () => {
    render(<SportCenterPage sport="basketball" />);

    fireEvent.change(screen.getByLabelText('Search teams or competitions'), {
      target: { value: 'zzzz-no-such-team' },
    });
    expect(screen.getByText(/No matches match these filters/i)).toBeTruthy();
  });
});

describe('NFL centre', () => {
  it('renders its own heading, structure panel and disclaimer', () => {
    render(<SportCenterPage sport="nfl" />);

    expect(screen.getByRole('heading', { level: 1, name: 'NFL Center' })).toBeTruthy();
    expect(screen.getByText('NFL scores & fixtures')).toBeTruthy();
    expect(screen.getByText('Conference & division standings')).toBeTruthy();
    expect(screen.getByText(/Scores shown are demonstration data/i)).toBeTruthy();
    // The division structure the page spells out, and the note that the
    // playoffs are a stage of the NFL rather than a separate league.
    expect(screen.getByText(/not separate professional leagues/i)).toBeTruthy();
  });

  it('filters the board by conference', () => {
    render(<SportCenterPage sport="nfl" />);

    const board = () => screen.getByText('NFL scores & fixtures').closest('.sh-panel') as HTMLElement;
    expect(board().querySelectorAll('.sh-game')).toHaveLength(4);

    fireEvent.change(screen.getByLabelText('Filter conference'), { target: { value: 'NFC' } });

    // The two NFC fixtures stay; the AFC ones leave the board.
    expect(board().querySelectorAll('.sh-game')).toHaveLength(2);
    expect(within(board()).getByText('San Francisco 49ers')).toBeTruthy();
    expect(within(board()).getByText('Detroit Lions')).toBeTruthy();
    expect(within(board()).queryByText('Kansas City Chiefs')).toBeNull();
  });
});

describe('the dashboard', () => {
  it('lays the page out as a rail, a live centre column and a player rail', () => {
    render(<SportCenterPage sport="basketball" />);

    // Three zones, as in the reference: leagues, the live centre, players.
    const dash = document.querySelector('.sh-dash')!;
    expect(dash).toBeTruthy();
    expect(dash.querySelector('.sh-rail')).toBeTruthy();
    expect(dash.querySelector('.sh-dash-main .sh-spot')).toBeTruthy();
    expect(dash.querySelector('.sh-players-col .sh-pcard')).toBeTruthy();

    // The rail lists every competition the page knows about, then the
    // countries (minus the "All countries" pseudo-row the filter bar owns).
    const lists = document.querySelectorAll('.sh-rail-list');
    expect(lists[0].querySelectorAll('.sh-rail-row')).toHaveLength(10);
    expect(lists[1].querySelectorAll('.sh-rail-row')).toHaveLength(9);
    // Three score cards for the day, and three player cards before "View all".
    expect(document.querySelectorAll('.sh-scards .sh-scard')).toHaveLength(3);
    expect(document.querySelectorAll('.sh-pcards .sh-pcard')).toHaveLength(3);
  });

  it('shows the live match in the spotlight, with its progress', () => {
    render(<SportCenterPage sport="basketball" />);

    const spot = document.querySelector('.sh-spot') as HTMLElement;
    expect(within(spot).getByText('Boston Celtics')).toBeTruthy();
    expect(within(spot).getByText('New York Knicks')).toBeTruthy();
    expect(within(spot).getByText('Live')).toBeTruthy();
    expect(within(spot).getByText('Q3 · 04:32')).toBeTruthy();
    // Progress is derived from the clock, not decoration: Q3, 04:32 left of 10.
    const fill = spot.querySelector('.sh-spot-track i') as HTMLElement;
    expect(fill.style.width).toBe('64%');
  });

  it('lets the league rail drive the same filter the board uses', () => {
    render(<SportCenterPage sport="basketball" />);

    const board = () => screen.getByText('Basketball scores & fixtures').closest('.sh-panel') as HTMLElement;
    expect(board().querySelectorAll('.sh-game')).toHaveLength(6);

    fireEvent.click(screen.getByRole('button', { name: 'NBA' }));

    // One demonstration game is NBA, and the board's own select follows the rail.
    expect(board().querySelectorAll('.sh-game')).toHaveLength(1);
    expect((screen.getByLabelText('Filter competition') as HTMLSelectElement).value).toBe('nba');

    fireEvent.click(screen.getByRole('button', { name: 'NBA' }));
    expect(board().querySelectorAll('.sh-game')).toHaveLength(6);
  });

  it('offers ten matchdays, marks today, and says when a day has no sample fixtures', () => {
    render(<SportCenterPage sport="basketball" />);

    const group = screen.getByRole('group', { name: 'Matchday' });
    const days = within(group).getAllByRole('button');
    expect(days).toHaveLength(10);
    expect(days.filter((day) => day.getAttribute('aria-pressed') === 'true')).toHaveLength(1);

    // The sample set is today's; another matchday is honestly empty.
    fireEvent.click(days[0]);
    expect(screen.getByText(/No demonstration fixtures on/i)).toBeTruthy();
    expect(document.querySelectorAll('.sh-scards .sh-scard')).toHaveLength(0);
  });

  it('gives each player card four labelled facts, and "View all" widens the list', () => {
    render(<SportCenterPage sport="basketball" />);

    const first = document.querySelector('.sh-pcard') as HTMLElement;
    const labels = [...first.querySelectorAll('dt')].map((dt) => dt.textContent);
    expect(labels).toEqual(['Rank', 'Avg', 'Unit', 'Team']);
    // The unit appears twice on the card: the rating chip and the strip.
    expect(within(first).getAllByText('PPG')).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: 'View all' }));
    expect(document.querySelectorAll('.sh-pcard')).toHaveLength(4);
    expect(screen.getByRole('button', { name: 'Show less' })).toBeTruthy();
  });

  it('builds the same dashboard for the NFL centre', () => {
    render(<SportCenterPage sport="nfl" />);

    expect(document.querySelectorAll('.sh-scards .sh-scard')).toHaveLength(3);
    expect(document.querySelectorAll('.sh-pcards .sh-pcard')).toHaveLength(3);
    const spot = document.querySelector('.sh-spot') as HTMLElement;
    expect(within(spot).getByText('Kansas City Chiefs')).toBeTruthy();
    // NFL quarters are fifteen minutes, so the same clock reads differently.
    const fill = spot.querySelector('.sh-spot-track i') as HTMLElement;
    expect(fill.style.width).toBe('61%');
  });
});

describe('how the pages are mounted', () => {
  it('renders one main landmark, not two', () => {
    // `AppLayout` already owns `<main id="main-content">`; the pages shipped
    // with their own. A second one is a duplicate landmark for every screen
    // reader and invalid nesting for every parser.
    render(<SportCenterPage sport="basketball" />);
    expect(document.querySelectorAll('main')).toHaveLength(0);
    expect(document.querySelector('.sh-page')).toBeTruthy();
  });

  it('scopes its theme instead of restyling the app', () => {
    // Every global selector the standalone stylesheet used is now under
    // `.sh-root`. These four are the ones that would repaint the whole site.
    expect(stylesSource).toMatch(/^\.sh-root \{/m);
    expect(stylesSource).toMatch(/\.sh-root \*,\s*\.sh-root \*::before/);
    expect(stylesSource).not.toMatch(/^body \{/m);
    expect(stylesSource).not.toMatch(/^:root \{/m);
  });

  it('takes its colours from the app’s tokens, not from a palette of its own', () => {
    // The design shipped with a private palette (#080d14 canvas, #35d07f green,
    // #223044 lines). The rule now is that there is not one colour literal in
    // the stylesheet: every one resolves from `theme.css`, so the page and the
    // header above it cannot drift apart again.
    const code = stylesSource.replace(/\/\*[\s\S]*?\*\//g, '');
    const hexes = [...code.matchAll(/#[0-9a-f]{3,8}\b/gi)].map((m) => m[0]);
    expect(hexes, `raw colour literals in styles.css: ${hexes.join(', ')}`).toEqual([]);
    expect(code).not.toMatch(/\brgba?\(/);

    for (const token of [
      '--color-card',
      '--color-surface-raised',
      '--color-border',
      '--color-accent',
      '--color-accent-success',
      '--color-destructive',
      '--color-muted-foreground',
      '--font-display',
      '--font-sans',
      '--font-mono',
    ]) {
      expect(stylesSource, `styles.css does not use ${token}`).toContain(token);
    }
  });

  it('uses the app’s typefaces, so it sets like the header', () => {
    // The imported design asked for DM Sans + Space Grotesk and shipped them
    // from npm. Two more families were a second typographic system inside one
    // product, so the pages now ride the app's pairing: Oswald for display,
    // Geist for body, Geist Mono for every figure — the same faces as the
    // header, the score boards and the match centre.
    const code = stylesSource.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(code).not.toMatch(/DM Sans/i);
    expect(code).not.toMatch(/Space Grotesk/i);
    expect(code).not.toMatch(/@fontsource/);
    expect(code).not.toMatch(/googleapis/);

    // The page's own figures keep tabular alignment, like every other score.
    expect(stylesSource).toMatch(/\.sh-score[\s\S]*?font-variant-numeric:\s*tabular-nums/);
  });

  it('adds no second brand header inside the page', () => {
    // The layout supplies the header. The standalone design drew its own —
    // logo, "LIVE SPORTS", a live indicator — directly beneath the real one,
    // which is the clearest sign these pages were a different app.
    // No export of it, and no page renders one. (The comment in Shared.jsx
    // names it on purpose, to say it is gone.)
    expect(sharedSource).not.toMatch(/export function BrandHeader/);
    expect(basketballSource).not.toContain('<BrandHeader');
    expect(nflSource).not.toContain('<BrandHeader');
    expect(basketballSource).not.toContain('BrandHeader');
    expect(nflSource).not.toContain('BrandHeader');
    expect(basketballSource).not.toMatch(/Score<span/);
    expect(nflSource).not.toMatch(/Score<span/);
  });

  it('states which centre you are on, beside the H1', () => {
    render(<SportCenterPage sport="basketball" />);
    expect(screen.getByText('BASKETBALL CENTER')).toBeTruthy();
    cleanup();
    render(<SportCenterPage sport="nfl" />);
    expect(screen.getByText('NFL CENTER')).toBeTruthy();
  });

  it('routes the public centre URLs to the shared hub, lazily', () => {
    expect(routesSource).toContain('path: "basketball-center"');
    expect(routesSource).toContain('path: "nfl-center"');
    expect(routesSource).toMatch(/path: "basketball-center",\s*element: <LazyPage><SportHub sport="basketball" screen="live" \/>/);
    expect(routesSource).toMatch(/path: "nfl-center",\s*element: <LazyPage><SportHub sport="football" screen="live" \/>/);
    expect(routesSource).not.toMatch(/import SportsLandingPage/);
  });

  it('registers a head for each route, and keeps them out of the index', () => {
    for (const { metaKey, path } of Object.values(SPORT_CENTER_PAGES)) {
      const meta = seoMetaData[metaKey];
      expect(meta, `${metaKey} missing from seoMetaData`).toBeTruthy();
      expect(meta.canonicalUrl?.endsWith(path)).toBe(true);
      expect(meta.robots).toBe('noindex, follow');
      // Without a PATH_META entry the layout writes the homepage's head here.
      expect(appLayoutSource).toContain(`'${path}': '${metaKey}'`);
    }
  });

  it('leaves the production landing pages exactly where they were', () => {
    // These are additions, not a replacement: /nba-scores and /nfl-scores keep
    // their own routes, heads and guard tests.
    expect(routesSource).toMatch(/path: "nba-scores", element: <LazyPage><SportsLandingPage \/>/);
    expect(routesSource).toMatch(/path: "nfl-scores", element: <LazyPage><SportsLandingPage \/>/);
  });
});
