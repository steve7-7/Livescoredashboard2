// The basketball ticker.
//
// Three rules it must not break:
//
//   • It shows broadcasts, not football tips. The strip used to be a predictions
//     marquee on every route, including the NBA page.
//   • Every tile is a real PlayCard: same artwork, same team tints, same rule
//     that a scheduled fixture shows `vs` rather than a score it has not earned.
//     V1 sends no score field at all, so a live tile is `vs` plus its live pill.
//   • The duplicated pass that makes the marquee seamless is decoration — it
//     must not add a second link or a second name for the same match.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import {
  BroadcastTicker,
  TICKER_LIVE_LIMIT,
  TICKER_SPARSE_LIMIT,
  TICKER_UPCOMING_LIMIT,
  pickTickerMatches,
} from './BroadcastTicker';
import { clearSportSrcCache, type SportSrcMatch } from '@/app/services/sportSrcStreams';

const NOW = Date.now();

function match(overrides: Partial<SportSrcMatch> = {}): SportSrcMatch {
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
    league: { name: 'NBA' },
    status: 'live',
    startsAt: NOW - 10 * 60_000,
    popular: false,
    ...overrides,
  };
}

/** One row in the provider's V1 shape — no score fields exist on this feed. */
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

function renderTicker(sport = 'basketball') {
  return render(
    <MemoryRouter>
      <BroadcastTicker sport={sport} />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  clearSportSrcCache();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  clearSportSrcCache();
});

describe('pickTickerMatches', () => {
  it('leads with live fixtures and keeps them out of the upcoming slots', () => {
    const live = [match({ id: 'live-1' }), match({ id: 'live-2' })];
    // V1's upcoming filter is `status !== finished`, so it also returns what is
    // live right now — those rows must not consume upcoming slots.
    const upcoming = [match({ id: 'live-1' }), match({ id: 'soon-1', status: 'upcoming' })];

    const picked = pickTickerMatches(live, upcoming);

    expect(picked.map((entry) => entry.id)).toEqual(['live-1', 'live-2', 'soon-1']);
  });

  it('prefers fixtures over channels and caps each half', () => {
    const channel = match({ id: 'chan', kind: 'channel', homeTeam: undefined, awayTeam: undefined });
    const live = [
      channel,
      ...Array.from({ length: TICKER_LIVE_LIMIT + 2 }, (_, index) => match({ id: `live-${index}` })),
    ];
    const upcoming = Array.from({ length: TICKER_UPCOMING_LIMIT + 3 }, (_, index) =>
      match({ id: `soon-${index}`, status: 'upcoming' }),
    );

    const picked = pickTickerMatches(live, upcoming);

    expect(picked).toHaveLength(TICKER_LIVE_LIMIT + TICKER_UPCOMING_LIMIT);
    expect(picked[0].kind).toBe('fixture');
    expect(picked.some((entry) => entry.id === 'chan')).toBe(false);
  });

  it('is empty when nothing is on', () => {
    expect(pickTickerMatches([], [])).toEqual([]);
  });
});

describe('BroadcastTicker', () => {
  it('shows live broadcasts from the basketball catalogue and links to their pages', async () => {
    const calls = stubCatalogue([v1Row()]);
    renderTicker();

    const card = await screen.findByRole('link', { name: /cavaliers vs timberwolves/i });

    expect(card.getAttribute('href')).toBe('/broadcasts/v1/basketball/cavs-wolves-1');
    // Wrong sport would be worse than an empty strip: the page is basketball.
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((url) => url.includes('category=basketball'))).toBe(true);
  });

  it('reads the American football catalogue for the NFL page', async () => {
    // An NFL page is not a football page: the strip has to ask V1 for
    // `american-football`, and each tile has to land on a broadcast page for
    // that same category — otherwise the click would 404 or show football.
    const calls = stubCatalogue([
      v1Row({
        id: 'eagles-cowboys-nfl',
        title: 'Philadelphia Eagles vs Dallas Cowboys',
        category: 'american-football',
        teams: {
          home: { name: 'Philadelphia Eagles' },
          away: { name: 'Dallas Cowboys' },
        },
      }),
    ]);
    renderTicker('american-football');

    const card = await screen.findByRole('link', { name: /eagles vs dallas cowboys/i });

    expect(card.getAttribute('href')).toBe(
      '/broadcasts/v1/american-football/eagles-cowboys-nfl',
    );
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((url) => url.includes('category=american-football'))).toBe(true);
  });

  it('reads the baseball and tennis catalogues on their score pages', async () => {
    const calls = stubCatalogue([
      v1Row({
        id: 'rays-brewers-mlb',
        title: 'Tampa Bay Rays vs Milwaukee Brewers',
        category: 'baseball',
        teams: { home: { name: 'Tampa Bay Rays' }, away: { name: 'Milwaukee Brewers' } },
      }),
    ]);
    renderTicker('baseball');

    const card = await screen.findByRole('link', { name: /rays vs milwaukee brewers/i });
    expect(card.getAttribute('href')).toBe('/broadcasts/v1/baseball/rays-brewers-mlb');
    expect(calls.every((url) => url.includes('category=baseball'))).toBe(true);
  });

  it('shows a teamless 24/7 channel against its own title', async () => {
    // Tennis carries channels, not fixtures: no home or away team exists, so the
    // card must print the channel's name rather than "undefined vs undefined".
    stubCatalogue([
      v1Row({
        id: 'admin-tennis-channel',
        title: 'Tennis Channel',
        category: 'tennis',
        date: 0,
        teams: { home: { name: null, badge: '' }, away: { name: null, badge: '' } },
      }),
    ]);
    renderTicker('tennis');

    const card = await screen.findByRole('link', { name: /tennis channel/i });
    expect(card.getAttribute('href')).toBe('/broadcasts/v1/tennis/admin-tennis-channel');
    expect(card.textContent).toContain('Tennis Channel');
    expect(card.textContent).not.toMatch(/undefined/);
  });

  it('holds a thin catalogue still instead of drifting across an empty band', async () => {
    // A one-card catalogue is real (tennis has exactly that), but a marquee
    // built for twelve cards would be a lone tile sliding through empty
    // gradient for 80 seconds — indistinguishable from a broken strip.
    stubCatalogue([v1Row()]);
    const { container } = renderTicker('basketball');

    await screen.findByRole('link', { name: /cavaliers vs timberwolves/i });

    const band = container.querySelector('.broadcast-ticker') as HTMLElement;
    expect(band.hasAttribute('data-sparse')).toBe(true);
    // Still one card and one link: sparse mode must not duplicate the list.
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  it('keeps the marquee when there are enough cards to fill it', async () => {
    stubCatalogue(
      Array.from({ length: TICKER_SPARSE_LIMIT }, (_, index) =>
        v1Row({ id: `game-${index}`, title: `Team ${index} vs Rival ${index}` }),
      ),
    );
    const { container } = renderTicker('basketball');

    await screen.findByRole('link', { name: /team 0 vs rival 0/i });

    const band = container.querySelector('.broadcast-ticker') as HTMLElement;
    expect(band.hasAttribute('data-sparse')).toBe(false);
    // The seamless loop still needs its second, decorative pass.
    expect(container.querySelectorAll('.broadcast-ticker-row')).toHaveLength(2);
  });

  it('marks a live broadcast as live', async () => {
    stubCatalogue([v1Row()]);
    renderTicker();

    const card = await screen.findByRole('link', { name: /cavaliers vs timberwolves/i });

    expect(card.getAttribute('aria-label')).toMatch(/live now/i);
    expect(screen.getAllByText(/live/i).length).toBeGreaterThan(0);
  });

  it('draws the play-card plate with both team tints', async () => {
    stubCatalogue([v1Row()]);
    const { container } = renderTicker();

    await screen.findByRole('link', { name: /cavaliers vs timberwolves/i });

    // The colour identity the ticker was asked to carry: a two-hue plate, one
    // hue per side, derived from the team names.
    const plate = container.querySelector('[data-tint-home]') as HTMLElement;
    expect(plate).not.toBeNull();
    expect(plate.getAttribute('data-tint-away')).not.toBeNull();
    expect(plate.getAttribute('aria-hidden')).toBe('true');
  });

  it('shows an upcoming game as an upcoming card, never an invented score', async () => {
    stubCatalogue([
      v1Row({
        id: 'lakers-celtics-2',
        title: 'Lakers vs Celtics',
        date: NOW + 2 * 60 * 60_000,
        teams: {
          home: { name: 'Los Angeles Lakers' },
          away: { name: 'Boston Celtics' },
        },
      }),
    ]);
    const { container } = renderTicker();

    const card = await screen.findByRole('link', { name: /lakers vs celtics/i });

    expect(card.getAttribute('aria-label')).toMatch(/upcoming|not started|am|pm/i);
    expect(container.textContent).toContain('vs');
    // A scheduled game has no scoreline, and this feed never sends one.
    expect(container.textContent).not.toMatch(/\d+\s*-\s*\d+/);
  });

  it('duplicates the strip for a seamless loop without duplicating links', async () => {
    stubCatalogue([
      v1Row(),
      v1Row({ id: 'lakers-celtics-2', title: 'Lakers vs Celtics', date: NOW + 2 * 60 * 60_000 }),
    ]);
    renderTicker();

    await screen.findByRole('link', { name: /cavaliers vs timberwolves/i });

    // Two matches, two links — the marquee's second pass is aria-hidden so it
    // must not appear as more links or as duplicate names.
    expect(screen.getAllByRole('link')).toHaveLength(2);
  });

  it('renders nothing rather than an empty band', async () => {
    stubCatalogue([]);
    const { container } = renderTicker();

    // Give the effect a turn to resolve.
    await Promise.resolve();
    await Promise.resolve();

    expect(container.querySelector('.broadcast-ticker')).toBeNull();
    expect(screen.queryAllByRole('link')).toHaveLength(0);
  });

  it('clears the strip once the games are over', async () => {
    // Otherwise the last fixture keeps a red "Live" badge until the tab closes.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const rows = [v1Row()];
      let request = 0;
      vi.stubGlobal('fetch', () => {
        request += 1;
        // First refresh has a game on; every refresh after it is empty.
        const payload = request === 1 ? rows : [];
        return Promise.resolve(
          new Response(JSON.stringify({ success: true, data: payload }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      });

      renderTicker();
      expect(await screen.findByRole('link', { name: /cavaliers vs timberwolves/i })).toBeTruthy();
      // V1 live/upcoming now share one raw category request per refresh.
      expect(request).toBe(1);

      await vi.advanceTimersByTimeAsync(61_000);

      await waitFor(() => expect(screen.queryAllByRole('link')).toHaveLength(0));
      expect(request).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('renders the half that answered when the other half fails', async () => {
    // Live and upcoming are separate reads. One of them failing must not blank
    // the strip — showing what is on beats showing nothing.
    let attempt = 0;
    vi.stubGlobal('fetch', () => {
      attempt += 1;
      if (attempt === 1) {
        return Promise.resolve(
          new Response(JSON.stringify({ success: true, data: [v1Row()] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return Promise.reject(new TypeError('Failed to fetch'));
    });

    renderTicker();

    expect(await screen.findByRole('link', { name: /cavaliers vs timberwolves/i })).toBeTruthy();
  });
});
