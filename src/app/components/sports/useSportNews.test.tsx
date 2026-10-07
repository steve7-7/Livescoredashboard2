import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import type { NewsArticle, Sport } from '@/app/data/sportsData';
import { fetchEspnNews } from '@/app/services/espnNews';
import { seedNewsForSport, useSportNews } from './useSportNews';
import type { LeagueTest } from '@/app/hooks/useSportPageMatches';

vi.mock('@/app/services/espnNews', () => ({
  fetchEspnNews: vi.fn(),
  ESPN_NEWS_LEAGUES_BY_SPORT: {
    soccer: [{ path: 'soccer/eng.1', slug: 'eng.1', code: 'EPL', label: 'Premier League' }],
    basketball: [{ path: 'basketball/nba', slug: 'nba', code: 'NBA', label: 'NBA' }],
    football: [],
    baseball: [],
    hockey: [],
    tennis: [],
  },
}));

const fetchEspnNewsMock = vi.mocked(fetchEspnNews);

function article(overrides: Partial<NewsArticle> = {}): NewsArticle {
  return {
    id: 8001,
    title: 'Lakers Land Durant in Blockbuster Trade',
    excerpt: 'Los Angeles pulled off the move of the summer.',
    image: 'https://cdn.example/lakers.jpg',
    category: 'NBA',
    author: 'ESPN',
    time: '1 hour ago',
    readTime: '3 min read',
    url: 'https://www.espn.com/nba/story/_/id/8001',
    leagueCode: 'NBA',
    league: 'NBA',
    ...overrides,
  };
}

function Probe({
  sport,
  leagueTest,
  strictLeague,
}: {
  sport: Exclude<Sport, 'all'>;
  leagueTest?: LeagueTest;
  strictLeague?: boolean;
}) {
  const { articles, source, loading, updatedAt } = useSportNews(sport, leagueTest, { strictLeague });
  return (
    <div
      data-testid="probe"
      data-source={source}
      data-loading={String(loading)}
      data-updated={updatedAt == null ? 'none' : 'set'}
    >
      {articles.map((a) => (
        <span key={a.id} data-testid={`article-${a.id}`}>
          {a.title}
        </span>
      ))}
    </div>
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('seedNewsForSport', () => {
  it('covers every sport with at least two fallback articles', () => {
    for (const sport of [
      'football',
      'basketball',
      'soccer',
      'baseball',
      'tennis',
      'hockey',
      'golf',
      'mma',
      'motorsport',
    ] as const) {
      expect(seedNewsForSport(sport).length, sport).toBeGreaterThanOrEqual(2);
    }
  });
});

describe('useSportNews', () => {
  it('paints the sport’s seeds instantly, then replaces them with live headlines', async () => {
    fetchEspnNewsMock.mockResolvedValue({ articles: [article()], leaguesServed: 1 });
    render(<Probe sport="basketball" />);

    // Seeds paint on the first render, before the feed resolves.
    expect(screen.getByTestId('probe').textContent).toContain('Lakers-Celtics Rivalry');

    const probe = await screen.findByTestId('probe');
    await waitFor(() => expect(probe.dataset.source).toBe('espn-live'));
    expect(probe.textContent).toContain('Lakers Land Durant in Blockbuster Trade');
    expect(probe.textContent).not.toContain('Lakers-Celtics Rivalry');
    // The sport's own league set is what gets polled.
    expect(fetchEspnNewsMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.arrayContaining([expect.objectContaining({ path: 'basketball/nba' })]),
    );
  });

  it('never hits the network for a sport with no news feed', async () => {
    fetchEspnNewsMock.mockResolvedValue({ articles: [article()], leaguesServed: 1 });
    render(<Probe sport="tennis" />);

    const probe = await screen.findByTestId('probe');
    await waitFor(() => expect(probe.dataset.source).toBe('fallback-demo'));
    expect(fetchEspnNewsMock).not.toHaveBeenCalled();
    expect(probe.textContent).toContain('Alcaraz and Djokovic');
  });

  it('narrows live headlines to one competition when asked', async () => {
    fetchEspnNewsMock.mockResolvedValue({
      articles: [
        article({ id: 8001, title: 'Premier League story', league: 'Premier League' }),
        article({ id: 8002, title: 'La Liga story', league: 'La Liga' }),
      ],
      leaguesServed: 1,
    });
    const eplOnly: LeagueTest = (league) => league.toLowerCase().includes('premier league');
    render(<Probe sport="soccer" leagueTest={eplOnly} />);

    const probe = await screen.findByTestId('probe');
    await waitFor(() => expect(probe.dataset.source).toBe('espn-live'));
    expect(probe.textContent).toContain('Premier League story');
    expect(probe.textContent).not.toContain('La Liga story');
  });

  it('prefers the whole sport’s live list over an empty competition slice', async () => {
    fetchEspnNewsMock.mockResolvedValue({
      articles: [article({ id: 8002, title: 'La Liga story', league: 'La Liga' })],
      leaguesServed: 1,
    });
    const eplOnly: LeagueTest = (league) => league.toLowerCase().includes('premier league');
    render(<Probe sport="soccer" leagueTest={eplOnly} />);

    // Nothing is tagged for the league — show the sport's live list rather
    // than an empty section.
    const probe = await screen.findByTestId('probe');
    await waitFor(() => expect(probe.dataset.source).toBe('espn-live'));
    expect(probe.textContent).toContain('La Liga story');
  });

  it('falls back to seeds when the feed fails', async () => {
    fetchEspnNewsMock.mockRejectedValue(new TypeError('Failed to fetch'));
    render(<Probe sport="basketball" />);

    const probe = await screen.findByTestId('probe');
    await waitFor(() => expect(probe.dataset.source).toBe('fallback-demo'));
    expect(probe.textContent).toContain('Lakers-Celtics Rivalry');
  });

  it('keeps the competition even when that leaves the section empty', async () => {
    fetchEspnNewsMock.mockResolvedValue({
      articles: [article({ id: 8002, title: 'La Liga story', league: 'La Liga' })],
      leaguesServed: 1,
    });
    const nbaOnly: LeagueTest = (league) => /\bnba\b/i.test(league) && !/wnba/i.test(league);
    render(<Probe sport="basketball" leagueTest={nbaOnly} strictLeague />);

    // Headed "NBA News": a non-NBA story must not appear under that heading.
    const probe = await screen.findByTestId('probe');
    await waitFor(() => expect(probe.dataset.source).toBe('espn-live'));
    expect(probe.textContent).toBe('');
  });

  it('dates the live list, and refuses to date the seeds', async () => {
    fetchEspnNewsMock.mockResolvedValue({ articles: [article()], leaguesServed: 1 });
    render(<Probe sport="basketball" />);

    const probe = await screen.findByTestId('probe');
    await waitFor(() => expect(probe.dataset.source).toBe('espn-live'));
    expect(probe.dataset.updated).toBe('set');
  });

  it('reports no timestamp for a sport served from seeds', async () => {
    render(<Probe sport="tennis" />);

    const probe = await screen.findByTestId('probe');
    await waitFor(() => expect(probe.dataset.source).toBe('fallback-demo'));
    expect(probe.dataset.updated).toBe('none');
  });
});
