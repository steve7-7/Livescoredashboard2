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
import {SEO_FAQS} from '@/utils/seoFaqs';
import {BROADCAST_GUIDE_SECTIONS,BROADCAST_SCORE_LINKS} from '@/utils/broadcastSeo';
import { sportCategoryIcon } from '../data/sportCategoryIcons';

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
    const card = screen.getByRole('link', { name: /river plate vs racing club/i });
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

  it('puts a glyph on every sport chip without changing its name', async () => {
    stubProvider();
    renderPage();

    const chip = await screen.findByRole('button', { name: 'Basketball' });

    // The glyph is the chip's face, not its name: it is decoration, so the
    // button is still announced as plain "Basketball".
    expect(chip.textContent).toContain(sportCategoryIcon('basketball'));
    const glyph = chip.querySelector('[aria-hidden="true"]');
    expect(glyph?.textContent).toBe(sportCategoryIcon('basketball'));
    expect(chip.textContent?.replace(glyph!.textContent!, '')).toBe('Basketball');

    // A category the panel has never seen still gets a deliberate glyph.
    const cricket = screen.getByRole('button', { name: 'Cricket' });
    expect(cricket.textContent).toContain(sportCategoryIcon('cricket'));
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
    const card = screen.getByRole('link', { name: /river plate vs racing club/i });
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

  it('gives every card a link to that broadcast’s own page', async () => {
    stubProvider();
    renderPage();

    await screen.findByText('River Plate');

    // A card is a link, not a button: the page it opens is the player, and the
    // URL carries the source and sport so a cold load can fetch without us.
    expect(
      screen.getByRole('link', { name: /river plate vs racing club/i }).getAttribute('href'),
    ).toBe('/broadcasts/v2/football/river-plate-racing-club-ZjoxNDkzMjA2');
  });

  it('spends no detail call until a match is actually opened', async () => {
    const calls = stubProvider();
    renderPage();

    await screen.findByText('River Plate');

    // The listing used to fetch feeds for whatever was selected. Now the page
    // owns that, so browsing costs exactly one request — the listing itself.
    expect(calls.some((url) => url.includes('type=detail'))).toBe(false);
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

  it('links a channel to its own page, since it has feeds too', async () => {
    stubProvider();
    renderPage();

    await screen.findByText('River Plate');
    fireEvent.click(screen.getByRole('button', { name: 'Cricket' }));

    fireEvent.click(await screen.findByText('Fox Cricket'));

    // Channels are not a lesser case: tennis, cricket and golf are all channels,
    // and each one needs a page with its own feed list.
    expect(screen.getByRole('link', { name: /fox cricket/i }).getAttribute('href')).toBe(
      '/broadcasts/v1/cricket/ppv-fox-cricket',
    );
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

  it('keeps a keyless fixture on the keyless source in its link', async () => {
    stubProvider({
      live: () => jsonResponse({ success: false, error: 'allowance exhausted' }, 429),
    });
    renderPage();

    await screen.findByText('Barcelona');

    // Ids are not interchangeable between the two APIs, so the source that
    // listed the fixture travels into the URL and decides where feeds come from.
    expect(screen.getByRole('link', { name: /barcelona vs real madrid/i }).getAttribute('href')).toBe(
      '/broadcasts/v1/football/barcelona-vs-real-madrid-2506259',
    );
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

it('renders the broadcast SEO guide, linked score coverage and every structured FAQ as readable content',async()=>{
 stubProvider();renderPage();
 expect(screen.getByRole('heading',{level:1,name:'Live sports broadcasts'})).toBeTruthy();
 for(const section of BROADCAST_GUIDE_SECTIONS){
  expect(screen.getByRole('heading',{level:2,name:section.title})).toBeTruthy();
  for(const paragraph of section.paragraphs)expect(screen.getByText(paragraph)).toBeTruthy();
 }
 const links=within(screen.getByRole('navigation',{name:'Scores alongside broadcasts'}));
 for(const link of BROADCAST_SCORE_LINKS)expect(links.getByRole('link',{name:link.label}).getAttribute('href')).toBe(link.href);
 for(const faq of SEO_FAQS['/broadcasts']){
  const question=screen.getByText(faq.question);expect(question.closest('details')).toBeTruthy();fireEvent.click(question);expect(screen.getByText(faq.answer)).toBeTruthy();
 }
 await screen.findByText('River Plate');
});

describe('BroadcastsPage — locked competitions (V3.5)', () => {
  const LOCKED_LEAGUE = {
    name: 'Campionato Primavera - 1',
    country: 'Italy',
    locked: true,
    flag: 'https://img.sportsrc.org/it.svg',
  };
  const LOCKED_MATCH = {
    ...LIVE_MATCH,
    id: 'monza-u20-empoli-u20-ZjoxNTY5',
    title: 'Monza U20 vs Empoli U20',
    teams: { home: { name: 'Monza U20' }, away: { name: 'Empoli U20' } },
  };

  it('shows a locked fixture with its real score, marked unavailable — not hidden', async () => {
    stubProvider({
      live: () =>
        jsonResponse({
          success: true,
          total_matches: 2,
          total_leagues: 2,
          locked_leagues: 1,
          locked_matches: 1,
          data: [
            { league: { name: 'Liga Profesional Argentina', country: 'Argentina' }, matches: [LIVE_MATCH] },
            { league: LOCKED_LEAGUE, matches: [LOCKED_MATCH] },
          ],
        }),
    });
    renderPage();

    // Both fixtures render: the locked one is not filtered out (no `locked=0`).
    await screen.findByText('Monza U20');
    expect(screen.getByText('River Plate')).toBeTruthy();

    const lockedCard = screen.getByRole('link', { name: /monza u20 vs empoli u20/i });
    expect(lockedCard.getAttribute('href')).toBe(
      '/broadcasts/v2/football/monza-u20-empoli-u20-ZjoxNTY5',
    );
    expect(lockedCard.getAttribute('data-locked')).toBe('');
    expect(lockedCard.getAttribute('aria-label')).toMatch(/not available on current plan/i);
    expect(lockedCard.textContent).toContain('Locked');
    // The score from the response is still drawn, and read out in the label.
    expect(lockedCard.textContent).toMatch(/1\s*-\s*0/);
    expect(lockedCard.getAttribute('aria-label')).toContain('1 to 0');
  });

  it('asks the proxy for locked fixtures too, rather than filtering them out', async () => {
    const calls = stubProvider({
      live: () =>
        jsonResponse({
          success: true,
          total_matches: 1,
          locked_leagues: 1,
          locked_matches: 1,
          data: [{ league: LOCKED_LEAGUE, matches: [LOCKED_MATCH] }],
        }),
    });
    renderPage();

    await screen.findByText('Monza U20');
    const liveCall = calls.find((url) => url.includes('status=inprogress'));
    expect(liveCall).toBeTruthy();
    expect(liveCall).not.toContain('locked=0');
  });
});
