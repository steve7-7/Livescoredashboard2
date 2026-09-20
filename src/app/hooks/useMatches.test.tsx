import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { useMatches } from './useMatches';
import { clearEspnMatchesCache } from '@/app/services/espnMatches';

// The /matches page is rendered below, and it reads the layout's match-modal
// context and the alerts store. Stubbed so this file stays focused on request
// behaviour instead of pulling in the whole AppLayout tree.
vi.mock('@/app/components/sports/AppLayout', () => ({
  useMatchModal: () => ({ onMatchClick: vi.fn() }),
}));

vi.mock('@/app/context/AlertsContext', () => ({
  useAlerts: () => ({ setFeed: vi.fn() }),
}));

vi.mock('@/app/hooks/useFavoriteTeams', () => ({
  useFavoriteTeams: () => ({ favorites: [], replaceFavorites: vi.fn() }),
}));

/**
 * Live-matches request behaviour.
 *
 * Two regressions are pinned here:
 *  1. `/matches` used to fire two identical requests at a quota-limited
 *     endpoint on every load: MatchCenter and the LiveScores it rendered both
 *     called useMatches. MatchCenter now composes the shared `sports/` sections
 *     — which take matches as props and fetch nothing — so the page has a
 *     single data consumer, and the invariant is now "exactly one request".
 *  2. useMatches never checked `response.ok`, so a 404 (function deployed under
 *     the wrong name) or a 500 was treated as a successful empty response.
 */

const requested: string[] = [];

function stubFetch(body: string, status = 200) {
  requested.length = 0;
  vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
    requested.push(String(input));
    return Promise.resolve(
      new Response(body, { status, headers: { 'Content-Type': 'application/json' } })
    );
  });
}

/** Surfaces hook state so it can be asserted on. */
function HookProbe() {
  const { matches, loading, error, useMockData, quotaExceeded } = useMatches();
  return (
    <div>
      <span data-testid="loading">{String(loading)}</span>
      <span data-testid="error">{error ?? ''}</span>
      <span data-testid="count">{matches.length}</span>
      <span data-testid="mock">{String(useMockData)}</span>
      <span data-testid="quota">{String(quotaExceeded)}</span>
      <span data-testid="shape">
        {matches
          .map((m) => `${m.homeTeam}|${m.status}|${m.time}|${m.minute ?? '-'}|${m.kickoffAt ?? '-'}`)
          .join(';')}
      </span>
      <span data-testid="sports">{matches.map((m) => m.sport).join(',')}</span>
    </div>
  );
}

beforeEach(() => {
  requested.length = 0;
  // The hook tries ESPN before the edge feed; keep its in-memory cache from
  // leaking results between cases.
  clearEspnMatchesCache();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const liveCount = () => requested.filter((u) => u.includes('/matches/live')).length;

describe('live matches request de-duplication', () => {
  it('issues exactly one /matches/live request for the whole /matches page', async () => {
    const { MatchCenter } = await import('@/app/pages/MatchCenter');
    const { MemoryRouter } = await import('react-router');
    stubFetch('[]');

    // MatchCenter renders react-router Links, so it needs a router or the tree
    // throws partway and the count would be a false pass.
    render(
      <MemoryRouter>
        <MatchCenter />
      </MemoryRouter>
    );

    await waitFor(() => expect(liveCount()).toBeGreaterThan(0));
    // Let any straggler effects flush before asserting the total.
    await new Promise((r) => setTimeout(r, 200));

    // Sanity: the page really rendered its live-scores section.
    expect(screen.getAllByText(/Live Scores/i).length).toBeGreaterThan(0);
    // One page load, one request. A second consumer added here (as the classic
    // LiveScores once was) would re-break the quota this guards.
    expect(liveCount()).toBe(1);
  });

  it('coalesces concurrent consumers into one request', async () => {
    stubFetch('[]');

    render(
      <>
        <HookProbe />
        <HookProbe />
        <HookProbe />
      </>
    );

    await waitFor(() => expect(liveCount()).toBeGreaterThan(0));
    await new Promise((r) => setTimeout(r, 150));

    expect(liveCount()).toBe(1);
  });

  it('still fetches fresh data on a later mount (no stale caching)', async () => {
    stubFetch('[]');

    const first = render(<HookProbe />);
    await waitFor(() => expect(liveCount()).toBe(1));
    first.unmount();

    render(<HookProbe />);
    await waitFor(() => expect(liveCount()).toBe(2));
  });
});

describe('live matches response.ok handling', () => {
  it('reports an error on HTTP 500 instead of treating it as success', async () => {
    stubFetch('{"error":"Unable to fetch matches"}', 500);

    render(<HookProbe />);

    await waitFor(() => expect(screen.getAllByTestId('loading')[0].textContent).toBe('false'));
    expect(screen.getAllByTestId('error')[0].textContent).toContain('500');
  });

  it('reports an error on HTTP 404 (function not deployed)', async () => {
    stubFetch('{"msg":"Not Found"}', 404);

    render(<HookProbe />);

    await waitFor(() => expect(screen.getAllByTestId('loading')[0].textContent).toBe('false'));
    expect(screen.getAllByTestId('error')[0].textContent).toContain('404');
  });

  it('still surfaces a 429 quota signal carried in the body', async () => {
    stubFetch('{"error":"429 quota exceeded"}', 200);

    render(<HookProbe />);

    await waitFor(() => expect(screen.getAllByTestId('quota')[0].textContent).toBe('true'));
    expect(screen.getAllByTestId('error')[0].textContent).toMatch(/quota exceeded/i);
  });

  it('falls back to demo matches on a non-JSON body', async () => {
    requested.length = 0;
    vi.stubGlobal(
      'fetch',
      () =>
        Promise.resolve(
          new Response('<html>gateway error</html>', {
            status: 200,
            headers: { 'Content-Type': 'text/html' },
          })
        ) as Promise<Response>
    );

    render(<HookProbe />);

    await waitFor(() => expect(screen.getAllByTestId('loading')[0].textContent).toBe('false'));
    expect(screen.getAllByTestId('mock')[0].textContent).toBe('true');
    expect(screen.getAllByTestId('error')[0].textContent).toMatch(/non-JSON/i);
  });
});

/**
 * The edge function used to flatten a missing key, an exhausted quota and a
 * genuinely quiet day into the same `[]` + HTTP 200. These pin the three
 * outcomes apart.
 */
describe('distinguishing not-configured from quota from a quiet day', () => {
  it('reports a real HTTP 429 as quota, not a generic failure', async () => {
    // Body deliberately omits the literal "429" so this exercises the status
    // branch, not the legacy body-string sniffing.
    stubFetch('{"error":"Too Many Requests","upstreamStatus":429}', 429);

    render(<HookProbe />);

    await waitFor(() => expect(screen.getAllByTestId('quota')[0].textContent).toBe('true'));
    expect(screen.getAllByTestId('mock')[0].textContent).toBe('true');
    expect(screen.getAllByTestId('error')[0].textContent).toMatch(/quota exceeded/i);
  });

  it('names the missing secret when the endpoint is not configured', async () => {
    stubFetch(
      '{"error":"Live matches endpoint is not configured","missing":"RAPIDAPI_FOOTBALL_HIGHLIGHTS_KEY"}',
      503
    );

    render(<HookProbe />);

    await waitFor(() => expect(screen.getAllByTestId('loading')[0].textContent).toBe('false'));
    expect(screen.getAllByTestId('error')[0].textContent).toContain(
      'RAPIDAPI_FOOTBALL_HIGHLIGHTS_KEY'
    );
    // A misconfiguration is not a quota problem — it must not look like one.
    expect(screen.getAllByTestId('quota')[0].textContent).toBe('false');
    expect(screen.getAllByTestId('mock')[0].textContent).toBe('true');
  });

  it('treats an empty 200 as a quiet day, not an error', async () => {
    stubFetch('[]', 200);

    render(<HookProbe />);

    await waitFor(() => expect(screen.getAllByTestId('loading')[0].textContent).toBe('false'));
    expect(screen.getAllByTestId('error')[0].textContent).toBe('');
    expect(screen.getAllByTestId('quota')[0].textContent).toBe('false');
  });

  it('keeps the upstream status visible when the body carries an error', async () => {
    stubFetch('{"error":"Unable to fetch matches"}', 500);

    render(<HookProbe />);

    await waitFor(() => expect(screen.getAllByTestId('loading')[0].textContent).toBe('false'));
    expect(screen.getAllByTestId('error')[0].textContent).toBe(
      'Unable to fetch matches (status 500)'
    );
  });
});

/**
 * The data path behind `/match/:id`.
 *
 * This hook used to carry three hand-written transforms covering
 * `response.live`, `response.events` and a bare `events` array. The configured
 * highlights API returns none of those — it wraps matches in `{ data: [...] }`
 * — so every lookup missed and the detail page silently rendered demo data
 * instead of the match that was clicked, finished matches included.
 */
describe('provider envelope handling', () => {
  const payload = JSON.stringify({
    data: [
      {
        id: 501,
        league: { name: 'Premier League' },
        homeTeam: { name: 'Arsenal' },
        awayTeam: { name: 'Chelsea' },
        date: '2026-09-19T18:30:00.000Z',
        state: { score: { current: '2 - 1' }, description: '2nd Half', clock: 67 },
      },
      {
        id: 502,
        league: { name: 'Serie A' },
        homeTeam: { name: 'Milan' },
        awayTeam: { name: 'Juve' },
        date: '2026-09-19T14:00:00.000Z',
        state: { score: { current: '3 - 0' }, description: 'Finished', clock: 90 },
      },
      {
        id: 503,
        league: { name: 'La Liga' },
        homeTeam: { name: 'Real Madrid' },
        awayTeam: { name: 'Barcelona' },
        date: '2026-09-19T20:00:00.000Z',
        state: { score: { current: '0 - 0' }, description: 'Not Started', clock: 0 },
      },
    ],
  });

  it('reads a { data: [...] } envelope instead of falling back to demo data', async () => {
    stubFetch(payload);
    render(<HookProbe />);

    await waitFor(() =>
      expect(screen.getByTestId('count').textContent).toBe('3'),
    );
    // Demo data would mean the transform missed the envelope entirely.
    expect(screen.getByTestId('mock').textContent).toBe('false');
  });

  it('maps all three lifecycle states, with time and date intact', async () => {
    stubFetch(payload);
    render(<HookProbe />);

    await waitFor(() => expect(screen.getByTestId('count').textContent).toBe('3'));
    const shape = screen.getByTestId('shape').textContent!;
    const [live, finished, scheduled] = shape.split(';');

    // In play: finished → 'finished' is the detail page's spelling of 'final'.
    expect(live).toContain('Arsenal|live|67\'|67\'|');
    // Finished: FT, and no elapsed minute even though the payload had clock 90.
    expect(finished).toContain('Milan|finished|FT|-|');
    // Scheduled: upcoming, no minute, kickoff carried through.
    expect(scheduled).toContain('Real Madrid|upcoming|');
    expect(scheduled).toContain('2026-09-19T20:00:00.000Z');
    expect(scheduled).not.toMatch(/\d+'/);
  });

  it('keeps the sport rather than collapsing everything to football', async () => {
    stubFetch(
      JSON.stringify({
        data: [
          { league: { name: 'NBA' }, homeTeam: { name: 'A' }, awayTeam: { name: 'B' } },
          { league: { name: 'MLB' }, homeTeam: { name: 'C' }, awayTeam: { name: 'D' } },
          { league: { name: 'ATP Tour' }, homeTeam: { name: 'E' }, awayTeam: { name: 'F' } },
        ],
      }),
    );
    render(<HookProbe />);

    await waitFor(() => expect(screen.getByTestId('count').textContent).toBe('3'));
    expect(screen.getByTestId('sports').textContent).toBe('basketball,baseball,tennis');
  });
});
