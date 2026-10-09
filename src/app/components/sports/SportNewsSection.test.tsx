import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { fetchEspnNews } from '@/app/services/espnNews';
import { SportNewsSection } from './SportNewsSection';

vi.mock('@/app/services/espnNews', () => ({
  fetchEspnNews: vi.fn(async () => ({ articles: [], leaguesServed: 0 })),
  ESPN_NEWS_LEAGUES_BY_SPORT: {
    soccer: [],
    basketball: [],
    football: [],
    baseball: [],
    hockey: [{ path: 'hockey/nhl', slug: 'nhl', code: 'NHL', label: 'NHL' }],
    tennis: [],
  },
}));

const fetchEspnNewsMock = vi.mocked(fetchEspnNews);

function renderSection() {
  return render(
    <MemoryRouter>
      <SportNewsSection sport="hockey" title="NHL News" />
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('SportNewsSection', () => {
  it('heads the section with the given title and only that sport’s stories', async () => {
    renderSection();

    expect(screen.getByRole('heading', { level: 2, name: 'NHL News' })).toBeDefined();
    expect(
      await screen.findByText('Oilers and Avalanche Set for Western Conference Showdown'),
    ).toBeDefined();
    expect(screen.getByText('Maple Leafs Power Play Stays Red-Hot in Win Over Bruins')).toBeDefined();
    // Another sport's stories stay out.
    expect(screen.queryByText(/Lakers-Celtics Rivalry/)).toBeNull();
    expect(screen.queryByText(/Derby della Madonnina/)).toBeNull();
  });

  it('labels the fallback list as demo news', async () => {
    renderSection();
    const badge = await screen.findByRole('status');
    expect(badge.textContent).toMatch(/demo news/i);
  });

  it('opens live ESPN stories in the on-site reader, not a new tab', async () => {
    fetchEspnNewsMock.mockResolvedValue({
      articles: [
        {
          id: 9001,
          title: 'Live hockey story',
          excerpt: 'Fresh from ESPN.',
          image: 'https://cdn.example/live.jpg',
          category: 'NHL',
          author: 'ESPN',
          time: '10 minutes ago',
          readTime: '2 min read',
          url: 'https://www.espn.com/nhl/story/_/id/9001',
          leagueCode: 'NHL',
          league: 'NHL',
        },
      ],
      leaguesServed: 1,
    });
    renderSection();

    const card = await screen.findByRole('link', { name: 'Read "Live hockey story"' });
    expect(card.getAttribute('href')).toBe('/sports-news/9001?sport=hockey');
    expect(card.getAttribute('target')).toBeNull();
    // The live list replaces the seeds.
    expect(screen.queryByText(/Western Conference Showdown/)).toBeNull();
  });

  it('links onward to the full sports-news page', () => {
    renderSection();
    const more = screen.getByRole('link', { name: /more sports news/i });
    expect(more.getAttribute('href')).toBe('/sports-news');
  });

  it('dates the rail once the live feed answers', async () => {
    fetchEspnNewsMock.mockResolvedValue({
      articles: [
        {
          id: 9002,
          title: 'Live hockey story',
          excerpt: 'Fresh from ESPN.',
          image: 'https://cdn.example/live.jpg',
          category: 'NHL',
          author: 'ESPN',
          time: '10 minutes ago',
          readTime: '2 min read',
          url: 'https://www.espn.com/nhl/story/_/id/9002',
          leagueCode: 'NHL',
          league: 'NHL',
        },
      ],
      leaguesServed: 1,
    });
    renderSection();

    expect(await screen.findByText(/Updated (just now|\d+ min ago)/)).toBeDefined();
  });

  it('never dates the demo fallback', async () => {
    // Empty live feed — the hook serves the seeds.
    fetchEspnNewsMock.mockResolvedValue({ articles: [], leaguesServed: 0 });
    renderSection();

    const badge = await screen.findByRole('status');
    expect(badge.textContent).toMatch(/demo news/i);
    // Seeds are undated on purpose: a "just now" stamp would present the
    // demo list as breaking news.
    expect(screen.queryByText(/^Updated /)).toBeNull();
  });
});
