import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { fetchEspnMatches } from '@/app/services/espnMatches';
import { fetchEspnClipVideos, fetchEspnVideoHighlights } from '@/app/services/espnVideos';
import { LiveMatch } from '@/app/data/sportsData';
import HighlightsPage from './HighlightsPage';

vi.mock('@/app/services/espnMatches', () => ({
  fetchEspnMatches: vi.fn(),
}));

vi.mock('@/app/services/espnVideos', () => ({
  fetchEspnVideoHighlights: vi.fn(async () => []),
  fetchEspnClipVideos: vi.fn(async () => []),
}));

const fetchEspnMock = vi.mocked(fetchEspnMatches);

function live(overrides: Partial<LiveMatch> = {}): LiveMatch {
  return {
    id: 101,
    sport: 'soccer',
    league: 'Premier League',
    homeTeam: 'Arsenal',
    awayTeam: 'Chelsea',
    homeScore: 2,
    awayScore: 1,
    time: 'FT',
    status: 'final',
    kickoffAt: '2026-09-20T16:30:00.000Z',
    homeColor: '#EF0107',
    awayColor: '#034694',
    homeAbbr: 'ARS',
    awayAbbr: 'CHE',
    espnEventId: '401879276',
    espnLeagueSlug: 'soccer/eng.1',
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('HighlightsPage ESPN finals', () => {
  it('merges provider videos into matching ESPN finals and lists ESPN-only finals too', async () => {
    fetchEspnMock.mockResolvedValue({
      matches: [
        live(),
        live({
          id: 102,
          homeTeam: 'Manchester City',
          awayTeam: 'Liverpool',
          homeScore: 3,
          awayScore: 2,
          homeAbbr: 'MCI',
          awayAbbr: 'LIV',
          espnEventId: '401879277',
        }),
      ],
      leaguesServed: 1,
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({
          success: true,
          matches: [
            {
              id: 'provider-1',
              homeTeam: 'Arsenal',
              awayTeam: 'Chelsea',
              league: 'Premier League',
              videos: [
                {
                  title: 'Full Match Highlights',
                  url: 'https://www.youtube.com/watch?v=arsenal-chelsea',
                  duration: '6:12',
                },
              ],
            },
          ],
        }),
      ),
    );

    render(<MemoryRouter><HighlightsPage /></MemoryRouter>);

    // Both finals show under the default "All finished" tab…
    const arsenalHeading = await screen.findByText(/Arsenal/, { selector: 'div' });
    expect(arsenalHeading.textContent).toMatch(/Chelsea/);
    expect(screen.getByText(/Manchester City/)).toBeTruthy();

    // …the provider video attached to the matching ESPN card plays inline…
    const playButton = screen.getByRole('button', {
      name: /Play Full Match Highlights for Arsenal versus Chelsea/i,
    });
    fireEvent.click(playButton);
    const dialog = await screen.findByRole('dialog');
    const frame = within(dialog).getByTitle('Full Match Highlights') as HTMLIFrameElement;
    expect(frame.tagName).toBe('IFRAME');
    expect(frame.getAttribute('src')).toBe('https://www.youtube.com/embed/arsenal-chelsea');
    fireEvent.click(screen.getByRole('button', { name: /Close highlights player/i }));

    // …and the "With video" tab narrows to just the playable card.
    fireEvent.click(screen.getByRole('button', { name: /^With video$/ }));
    expect(screen.queryByText(/Manchester City/)).toBeNull();
    expect(screen.getByText(/Arsenal/)).toBeTruthy();
  });

  it('resolves ESPN-only finals on demand and plays them in the same player', async () => {
    fetchEspnMock.mockResolvedValue({
      matches: [
        live({
          id: 102,
          homeTeam: 'Manchester City',
          awayTeam: 'Liverpool',
          homeScore: 3,
          awayScore: 2,
          espnEventId: '401879277',
        }),
      ],
      leaguesServed: 1,
    });
    const seen: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        seen.push(url);
        if (url.includes('/highlights/finished')) {
          return jsonResponse({ success: true, matches: [] });
        }
        return jsonResponse({
          success: true,
          highlights: [
            { title: 'City vs Liverpool Highlights', url: 'https://youtu.be/city-liv' },
          ],
        });
      }),
    );

    render(<MemoryRouter><HighlightsPage /></MemoryRouter>);

    const findButton = await screen.findByRole('button', { name: /Find match highlights/i });
    fireEvent.click(findButton);

    const dialog = await screen.findByRole('dialog');
    const frame = within(dialog).getByTitle('City vs Liverpool Highlights') as HTMLIFrameElement;
    expect(frame.getAttribute('src')).toBe('https://www.youtube.com/embed/city-liv');

    const lookup = seen.find((u) => u.includes('/highlights/espn-'));
    expect(lookup).toBeTruthy();
    expect(lookup!).toContain('home=Manchester+City');
    expect(lookup!).toContain('away=Liverpool');
  });

  it('falls back to ESPN summary clips when the provider has none', async () => {
    fetchEspnMock.mockResolvedValue({ matches: [live()], leaguesServed: 1 });
    const seen: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        seen.push(url);
        if (url.includes('/highlights/finished')) {
          return jsonResponse({ success: true, matches: [] });
        }
        // Proxied summary reads: /api/espn?path=…/summary&event=…
        if (url.includes('/api/espn?path=') && url.includes('/summary')) {
          return jsonResponse({
            videos: [
              {
                headline: 'Arsenal 2-1 Chelsea Highlights',
                thumbnail: 'https://a.espncdn.com/motion/thumb.jpg',
                duration: 300,
                links: { source: { href: 'https://media.video-cdn.espn.com/motion/ars-che.mp4' } },
              },
            ],
          });
        }
        return jsonResponse({ success: true, highlights: [] });
      }),
    );

    render(<MemoryRouter><HighlightsPage /></MemoryRouter>);

    fireEvent.click(await screen.findByRole('button', { name: /Find match highlights/i }));

    const dialog = await screen.findByRole('dialog');
    const player = dialog.querySelector('video') as HTMLVideoElement;
    expect(player).toBeTruthy();
    expect(player.getAttribute('src')).toBe('https://media.video-cdn.espn.com/motion/ars-che.mp4');
    // ESPN reads are proxied now, so the browser requests our own origin.
    expect(
      seen.some(
        (u) =>
          u.includes('/api/espn?path=site/v2/sports/soccer/eng.1/summary') &&
          u.includes('event=401879276'),
      ),
    ).toBe(true);
  });

  it('offers a YouTube search deep link when neither source has clips', async () => {
    fetchEspnMock.mockResolvedValue({ matches: [live()], leaguesServed: 1 });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/highlights/finished')) {
          return jsonResponse({ success: true, matches: [] });
        }
        // Proxied summary reads: /api/espn?path=…/summary&event=…
        if (url.includes('/api/espn?path=') && url.includes('/summary')) {
          return jsonResponse({ videos: [] });
        }
        return jsonResponse({ success: true, highlights: [] });
      }),
    );

    render(<MemoryRouter><HighlightsPage /></MemoryRouter>);

    fireEvent.click(await screen.findByRole('button', { name: /Find match highlights/i }));

    const dialog = await screen.findByRole('dialog');
    const searchLink = within(dialog).getByRole('link', { name: /Search on YouTube/i }) as HTMLAnchorElement;
    expect(searchLink.href).toContain('youtube.com/results?search_query=');
    expect(decodeURIComponent(searchLink.href)).toContain('Arsenal Chelsea highlights Premier League');
    expect(searchLink.target).toBe('_blank');
  });
});

describe('HighlightsPage ESPN rail play button', () => {
  it('plays an ESPN rail clip through the shared player', async () => {
    fetchEspnMock.mockResolvedValue({ matches: [live()], leaguesServed: 1 });
    vi.mocked(fetchEspnVideoHighlights).mockResolvedValue([
      {
        id: 'espn-eng.1-777',
        title: 'Arsenal v Chelsea — All Goals',
        leagueSlug: 'eng.1',
        leagueLabel: 'Premier League',
        teamLabels: ['Arsenal', 'Chelsea'],
        link: 'https://www.espn.com/soccer/video-clip/_/id/777',
        image: 'https://a.espncdn.com/i/leaguelogos/soccer/500/12.png',
        clipApiHref: 'https://content.core.api.espn.com/v1/video/clips/777',
      },
    ]);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).includes('/highlights/finished')
          ? jsonResponse({ success: true, matches: [] })
          : jsonResponse({ success: true, highlights: [] }),
      ),
    );
    // The page resolves the clip's playable file lazily via the clip-record
    // API client — hand it the resolved media.
    vi.mocked(fetchEspnClipVideos).mockResolvedValue([
      {
        title: 'Arsenal v Chelsea — All Goals',
        url: 'https://media.video-cdn.espn.com/motion/all-goals.mp4',
        duration: '2:08',
        category: 'match-highlights',
      },
    ]);

    render(<MemoryRouter><HighlightsPage /></MemoryRouter>);

    // The rail card exposes a play button (not just a link to ESPN).
    fireEvent.click(
      await screen.findByRole('button', { name: /Play Arsenal v Chelsea — All Goals/i }),
    );

    // The clip's media plays in the same modal player the match cards use.
    const dialog = await screen.findByRole('dialog');
    const player = dialog.querySelector('video') as HTMLVideoElement;
    expect(player).toBeTruthy();
    expect(player.getAttribute('src')).toBe('https://media.video-cdn.espn.com/motion/all-goals.mp4');
    expect(dialog.textContent).toContain('Premier League');
    expect(vi.mocked(fetchEspnClipVideos)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(fetchEspnClipVideos).mock.calls[0][0]).toMatchObject({
      id: 'espn-eng.1-777',
      clipApiHref: 'https://content.core.api.espn.com/v1/video/clips/777',
    });
  });

  it('offers the ESPN clip page when no media file is published yet', async () => {
    fetchEspnMock.mockResolvedValue({ matches: [live()], leaguesServed: 1 });
    vi.mocked(fetchEspnVideoHighlights).mockResolvedValue([
      {
        id: 'espn-esp.1-888',
        title: 'Real Madrid v Girona — Recap',
        leagueSlug: 'esp.1',
        leagueLabel: 'La Liga',
        teamLabels: ['Real Madrid', 'Girona'],
        link: 'https://www.espn.com/soccer/video-clip/_/id/888',
        image: 'https://a.espncdn.com/i/leaguelogos/soccer/500/88.png',
      },
    ]);
    vi.mocked(fetchEspnClipVideos).mockResolvedValue([]);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).includes('/highlights/finished')
          ? jsonResponse({ success: true, matches: [] })
          : jsonResponse({ success: true, highlights: [] }),
      ),
    );

    render(<MemoryRouter><HighlightsPage /></MemoryRouter>);
    fireEvent.click(
      await screen.findByRole('button', { name: /Play Real Madrid v Girona — Recap/i }),
    );

    // No playable file → the player links out to the ESPN clip page.
    const dialog = await screen.findByRole('dialog');
    const openLink = within(dialog).getByRole('link', { name: /Open in new tab/i }) as HTMLAnchorElement;
    expect(openLink.href).toBe('https://www.espn.com/soccer/video-clip/_/id/888');
    expect(openLink.target).toBe('_blank');
  });
});

describe('HighlightsPage clip playlist', () => {
  it('offers a filmstrip of all playable clips and swaps the player', async () => {
    fetchEspnMock.mockResolvedValue({ matches: [live()], leaguesServed: 1 });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).includes('/highlights/finished')
          ? jsonResponse({
              success: true,
              matches: [
                {
                  id: 'provider-1',
                  homeTeam: 'Arsenal',
                  awayTeam: 'Chelsea',
                  league: 'Premier League',
                  videos: [
                    { title: 'Match Highlights', url: 'https://youtu.be/first', duration: '6:12' },
                    { title: 'All Goals', url: 'https://youtu.be/second', duration: '2:40' },
                  ],
                },
              ],
            })
          : jsonResponse({ success: true, highlights: [] }),
      ),
    );

    render(<MemoryRouter><HighlightsPage /></MemoryRouter>);

    const playButton = await screen.findByRole('button', {
      name: /Play Match Highlights for Arsenal versus Chelsea/i,
    });
    fireEvent.click(playButton);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByTitle('Match Highlights').getAttribute('src')).toBe(
      'https://www.youtube.com/embed/first',
    );

    // The second clip sits in the filmstrip; selecting it swaps the player.
    const allGoals = within(dialog).getByRole('button', { name: /Play clip: All Goals/i });
    fireEvent.click(allGoals);
    expect(within(dialog).queryByTitle('Match Highlights')).toBeNull();
    const frame = within(dialog).getByTitle('All Goals') as HTMLIFrameElement;
    expect(frame.getAttribute('src')).toBe('https://www.youtube.com/embed/second');

    // A copy-clip-link affordance is offered for this fixture.
    expect(within(dialog).getByRole('button', { name: /Copy clip link/i })).toBeTruthy();
  });

  it('re-opens the exact clip from a ?match=&clip= deep link', async () => {
    fetchEspnMock.mockResolvedValue({ matches: [live()], leaguesServed: 1 });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).includes('/highlights/finished')
          ? jsonResponse({
              success: true,
              matches: [
                // Provider-only fixture (no matching ESPN final) keeps its own id.
                {
                  id: 'provider-1',
                  homeTeam: 'Everton',
                  awayTeam: 'Fulham',
                  league: 'Premier League',
                  videos: [
                    { title: 'Match Highlights', url: 'https://youtu.be/first' },
                    { title: 'All Goals', url: 'https://youtu.be/second' },
                  ],
                },
              ],
            })
          : jsonResponse({ success: true, highlights: [] }),
      ),
    );

    render(
      <MemoryRouter initialEntries={[`/highlights?match=provider-1&clip=${encodeURIComponent('https://youtu.be/second')}`]}>
        <HighlightsPage />
      </MemoryRouter>,
    );

    // No click needed — the deep-linked clip is already playing.
    const dialog = await screen.findByRole('dialog');
    const frame = within(dialog).getByTitle('All Goals') as HTMLIFrameElement;
    expect(frame.getAttribute('src')).toBe('https://www.youtube.com/embed/second');
  });
});
