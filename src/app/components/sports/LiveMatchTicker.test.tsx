import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { LiveMatchTicker } from './LiveMatchTicker';
import {
  LIVE_TICKER_MAX,
  competitionLabel,
  liveBroadcastKey,
  mergeLiveBroadcasts,
  sportLabel,
} from '@/app/services/liveTicker';
import { clearSportSrcCache, type SportSrcMatch } from '@/app/services/sportSrcStreams';
// `?raw` reads the page as text, so this asserts where the strip is mounted
// without pulling the whole dashboard (and its nine lazy sections) into the
// test graph.
import dashboardSource from '../../pages/Dashboard.tsx?raw';

/**
 * The home page's live ticker.
 *
 * Three promises are load-bearing, and each has a test below:
 *
 *   1. It shows the *broadcast* catalogue's live matches — the same source as
 *      /broadcasts and the /nba-scores ticker — not the scoreboard feed.
 *   2. A card goes straight to the match, so it can be watched. It is a link to
 *      `/broadcasts/<source>/<sport>/<id>`, not a button that opens a
 *      statistics modal.
 *   3. It never invents a clock or a score, and never shows a fixture or a
 *      finished result.
 */

const NOW = Date.now();

/** One row in the provider's V1 shape — no score, no clock, no league name. */
function v1Row(overrides: Record<string, unknown> = {}) {
  return {
    id: 'cavs-wolves-1',
    title: 'Cavaliers vs Timberwolves',
    category: 'basketball',
    date: NOW - 10 * 60_000,
    popular: false,
    teams: {
      home: { name: 'Cleveland Cavaliers', badge: 'https://img.sportsrc.org/cav.png' },
      away: { name: 'Minnesota Timberwolves', badge: 'https://img.sportsrc.org/min.png' },
    },
    ...overrides,
  };
}

function broadcast(overrides: Partial<SportSrcMatch> = {}): SportSrcMatch {
  return {
    id: 'cavs-wolves-1',
    kind: 'fixture',
    source: 'v1',
    sport: 'basketball',
    title: 'Cavaliers vs Timberwolves',
    homeTeam: 'Cleveland Cavaliers',
    awayTeam: 'Minnesota Timberwolves',
    homeBadge: 'https://img.sportsrc.org/cav.png',
    awayBadge: 'https://img.sportsrc.org/min.png',
    league: { name: 'Broadcasts' },
    status: 'live',
    startsAt: NOW - 10 * 60_000,
    popular: false,
    ...overrides,
  };
}

/** Serve the same V1 rows for every category the strip asks for. */
function stubCatalogue(rows: unknown[]) {
  const calls: string[] = [];

  vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);

    if (url.includes('data=matches')) {
      return Promise.resolve(
        new Response(JSON.stringify({ success: true, data: rows }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    }

    return Promise.resolve(
      new Response(JSON.stringify({ success: false, error: 'unexpected url' }), { status: 404 }),
    );
  });

  return calls;
}

/** The strip reads six categories; tests only need one to prove the wiring. */
function renderTicker(props: React.ComponentProps<typeof LiveMatchTicker> = {}) {
  return render(
    <MemoryRouter>
      <LiveMatchTicker sports={['basketball']} {...props} />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  clearSportSrcCache();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSportSrcCache();
});

describe('mergeLiveBroadcasts', () => {
  it('keeps only what is live right now', () => {
    const merged = mergeLiveBroadcasts([
      [
        broadcast({ id: 'live-1' }),
        broadcast({ id: 'done-1', status: 'finished' }),
        broadcast({ id: 'soon-1', status: 'upcoming' }),
      ],
    ]);

    expect(merged.map((entry) => entry.id)).toEqual(['live-1']);
  });

  it('folds one match listed under two categories into one card', () => {
    const merged = mergeLiveBroadcasts([
      [broadcast({ id: 'clasico', sport: 'football' })],
      [broadcast({ id: 'clasico', sport: 'football' })],
    ]);

    expect(merged).toHaveLength(1);
    expect(merged[0].id).toBe('clasico');
  });

  it('treats the same id under two APIs as two broadcasts', () => {
    // Ids are not interchangeable between V1 and V2: `77` on one is not `77` on
    // the other, so both are real and both stay.
    const merged = mergeLiveBroadcasts([
      [broadcast({ id: '77', source: 'v1' })],
      [broadcast({ id: '77', source: 'v2' })],
    ]);

    expect(merged).toHaveLength(2);
    expect(new Set(merged.map(liveBroadcastKey)).size).toBe(2);
  });

  it('leads with fixtures, then follows the strip’s sport order', () => {
    const merged = mergeLiveBroadcasts([
      [
        broadcast({ id: 'sky-golf', kind: 'channel', sport: 'football', homeTeam: undefined, awayTeam: undefined }),
        broadcast({ id: 'tennis-1', sport: 'tennis' }),
        broadcast({ id: 'nba-1', sport: 'basketball' }),
        broadcast({ id: 'epl-1', sport: 'football' }),
      ],
    ]);

    expect(merged.map((entry) => entry.id)).toEqual(['epl-1', 'nba-1', 'tennis-1', 'sky-golf']);
  });

  it('caps the strip so a busy slate cannot turn it into a second board', () => {
    const rows = Array.from({ length: 40 }, (_, index) => broadcast({ id: `m-${index}` }));
    expect(mergeLiveBroadcasts([rows])).toHaveLength(LIVE_TICKER_MAX);
    expect(mergeLiveBroadcasts([rows], 3)).toHaveLength(3);
  });

  it('is empty when nothing is on', () => {
    expect(mergeLiveBroadcasts([])).toEqual([]);
    expect(mergeLiveBroadcasts([[]])).toEqual([]);
  });
});

describe('competitionLabel', () => {
  it('uses the provider’s competition when it named one', () => {
    expect(competitionLabel(broadcast({ league: { name: 'NBA' } }))).toBe('NBA');
  });

  it('falls back to the category rather than printing the V1 placeholder', () => {
    // V1 sends no competition on a listing row; `Broadcasts` is the
    // normalizer's placeholder and must never reach a card.
    expect(competitionLabel(broadcast({ league: { name: 'Broadcasts' } }))).toBe('Basketball');
    expect(competitionLabel(broadcast({ league: { name: '' }, sport: 'american-football' }))).toBe(
      'American Football',
    );
  });

  it('title-cases any category, including ones it has never seen', () => {
    expect(sportLabel('motor-sports')).toBe('Motor Sports');
    expect(sportLabel('kabaddi')).toBe('Kabaddi');
    expect(sportLabel('')).toBe('Live');
  });
});

describe('LiveMatchTicker', () => {
  it('states the cadence it actually keeps', async () => {
    stubCatalogue([v1Row()]);
    renderTicker({ refreshMs: 300_000 });
    await screen.findAllByTestId('live-ticker-card');

    expect(screen.getByText(/refreshes every 5 min/)).toBeTruthy();
  });

  it('draws the live broadcasts the catalogue lists', async () => {
    stubCatalogue([v1Row()]);
    renderTicker();

    const cards = await screen.findAllByTestId('live-ticker-card');
    expect(cards.length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { name: 'Live now' })).toBeTruthy();
    expect(screen.getByText(/1 match/)).toBeTruthy();
  });

  it('sends a card straight to the match so it can be watched', async () => {
    stubCatalogue([v1Row()]);
    renderTicker();

    const [link] = await screen.findAllByRole('link', { name: /Cavaliers vs Timberwolves/ });

    // Not a statistics page, and not a modal: the match's own broadcast page,
    // carrying everything its detail call needs for a cold link.
    expect(link.getAttribute('href')).toBe('/broadcasts/v1/basketball/cavs-wolves-1');
    expect(link.getAttribute('href')).not.toMatch(/^\/match\//);
    expect(link.querySelector('.lucide-play'), 'the card has no play affordance').toBeTruthy();
  });

  it('opens the match when a card is tapped', async () => {
    stubCatalogue([v1Row()]);

    function Probe() {
      const location = useLocation();
      return <output data-testid="location">{location.pathname}</output>;
    }

    render(
      <MemoryRouter initialEntries={['/']}>
        <LiveMatchTicker sports={['basketball']} />
        <Probe />
      </MemoryRouter>,
    );

    const [link] = await screen.findAllByRole('link', { name: /Cavaliers vs Timberwolves/ });
    link.click();

    await waitFor(() =>
      expect(screen.getByTestId('location').textContent).toBe(
        '/broadcasts/v1/basketball/cavs-wolves-1',
      ),
    );
  });

  it('carries the provider’s own words in the live pill, never a made-up minute', async () => {
    stubCatalogue([v1Row()]);
    renderTicker();

    const [link] = await screen.findAllByRole('link', { name: /Cavaliers vs Timberwolves/ });
    // V1 sends neither a clock nor a score with a listing row, so the pill can
    // only say the state it was given.
    expect(link.getAttribute('aria-label')).toContain('live now');
    expect(link.getAttribute('aria-label')).not.toMatch(/\d+'/);
    const pill = link.querySelector('.bg-destructive');
    expect(pill, 'the card has no live pill').toBeTruthy();
    expect(pill!.textContent).toBe('Live');
    // A clock is only ever the provider's, and it sent none.
    expect(link.textContent).not.toMatch(/\b\d{1,3}'/);
  });

  it('shows no score it was not given', async () => {
    stubCatalogue([v1Row()]);
    renderTicker();

    const [link] = await screen.findAllByRole('link', { name: /Cavaliers vs Timberwolves/ });
    expect(link.textContent).toContain('vs');
    expect(link.textContent).not.toContain('0 - 0');
    expect(link.getAttribute('aria-label')).not.toMatch(/\d+ to \d+/);
  });

  it('passes a score through when the listing carries one', async () => {
    // V1 sends no score with a listing row and V2's football rows do. The
    // strip's job is to keep whichever it was given, verbatim, and to link to
    // the match either way.
    const [scored] = mergeLiveBroadcasts([
      [broadcast({ id: 'ucl', sport: 'football', homeScore: 2, awayScore: 1 })],
    ]);
    expect(scored).toMatchObject({ homeScore: 2, awayScore: 1 });

    const [unscored] = mergeLiveBroadcasts([[broadcast({ id: 'ucl-2', sport: 'football' })]]);
    expect(unscored.homeScore).toBeUndefined();
    expect(unscored.awayScore).toBeUndefined();

    stubCatalogue([v1Row({ category: 'football' })]);
    render(
      <MemoryRouter>
        <LiveMatchTicker sports={['football']} />
      </MemoryRouter>,
    );
    const [link] = await screen.findAllByRole('link', { name: /Cavaliers vs Timberwolves/ });
    expect(link.getAttribute('href')).toBe('/broadcasts/v1/football/cavs-wolves-1');
  });

  it('says it is checking, not that the night is over, before the first answer', async () => {
    stubCatalogue([]);
    renderTicker();

    expect(screen.getByText('Checking live broadcasts…')).toBeTruthy();
    await waitFor(() => expect(screen.queryByText('Checking live broadcasts…')).toBeNull());
  });

  it('says so plainly when nothing is on, and offers the listing', async () => {
    stubCatalogue([]);
    renderTicker();

    expect(await screen.findByText('No broadcasts in play right now.')).toBeTruthy();
    expect(screen.getByRole('link', { name: /All broadcasts/ }).getAttribute('href')).toBe(
      '/broadcasts',
    );
    // No padding the strip with fixtures.
    expect(screen.queryByTestId('live-ticker-card')).toBeNull();
  });

  it('shows no fixture or finished result, even when the catalogue carries them', async () => {
    stubCatalogue([
      v1Row(),
      // Two hours and a half in: V1 hasn't pruned it, but it is over.
      v1Row({ id: 'old-game', date: NOW - 4 * 60 * 60 * 1000, title: 'Nets vs Knicks' }),
      // Tonight: not started.
      v1Row({ id: 'later-game', date: NOW + 3 * 60 * 60 * 1000, title: 'Bulls vs Heat' }),
    ]);
    renderTicker();

    await screen.findAllByTestId('live-ticker-card');

    expect(screen.queryByRole('link', { name: /Nets vs Knicks/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /Bulls vs Heat/ })).toBeNull();
    expect(screen.getAllByRole('link', { name: /Cavaliers vs Timberwolves/ }).length).toBeGreaterThan(0);
  });

  it('keeps the marquee’s second pass out of the tab order and the a11y tree', async () => {
    stubCatalogue([v1Row()]);

    // jsdom reports every box as 0×0, so the loop measurement needs a size to
    // work with before a second pass is drawn at all.
    const scrollWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollWidth');
    const clientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
    Object.defineProperty(HTMLElement.prototype, 'scrollWidth', { configurable: true, get: () => 630 });
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 1000 });

    try {
      renderTicker();

      const links = await screen.findAllByRole('link', { name: /Cavaliers vs Timberwolves/ });
      const copies = screen.getAllByTestId('live-ticker-card');

      // One real card per match; every repeat is decoration.
      expect(links).toHaveLength(1);
      expect(copies.length).toBeGreaterThan(1);
      const decorative = copies.filter((card) => card.closest('[aria-hidden="true"]'));
      expect(decorative).toHaveLength(copies.length - 1);
      // …and none of them is a link.
      expect(copies.filter((card) => card.querySelector('a'))).toHaveLength(1);
    } finally {
      if (scrollWidth) Object.defineProperty(HTMLElement.prototype, 'scrollWidth', scrollWidth);
      if (clientWidth) Object.defineProperty(HTMLElement.prototype, 'clientWidth', clientWidth);
    }
  });

  it('reuses the reduced-motion aware marquee helpers', async () => {
    stubCatalogue([v1Row()]);
    renderTicker();
    await screen.findAllByTestId('live-ticker-card');

    const region = screen.getByRole('region', { name: 'Live match ticker' });
    // Focusable and scrollable so keyboard users are not dependent on the
    // animation.
    expect(region.getAttribute('tabindex')).toBe('0');
    expect(region.className).toContain('trending-ticker-viewport');
    expect(screen.getByTestId('live-ticker-track')).toBeTruthy();
  });

  it('draws the same card, at the same width, as the ticker on /nba-scores', async () => {
    stubCatalogue([v1Row()]);
    renderTicker();

    const [card] = await screen.findAllByTestId('live-ticker-card');
    // BroadcastTicker wraps its PlayCards in exactly this: the two strips are
    // the same card, so neither can drift out of step with the other.
    expect(card.className).toContain('w-[210px]');
    // The plate is the 16:9 box inside that fixed-width card, and the play
    // affordance sits over it — the broadcast card's own structure.
    const plate = card.querySelector('[data-tint-home]')!.parentElement as HTMLElement;
    expect(plate.className).toContain('aspect-[16/9]');
    expect(card.querySelector('.lucide-play')).toBeTruthy();
  });
});

describe('home page placement', () => {
  it('keeps highlights lazy with an accessible loading boundary', () => {
    expect(dashboardSource).toContain("const DashboardHighlights = lazy(() => import('@/app/components/sports/DashboardHighlights'))");
    expect(dashboardSource).not.toMatch(/import DashboardHighlights from/);
    expect(dashboardSource).toContain('<Suspense fallback={<TailFallback label="Loading highlights" />}>');
  });
  it('mounts the live strip immediately before the highlights', () => {
    // The request was specific about this: the live ticker belongs directly
    // above the highlights feature, not at the top of the page (that slot is
    // the trending strip) and not below the board.
    const ticker = dashboardSource.indexOf('<LiveMatchTicker');
    const highlights = dashboardSource.indexOf('<DashboardHighlights');

    expect(ticker, 'the dashboard no longer mounts <LiveMatchTicker>').toBeGreaterThan(-1);
    expect(highlights, 'the dashboard no longer mounts <DashboardHighlights>').toBeGreaterThan(-1);
    expect(ticker).toBeLessThan(highlights);

    // Nothing renders between them: the slice holds the ticker and the Suspense
    // boundary its lazy chunk hangs from, and no other section.
    const between = dashboardSource.slice(ticker - 200, highlights);
    expect(between.match(/<[A-Z]\w+/g)).toEqual([
      '<Suspense',
      '<LiveTickerFallback',
      '<LiveMatchTicker',
      '<Suspense',
      '<TailFallback',
    ]);
  });
});
