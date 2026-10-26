// The Broadcasts page: a second, independent stream provider on its own route,
// reading V2 through the key-holding proxy and falling back to the keyless list.
//
// The behaviours worth pinning down are the ones that would quietly mislead:
// a failed request must not read as "nothing is being broadcast", a scheduled
// fixture must not show a 0-0 score, the player must not carry the `sandbox`
// attribute the provider says breaks it, and a feed from one match must never
// survive a switch to another.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { BroadcastsPage } from './BroadcastsPage';
import { clearSportSrcCache } from '../services/sportSrcStreams';

const LIVE_MATCH = {
  id: 'river-plate-racing-club-ZjoxNDkzMjA2',
  title: 'River Plate vs Racing Club',
  round: 'Clausura - 14',
  status: 'inprogress',
  status_detail: '1st half',
  timestamp: Date.now() - 600_000,
  score: { current: { home: 1, away: 0 }, display: '1 - 0' },
  teams: {
    home: { name: 'River Plate', badge: 'https://img.sportsrc.org/riv.png' },
    away: { name: 'Racing Club', badge: 'https://img.sportsrc.org/rac.png' },
  },
};

const UPCOMING_MATCH = {
  id: 'arsenal-chelsea-Zjox',
  title: 'Arsenal vs Chelsea',
  status: 'notstarted',
  status_detail: 'Not started',
  timestamp: Date.now() + 3_600_000,
  score: { current: { home: null, away: null }, display: '- - -' },
  teams: { home: { name: 'Arsenal' }, away: { name: 'Chelsea' } },
};

const LIVE_PAYLOAD = {
  success: true,
  total_matches: 1,
  data: [
    {
      league: {
        name: 'Liga Profesional Argentina',
        country: 'Argentina',
        flag: 'https://img.sportsrc.org/ar.svg',
      },
      matches: [LIVE_MATCH],
    },
  ],
};

const UPCOMING_PAYLOAD = {
  success: true,
  total_matches: 1,
  data: [
    {
      league: { name: 'Premier League', country: 'England', flag: 'https://img.sportsrc.org/gb.svg' },
      matches: [UPCOMING_MATCH],
    },
  ],
};

/** Same shape, for whichever day the request asked about. */
function upcomingForDay(day: string) {
  return {
    success: true,
    total_matches: 1,
    data: [
      {
        league: { name: 'Premier League', country: 'England' },
        matches: [
          {
            ...UPCOMING_MATCH,
            id: `fixture-${day}`,
            title: `Fixture on ${day}`,
            timestamp: Date.parse(`${day}T18:00:00Z`),
            teams: { home: { name: `Home ${day}` }, away: { name: `Away ${day}` } },
          },
        ],
      },
    ],
  };
}

const DETAIL_PAYLOAD = {
  success: true,
  data: {
    info: {
      venue: { stadium: 'El Monumental', city: 'Buenos Aires' },
      referee: { name: 'Leandro Rey Hilfer' },
    },
    sources: [
      {
        id: 'stream-1',
        streamNo: 1,
        language: 'Unknown',
        hd: true,
        source: 'lola',
        embedUrl: 'https://football77.org/embed/?id=a&source=lola',
      },
      {
        id: 'stream-2',
        streamNo: 2,
        language: 'Unknown',
        hd: false,
        source: 'hdtv',
        embedUrl: 'https://football77.org/embed/?id=a&source=hdtv',
      },
    ],
  },
};

function jsonResponse(body: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
}

/** The page links to /streams through the router, so every render needs one. */
function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/broadcasts']}>
      <BroadcastsPage />
    </MemoryRouter>,
  );
}

/**
 * Route the proxy, the keyless endpoint, and the sports list.
 * Records every URL so the tests can prove which source was used.
 */
function stubProvider(
  options: {
    live?: () => Promise<Response>;
    upcoming?: () => Promise<Response>;
    detail?: () => Promise<Response>;
    v1Listing?: () => Promise<Response>;
  } = {},
) {
  const calls: string[] = [];

  vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);

    if (url.includes('/functions/v1/sportsrc')) {
      if (url.includes('type=detail')) {
        return options.detail ? options.detail() : jsonResponse(DETAIL_PAYLOAD);
      }
      if (url.includes('status=upcoming')) {
        if (options.upcoming) return options.upcoming();
        const date = new URL(url).searchParams.get('date');
        return jsonResponse(date ? upcomingForDay(date) : UPCOMING_PAYLOAD);
      }
      return options.live ? options.live() : jsonResponse(LIVE_PAYLOAD);
    }

    if (url.includes('data=sports')) {
      return jsonResponse({
        success: true,
        data: [
          { id: 'football', name: 'Football' },
          { id: 'basketball', name: 'Basketball' },
          { id: 'cricket', name: 'Cricket' },
        ],
      });
    }

    if (url.includes('data=matches') && url.includes('category=basketball')) {
      return jsonResponse({
        success: true,
        data: [
          {
            id: 'philadelphia-76ers-vs-detroit-pistons-2601706',
            title: 'Philadelphia 76ers vs Detroit Pistons',
            category: 'basketball',
            date: Date.now() - 600_000,
            teams: { home: { name: 'Philadelphia 76ers' }, away: { name: 'Detroit Pistons' } },
          },
        ],
      });
    }

    // Channels: no teams, a title and sometimes date 0 (24/7).
    if (url.includes('data=matches') && url.includes('category=cricket')) {
      return jsonResponse({
        success: true,
        data: [
          {
            id: 'ppv-fox-cricket',
            title: 'Fox Cricket',
            category: 'cricket',
            date: -3_600_000,
            poster: 'https://sportsrc.org/poster/fox.webp',
            teams: { home: { name: null }, away: { name: null } },
          },
        ],
      });
    }

    if (url.includes('data=matches')) {
      return options.v1Listing
        ? options.v1Listing()
        : jsonResponse({
            success: true,
            data: [
              {
                id: 'barcelona-vs-real-madrid-2506259',
                title: 'Barcelona vs Real Madrid',
                category: 'football',
                date: Date.now() - 600_000,
                teams: { home: { name: 'Barcelona' }, away: { name: 'Real Madrid' } },
              },
            ],
          });
    }

    if (url.includes('data=detail') && url.includes('category=cricket')) {
      return jsonResponse({
        success: true,
        data: {
          sources: [
            { streamNo: 1, language: 'English - Kayo', hd: true, embedUrl: 'https://e.test/cricket' },
          ],
        },
      });
    }

    if (url.includes('data=detail')) {
      return jsonResponse({
        success: true,
        data: { sources: [{ streamNo: 1, language: 'English - ESPN+', hd: true, embedUrl: 'https://e.test/1' }] },
      });
    }

    return jsonResponse({ success: false, error: 'unexpected url' }, 404);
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
  it('renders the live fixtures grouped under their competition', async () => {
    stubProvider();
    renderPage();

    expect(await screen.findByText('River Plate')).toBeTruthy();
    expect(screen.getByText('Racing Club')).toBeTruthy();
    // The league header carries country context, which V1 cannot supply.
    expect(screen.getByText('Liga Profesional Argentina')).toBeTruthy();
    expect(screen.getByText('Argentina')).toBeTruthy();
    expect(screen.getByText('Clausura - 14')).toBeTruthy();
  });

  it('shows the live score and the provider’s own status detail', async () => {
    stubProvider();
    renderPage();

    await screen.findByText('River Plate');

    // The score is drawn on the decorative plate, so the card carries it in its
    // accessible name rather than leaving it unread by a screen reader.
    const card = screen.getByRole('button', { name: /river plate vs racing club/i });
    expect(card.getAttribute('aria-label')).toMatch(/1 to 0/i);
    expect(screen.getByText('1st half')).toBeTruthy();
  });

  it('switches to upcoming fixtures on demand', async () => {
    const calls = stubProvider();
    renderPage();

    await screen.findByText('River Plate');
    fireEvent.click(screen.getByRole('button', { name: /upcoming/i }));

    expect(await screen.findByText('Arsenal')).toBeTruthy();
    expect(calls.some((url) => url.includes('status=upcoming'))).toBe(true);
    // A scheduled fixture must not claim a score.
    expect(screen.queryByText('0 - 0')).toBeNull();
  });

  it('offers the upcoming view when nothing is live', async () => {
    stubProvider({ live: () => jsonResponse({ success: true, total_matches: 0, data: [] }) });
    renderPage();

    expect(await screen.findByText(/nothing in football is live right now/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /see upcoming fixtures/i }));

    expect(await screen.findByText('Arsenal')).toBeTruthy();
  });

  it('switches sport and reads that sport from the keyless source', async () => {
    const calls = stubProvider();
    renderPage();

    await screen.findByText('River Plate');
    fireEvent.click(screen.getByRole('button', { name: 'Basketball' }));

    await screen.findByText('Philadelphia 76ers');
    // V2 ignores `sport` and answers football for everything, so basketball
    // must never be sent there.
    expect(calls.some((url) => url.includes('sport=basketball'))).toBe(false);
    expect(calls.some((url) => url.includes('category=basketball'))).toBe(true);
    expect(screen.queryByText('River Plate')).toBeNull();
  });

  it('does not announce a fallback for a sport the keyless source owns', async () => {
    stubProvider();
    renderPage();

    await screen.findByText('River Plate');
    fireEvent.click(screen.getByRole('button', { name: 'Basketball' }));
    await screen.findByText('Philadelphia 76ers');

    // No amber "backup list" banner: this is the intended source.
    expect(screen.queryByText(/backup broadcast list/i)).toBeNull();
  });

  it('says the request failed rather than "nothing is on"', async () => {
    stubProvider({
      live: () => jsonResponse({ success: false, error: 'allowance exhausted' }, 429),
      v1Listing: () => jsonResponse({ success: false, error: 'also down' }, 502),
    });
    renderPage();

    expect(await screen.findByText(/allowance exhausted/i)).toBeTruthy();
    expect(screen.queryByText(/nothing in football is live right now/i)).toBeNull();
  });
});

describe('BroadcastsPage — play cards', () => {
  it('renders live fixtures as play cards with artwork', async () => {
    stubProvider();
    renderPage();

    await screen.findByText('River Plate');
    const card = screen.getByRole('button', { name: /river plate vs racing club/i });
    // The crests are real images inside the card, not a text-only row.
    expect(card.querySelectorAll('img').length).toBeGreaterThan(0);
  });

  it('keeps upcoming fixtures as compact rows, not a wall of images', async () => {
    stubProvider();
    renderPage();

    await screen.findByText('River Plate');
    fireEvent.click(screen.getByRole('button', { name: /upcoming/i }));
    await screen.findByText('Arsenal');

    // Forty image cards would halve what fits on screen; planning stays dense.
    expect(screen.queryByRole('button', { name: /arsenal vs chelsea — live now/i })).toBeNull();
    expect(screen.getByText('Arsenal')).toBeTruthy();
  });

  it('starts the first feed from the hero play card', async () => {
    stubProvider();
    renderPage();

    fireEvent.click(await screen.findByText('River Plate'));

    // Out of the box nothing is playing: the slot shows the artwork instead.
    const watch = await screen.findByRole('button', { name: /watch now/i });
    expect(screen.queryByTitle(/— Lola/i)).toBeNull();

    fireEvent.click(watch);

    const iframe = await screen.findByTitle(/River Plate vs Racing Club — Lola/i);
    expect(iframe.getAttribute('src')).toBe('https://football77.org/embed/?id=a&source=lola');
  });

  it('says how many feeds are ready before playback starts', async () => {
    stubProvider();
    renderPage();

    fireEvent.click(await screen.findByText('River Plate'));

    expect(await screen.findByText(/2 feeds ready · Lola HD/i)).toBeTruthy();
  });

  it('keeps the play button disabled until feeds arrive', async () => {
    // A detail call that never resolves leaves nothing to start.
    stubProvider({ detail: () => new Promise<Response>(() => {}) });
    renderPage();

    fireEvent.click(await screen.findByText('River Plate'));

    const preparing = await screen.findByRole('button', { name: /preparing/i });
    expect((preparing as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('BroadcastsPage — matchday filter', () => {
  it('offers the days the provider publishes, on the upcoming tab only', async () => {
    stubProvider();
    renderPage();

    // Live now has no matchdays to choose from.
    expect(screen.queryByRole('group', { name: /choose a matchday/i })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /upcoming/i }));

    const group = await screen.findByRole('group', { name: /choose a matchday/i });
    const chips = within(group).getAllByRole('button');
    // "All days" plus the four-day window probed from the provider.
    expect(chips).toHaveLength(5);
    expect(within(group).getByRole('button', { name: /all days/i })).toBeTruthy();
  });

  it('asks for the chosen day and shows only that day', async () => {
    const calls = stubProvider();
    renderPage();

    fireEvent.click(screen.getByRole('button', { name: /upcoming/i }));
    const group = await screen.findByRole('group', { name: /choose a matchday/i });

    const secondDay = within(group)
      .getAllByRole('button')
      .find((button) => button.getAttribute('data-day'));
    const day = secondDay!.getAttribute('data-day')!;

    fireEvent.click(secondDay!);

    expect(await screen.findByText(`Home ${day}`)).toBeTruthy();
    expect(calls.some((url) => url.includes(`date=${day}`))).toBe(true);
  });

  it('returns to every day when All days is chosen, without re-asking', async () => {
    const calls = stubProvider();
    renderPage();

    fireEvent.click(screen.getByRole('button', { name: /upcoming/i }));
    const group = await screen.findByRole('group', { name: /choose a matchday/i });
    const day = within(group).getAllByRole('button')[1].getAttribute('data-day')!;

    fireEvent.click(within(group).getAllByRole('button')[1]);
    await screen.findByText(`Home ${day}`);

    const before = calls.length;
    fireEvent.click(within(group).getByRole('button', { name: /all days/i }));

    expect(await screen.findByText('Arsenal')).toBeTruthy();
    // The undated listing is still inside its five-minute cache, so going back
    // costs nothing against the provider's daily allowance.
    expect(calls).toHaveLength(before);
  });

  it('drops the selected match when the day changes', async () => {
    stubProvider();
    renderPage();

    fireEvent.click(screen.getByRole('button', { name: /upcoming/i }));
    fireEvent.click(await screen.findByText('Arsenal'));
    await screen.findByRole('list', { name: /available feeds/i });

    const group = screen.getByRole('group', { name: /choose a matchday/i });
    fireEvent.click(within(group).getAllByRole('button')[1]);

    // The feeds belonged to the previous day's fixture.
    await waitFor(() =>
      expect(screen.queryByRole('list', { name: /available feeds/i })).toBeNull(),
    );
  });

  it('names the day in the empty state and offers a way back', async () => {
    // A day with nothing on is a real answer from this API — `data: null` is
    // what the provider sends for a matchday with no fixtures.
    stubProvider({ upcoming: () => jsonResponse({ success: true, total_matches: 0, data: null }) });
    renderPage();

    fireEvent.click(screen.getByRole('button', { name: /upcoming/i }));
    const group = await screen.findByRole('group', { name: /choose a matchday/i });
    fireEvent.click(within(group).getAllByRole('button')[1]);

    expect(await screen.findByText(/no football broadcasts listed for/i)).toBeTruthy();
    // Two ways back: the chip row and the button in the empty state.
    expect(within(group).getByRole('button', { name: /all days/i })).toBeTruthy();
  });

  it('hides the filter when the source only knows about one day', async () => {
    // V1 rows all on one day: a chip row would be a single, do-nothing button.
    stubProvider({
      live: () => jsonResponse({ success: false, error: 'allowance exhausted' }, 429),
    });
    renderPage();

    await screen.findByText('Barcelona');
    fireEvent.click(screen.getByRole('button', { name: /upcoming/i }));

    await waitFor(() =>
      expect(screen.queryByRole('group', { name: /choose a matchday/i })).toBeNull(),
    );
  });
});

describe('BroadcastsPage — channels and other sports', () => {
  it('lists a channel that has no teams', async () => {
    stubProvider();
    renderPage();

    await screen.findByText('River Plate');
    fireEvent.click(screen.getByRole('button', { name: 'Cricket' }));

    expect(await screen.findByText('Fox Cricket')).toBeTruthy();
  });

  it('plays a channel’s feeds', async () => {
    stubProvider();
    renderPage();

    await screen.findByText('River Plate');
    fireEvent.click(screen.getByRole('button', { name: 'Cricket' }));
    fireEvent.click(await screen.findByText('Fox Cricket'));

    fireEvent.click(await screen.findByText('English - Kayo'));

    const iframe = await screen.findByTitle(/Fox Cricket — English - Kayo/i);
    expect(iframe.getAttribute('src')).toBe('https://e.test/cricket');
  });
});

describe('BroadcastsPage — fallback source', () => {
  it('keeps listing broadcasts from the keyless source and says so', async () => {
    stubProvider({
      live: () => jsonResponse({ success: false, error: 'daily allowance is exhausted' }, 429),
    });
    renderPage();

    expect(await screen.findByText('Barcelona')).toBeTruthy();
    const notice = screen.getByRole('status');
    expect(notice.textContent).toMatch(/backup broadcast list/i);
    expect(notice.textContent).toMatch(/allowance/i);
  });

  it('fetches feeds from the keyless source for a fixture that came from it', async () => {
    const calls = stubProvider({
      live: () => jsonResponse({ success: false, error: 'allowance exhausted' }, 429),
    });
    renderPage();

    fireEvent.click(await screen.findByText('Barcelona'));

    const feeds = await screen.findByRole('list', { name: /available feeds/i });
    expect(within(feeds).getByText('English - ESPN+')).toBeTruthy();
    // The id came from V1, so the detail call must go to V1 too.
    expect(calls.some((url) => url.includes('data=detail') && url.includes('barcelona-vs'))).toBe(true);
  });
});

describe('BroadcastsPage — feeds and player', () => {
  it('loads the feeds only after a fixture is picked', async () => {
    const calls = stubProvider();
    renderPage();

    await screen.findByText('River Plate');
    // Nothing selected: no detail call, so the page cannot burn allowance
    // asking about fixtures nobody opened.
    expect(calls.some((url) => url.includes('type=detail'))).toBe(false);
    expect(screen.getByText(/select a fixture/i)).toBeTruthy();
  });

  it('lists every feed, naming it when the provider has no language', async () => {
    stubProvider();
    renderPage();

    fireEvent.click(await screen.findByText('River Plate'));

    const feeds = await screen.findByRole('list', { name: /available feeds/i });
    // V2 sends "Unknown" for every feed on this plan; the feed name is used.
    expect(within(feeds).getByText('Lola')).toBeTruthy();
    expect(within(feeds).getByText('Hdtv')).toBeTruthy();
    expect(within(feeds).queryByText('Unknown')).toBeNull();
    expect(within(feeds).getByText('HD')).toBeTruthy();
    expect(within(feeds).getByText('SD')).toBeTruthy();
  });

  it('shows the venue and referee from the detail payload', async () => {
    stubProvider();
    renderPage();

    fireEvent.click(await screen.findByText('River Plate'));

    expect(await screen.findByText(/El Monumental, Buenos Aires/)).toBeTruthy();
    expect(screen.getByText('Leandro Rey Hilfer')).toBeTruthy();
  });

  it('opens the chosen feed in an iframe without a sandbox attribute', async () => {
    stubProvider();
    const { container } = renderPage();

    fireEvent.click(await screen.findByText('River Plate'));
    fireEvent.click(await screen.findByText('Lola'));

    const iframe = await screen.findByTitle(/River Plate vs Racing Club — Lola/i);
    expect(iframe.getAttribute('src')).toBe('https://football77.org/embed/?id=a&source=lola');
    // The provider's integration note is explicit: a sandbox attribute breaks
    // their player's scripts and anti-bot checks.
    expect(iframe.hasAttribute('sandbox')).toBe(false);
    expect(iframe.getAttribute('allow')).toContain('autoplay');
    expect(container.querySelectorAll('iframe')).toHaveLength(1);
  });

  it('drops the player when another fixture is selected', async () => {
    stubProvider();
    renderPage();

    fireEvent.click(await screen.findByText('River Plate'));
    fireEvent.click(await screen.findByText('Lola'));
    await screen.findByTitle(/Lola/i);

    // Switching fixture must not leave the previous match's broadcast running.
    fireEvent.click(screen.getByRole('button', { name: /upcoming/i }));
    fireEvent.click(await screen.findByText('Arsenal'));

    await waitFor(() => expect(screen.queryByTitle(/Lola/i)).toBeNull());
  });

  it('reports a fixture with no feeds instead of showing an empty player', async () => {
    stubProvider({ detail: () => jsonResponse({ success: true, data: { sources: [] } }) });
    renderPage();

    fireEvent.click(await screen.findByText('River Plate'));

    expect(await screen.findByText(/listed without any feeds/i)).toBeTruthy();
    expect(screen.queryByRole('list', { name: /available feeds/i })).toBeNull();
  });

  it('closes the selection and returns to the prompt', async () => {
    stubProvider();
    renderPage();

    fireEvent.click(await screen.findByText('River Plate'));
    await screen.findByRole('list', { name: /available feeds/i });

    fireEvent.click(screen.getByRole('button', { name: /close the selected match/i }));

    expect(await screen.findByText(/select a fixture/i)).toBeTruthy();
    expect(screen.queryByRole('list', { name: /available feeds/i })).toBeNull();
  });
});

describe('BroadcastsPage — provenance', () => {
  it('states that the feeds are third-party embeds with their own advertising', async () => {
    stubProvider();
    renderPage();

    const note = screen.getByRole('note');
    expect(note.textContent).toMatch(/hosted by an external provider/i);
    expect(note.textContent).toMatch(/advertising/i);
  });

  it('links back to the live streams page rather than duplicating scores', async () => {
    stubProvider();
    renderPage();

    await screen.findByText('River Plate');
    expect(screen.getByRole('link', { name: /live streams/i }).getAttribute('href')).toBe('/streams');
  });
});
