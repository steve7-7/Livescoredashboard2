import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { useMatches } from './useMatches';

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
    </div>
  );
}

beforeEach(() => {
  requested.length = 0;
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
