import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import type { NewsArticle } from '@/app/data/sportsData';
import { fetchEspnNews } from '@/app/services/espnNews';

vi.mock('@/app/services/espnNews', () => ({
  fetchEspnNews: vi.fn(),
  ESPN_NEWS_LEAGUES_BY_SPORT: {
    soccer: [{ path: 'soccer/eng.1', slug: 'eng.1', code: 'EPL', label: 'Premier League' }],
    basketball: [{ path: 'basketball/nba', slug: 'nba', code: 'NBA', label: 'NBA' }],
    football: [],
    baseball: [],
    hockey: [{ path: 'hockey/nhl', slug: 'nhl', code: 'NHL', label: 'NHL' }],
    tennis: [],
  },
}));

const { ArticleReaderPage } = await import('./ArticleReaderPage');

const fetchEspnNewsMock = vi.mocked(fetchEspnNews);

function liveArticle(overrides: Partial<NewsArticle> = {}): NewsArticle {
  return {
    id: 9001,
    title: 'Live hockey story',
    excerpt: 'The complete summary, shown on-site.',
    image: 'https://cdn.example/live.jpg',
    category: 'NHL',
    author: 'ESPN',
    time: '10 minutes ago',
    readTime: '2 min read',
    url: 'https://www.espn.com/nhl/story/_/id/9001',
    leagueCode: 'NHL',
    league: 'NHL',
    ...overrides,
  };
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/sports-news/:id" element={<ArticleReaderPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('ArticleReaderPage', () => {
  it('renders a demo story in full with no outbound link', async () => {
    fetchEspnNewsMock.mockResolvedValue({ articles: [], leaguesServed: 0 });
    renderAt('/sports-news/9?sport=hockey');

    const heading = await screen.findByRole('heading', {
      level: 1,
      name: 'Oilers and Avalanche Set for Western Conference Showdown',
    });
    expect(heading).toBeDefined();
    // The full on-site body, not just the excerpt.
    expect(screen.getByText(/McDavid and MacKinnon renew their rivalry/)).toBeDefined();
    expect(screen.getByText(/Puck drop is at 7 PM/)).toBeDefined();
    expect(screen.getByText('Demo story')).toBeDefined();
    // Nothing bounces the reader to ESPN.
    expect(screen.queryByRole('link', { name: /complete article on ESPN/i })).toBeNull();
    expect(document.title).toContain('Oilers and Avalanche');
  });

  it('shows the complete ESPN summary with one labeled link to the full text', async () => {
    fetchEspnNewsMock.mockResolvedValue({
      articles: [
        liveArticle(),
        liveArticle({ id: 9002, title: 'Second hockey story', url: 'https://www.espn.com/nhl/story/_/id/9002' }),
      ],
      leaguesServed: 1,
    });
    renderAt('/sports-news/9001?sport=hockey');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Live hockey story' }),
    ).toBeDefined();
    expect(screen.getByText('The complete summary, shown on-site.')).toBeDefined();
    expect(screen.getByText('ESPN summary')).toBeDefined();

    const outbound = screen.getByRole('link', { name: /complete article on ESPN/i });
    expect(outbound.getAttribute('href')).toBe('https://www.espn.com/nhl/story/_/id/9001');
    expect(outbound.getAttribute('target')).toBe('_blank');

    // …and keeps the reader on-site with related stories.
    expect(screen.getByRole('heading', { name: 'Related stories' })).toBeDefined();
    const related = screen.getByRole('link', { name: /Second hockey story/ });
    expect(related.getAttribute('href')).toBe('/sports-news/9002?sport=hockey');
    // Related stories carry a thumbnail.
    expect(related.querySelector('img[src="https://cdn.example/live.jpg"]')).not.toBeNull();
  });

  it('renders a placeholder thumb for related stories without an image', async () => {
    fetchEspnNewsMock.mockResolvedValue({ articles: [], leaguesServed: 0 });
    // Seed story 9's related pool is the imageless hockey seeds.
    renderAt('/sports-news/9?sport=hockey');

    await screen.findByRole('heading', { level: 1 });
    const related = screen.getByRole('link', { name: /Maple Leafs Power Play/ });
    expect(related.querySelector('img')).toBeNull();
    expect(related.textContent).toContain('Maple Leafs Power Play');
  });

  it('scopes the feed request to the hinted sport', async () => {
    fetchEspnNewsMock.mockResolvedValue({ articles: [], leaguesServed: 0 });
    renderAt('/sports-news/9?sport=hockey');

    await screen.findByRole('heading', { level: 1 });
    expect(fetchEspnNewsMock).toHaveBeenCalledTimes(1);
    expect(fetchEspnNewsMock).toHaveBeenCalledWith(
      undefined,
      expect.arrayContaining([expect.objectContaining({ path: 'hockey/nhl' })]),
    );
  });

  it('explains a missing story instead of rendering nothing', async () => {
    fetchEspnNewsMock.mockResolvedValue({ articles: [], leaguesServed: 0 });
    renderAt('/sports-news/424242?sport=hockey');

    expect(await screen.findByText('Story not found')).toBeDefined();
    expect(screen.getByRole('link', { name: /all sports news/i }).getAttribute('href')).toBe(
      '/sports-news',
    );
  });
});
