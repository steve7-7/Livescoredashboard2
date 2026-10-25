// The Broadcasts page: a second, independent stream provider on its own route.
//
// The behaviours worth pinning down are the ones that would quietly mislead:
// a failed request must not read as "nothing is being broadcast", the player
// must not carry the `sandbox` attribute the provider says breaks it, and a
// feed from one match must never survive a switch to another.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { BroadcastsPage } from './BroadcastsPage';
import { clearSportSrcCache } from '../services/sportSrcStreams';

const MATCH_A = {
  id: 'barcelona-vs-real-madrid-2506259',
  title: 'Barcelona vs Real Madrid',
  category: 'football',
  date: Date.now() + 60 * 60 * 1000,
  popular: true,
  teams: {
    home: { name: 'Barcelona', badge: 'https://sportsrc.org/badge/barca.webp' },
    away: { name: 'Real Madrid', badge: 'https://sportsrc.org/badge/madrid.webp' },
  },
};

const MATCH_B = {
  id: 'udinese-vs-ac-milan-2482211',
  title: 'Udinese vs AC Milan',
  category: 'football',
  date: Date.now() + 30 * 60 * 1000,
  popular: false,
  teams: {
    home: { name: 'Udinese' },
    away: { name: 'AC Milan' },
  },
};

/** Two feeds for match A (one per match B), as the detail endpoint sends them. */
const SOURCES_A = [
  {
    id: 'ppv-a',
    streamNo: 1,
    language: 'English - ESPN+',
    hd: true,
    embedUrl: 'https://embed.streamapi.cc/sport/english-a/',
    source: 'admin',
    viewers: 138489,
  },
  {
    id: 'ppv-a',
    streamNo: 2,
    language: 'Spanish - DAZN',
    hd: false,
    embedUrl: 'https://embed.streamapi.cc/sport/spanish-a/',
    source: 'admin',
    viewers: 751,
  },
];

const SOURCES_B = [
  {
    id: 'ppv-b',
    streamNo: 1,
    language: 'Main',
    hd: true,
    embedUrl: 'https://embed.streamapi.cc/sport/main-b/',
    source: 'hotel',
    viewers: 12,
  },
];

/** The page links to /streams through the router, so every render needs one. */
function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/broadcasts']}>
      <BroadcastsPage />
    </MemoryRouter>,
  );
}

function jsonResponse(body: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
}

/** Route requests by endpoint, and record every URL that was asked for. */
function stubProvider(overrides: { matchesStatus?: number; detailFor?: Record<string, unknown> } = {}) {
  const calls: string[] = [];

  vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);

    if (url.includes('data=sports')) {
      return jsonResponse({
        success: true,
        data: [
          { id: 'football', name: 'Football' },
          { id: 'basketball', name: 'Basketball' },
        ],
      });
    }

    if (url.includes('data=detail')) {
      const id = new URL(url).searchParams.get('id') ?? '';
      const sources = overrides.detailFor?.[id] ?? (id === MATCH_A.id ? SOURCES_A : SOURCES_B);
      return jsonResponse({ success: true, data: { id, sources } });
    }

    if (url.includes('data=matches')) {
      if (overrides.matchesStatus && overrides.matchesStatus !== 200) {
        return jsonResponse({ success: false, message: 'Invalid category' }, overrides.matchesStatus);
      }
      return jsonResponse({ success: true, data: [MATCH_A, MATCH_B] });
    }

    return jsonResponse({ success: false, message: 'unexpected url' }, 404);
  });

  return calls;
}

beforeEach(() => {
  clearSportSrcCache();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  clearSportSrcCache();
});

describe('BroadcastsPage — listing', () => {
  it('renders both fixtures from the provider, soonest first', async () => {
    stubProvider();
    renderPage();

    expect(await screen.findByText('Barcelona')).toBeTruthy();
    expect(screen.getByText('Real Madrid')).toBeTruthy();
    expect(screen.getByText('Udinese')).toBeTruthy();

    // MATCH_B kicks off 30 min out, MATCH_A 60 — the nearer one leads.
    const list = screen.getByRole('region', { name: /football broadcasts/i });
    const text = list.textContent ?? '';
    expect(text.indexOf('Udinese')).toBeLessThan(text.indexOf('Barcelona'));
  });

  it('marks the popular fixture', async () => {
    stubProvider();
    renderPage();

    await screen.findByText('Barcelona');
    expect(screen.getByText('Popular')).toBeTruthy();
  });

  it('switches category and asks the provider for that sport', async () => {
    const calls = stubProvider();
    renderPage();

    await screen.findByText('Barcelona');
    fireEvent.click(screen.getByRole('button', { name: 'Basketball' }));

    await waitFor(() =>
      expect(calls.some((url) => url.includes('data=matches') && url.includes('category=basketball'))).toBe(
        true,
      ),
    );
  });

  it('says the request failed rather than "nothing is on"', async () => {
    stubProvider({ matchesStatus: 500 });
    renderPage();

    expect(await screen.findByText(/Invalid category/i)).toBeTruthy();
    // The empty-state copy must not be shown at the same time — they contradict.
    expect(screen.queryByText(/No broadcasts listed/i)).toBeNull();
  });

  it('shows an honest empty state for a sport with no fixtures', async () => {
    vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('data=sports')) return jsonResponse({ success: true, data: [] });
      return jsonResponse({ success: true, data: [] });
    });

    renderPage();

    expect(await screen.findByText(/No broadcasts listed/i)).toBeTruthy();
  });
});

describe('BroadcastsPage — feeds and player', () => {
  it('loads the feeds only after a fixture is picked', async () => {
    const calls = stubProvider();
    renderPage();

    await screen.findByText('Barcelona');
    // Nothing selected yet: no detail call, so the page cannot burn quota
    // asking about a dozen cards nobody opened.
    expect(calls.some((url) => url.includes('data=detail'))).toBe(false);
    expect(screen.getByText(/Select a fixture/i)).toBeTruthy();
  });

  it('lists every feed with its language and quality', async () => {
    stubProvider();
    renderPage();

    fireEvent.click(await screen.findByText('Barcelona'));

    const feeds = await screen.findByRole('list', { name: /available feeds/i });
    expect(within(feeds).getByText('English - ESPN+')).toBeTruthy();
    expect(within(feeds).getByText('Spanish - DAZN')).toBeTruthy();
    expect(within(feeds).getByText('HD')).toBeTruthy();
    expect(within(feeds).getByText('SD')).toBeTruthy();
    // Viewer counts are formatted, not printed raw.
    expect(within(feeds).getByText(/138k watching/)).toBeTruthy();
  });

  it('opens the chosen feed in an iframe without a sandbox attribute', async () => {
    stubProvider();
    const { container } = renderPage();

    fireEvent.click(await screen.findByText('Barcelona'));
    fireEvent.click(await screen.findByText('English - ESPN+'));

    const iframe = await screen.findByTitle(/Barcelona vs Real Madrid — English - ESPN\+/i);
    expect(iframe.getAttribute('src')).toBe(SOURCES_A[0].embedUrl);
    // The provider's integration note is explicit: a sandbox attribute breaks
    // their player's scripts and anti-bot checks.
    expect(iframe.hasAttribute('sandbox')).toBe(false);
    expect(iframe.getAttribute('allow')).toContain('autoplay');
    expect(container.querySelectorAll('iframe')).toHaveLength(1);
  });

  it('drops the player when another fixture is selected', async () => {
    stubProvider();
    renderPage();

    fireEvent.click(await screen.findByText('Barcelona'));
    fireEvent.click(await screen.findByText('English - ESPN+'));
    await screen.findByTitle(/English - ESPN\+/i);

    // Switching fixture must not leave the previous match's broadcast running.
    fireEvent.click(screen.getByText('Udinese'));

    await waitFor(() => expect(screen.queryByTitle(/English - ESPN\+/i)).toBeNull());
    const feeds = await screen.findByRole('list', { name: /available feeds/i });
    expect(within(feeds).getByText('Main')).toBeTruthy();
  });

  it('reports a fixture with no feeds instead of showing an empty player', async () => {
    stubProvider({ detailFor: { [MATCH_A.id]: [] } });
    renderPage();

    fireEvent.click(await screen.findByText('Barcelona'));

    expect(await screen.findByText(/listed without any feeds/i)).toBeTruthy();
    expect(screen.queryByRole('list', { name: /available feeds/i })).toBeNull();
  });

  it('closes the selection and returns to the prompt', async () => {
    stubProvider();
    renderPage();

    fireEvent.click(await screen.findByText('Barcelona'));
    await screen.findByRole('list', { name: /available feeds/i });

    fireEvent.click(screen.getByRole('button', { name: /close the selected match/i }));

    expect(await screen.findByText(/Select a fixture/i)).toBeTruthy();
    expect(screen.queryByRole('list', { name: /available feeds/i })).toBeNull();
  });
});

describe('BroadcastsPage — provenance', () => {
  it('states that the feeds are third-party embeds with their own advertising', async () => {
    stubProvider();
    renderPage();

    // Visitors must be told the player is not ours before they open it.
    const note = screen.getByRole('note');
    expect(note.textContent).toMatch(/hosted by an external provider/i);
    expect(note.textContent).toMatch(/advertising/i);
  });

  it('links back to the live streams page rather than duplicating scores', async () => {
    stubProvider();
    renderPage();

    await screen.findByText('Barcelona');
    expect(screen.getByRole('link', { name: /live streams/i }).getAttribute('href')).toBe('/streams');
    // No scores are invented for a payload that has none.
    expect(screen.queryByText(/^\d+\s*-\s*\d+$/)).toBeNull();
  });
});
