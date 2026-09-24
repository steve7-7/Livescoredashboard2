import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import SportNewsRail from './SportNewsRail';
import SportTiles from './SportTiles';
import { fetchEspnNews } from '@/app/services/espnNews';
import {
  PIN_STORAGE_KEY,
  readPinnedSports,
} from '@/app/hooks/usePinnedSports';
import { SPORT_LANDINGS, type NewsArticle } from '@/app/data/sportsData';

vi.mock('@/app/services/espnNews', () => ({
  fetchEspnNews: vi.fn(),
  // One feed per sport so every column hits the (mocked) network; the rail
  // itself decides what to show from whatever the desk returns.
  ESPN_NEWS_LEAGUES_BY_SPORT: {
    soccer: [{ path: 'soccer/eng.1', slug: 'eng.1', code: 'EPL', label: 'Premier League desk' }],
    basketball: [{ path: 'basketball/nba', slug: 'nba', code: 'NBA', label: 'NBA desk' }],
    football: [{ path: 'football/nfl', slug: 'nfl', code: 'NFL', label: 'NFL desk' }],
    baseball: [{ path: 'baseball/mlb', slug: 'mlb', code: 'MLB', label: 'MLB desk' }],
    hockey: [{ path: 'hockey/nhl', slug: 'nhl', code: 'NHL', label: 'NHL desk' }],
    tennis: [{ path: 'tennis/atp', slug: 'atp', code: 'ATP', label: 'ATP desk' }],
    golf: [{ path: 'golf/pga', slug: 'pga', code: 'PGA', label: 'PGA desk' }],
    mma: [{ path: 'mma/ufc', slug: 'ufc', code: 'UFC', label: 'UFC desk' }],
    motorsport: [{ path: 'racing/f1', slug: 'f1', code: 'F1', label: 'F1 desk' }],
  },
}));

const fetchEspnNewsMock = vi.mocked(fetchEspnNews);

function liveArticle(sportLabel: string): NewsArticle {
  return {
    id: 9100,
    title: `LIVE: ${sportLabel} desk update`,
    excerpt: 'Breaking from the feed.',
    image: '',
    category: sportLabel,
    author: 'ESPN',
    time: '5 minutes ago',
    readTime: '2 min read',
    url: 'https://www.espn.com/example',
    leagueCode: 'EPL',
    league: sportLabel,
  };
}

function renderRail() {
  return render(
    <MemoryRouter>
      <SportNewsRail />
    </MemoryRouter>,
  );
}

function railOrder(): string[] {
  const list = screen.getByTestId('news-rail-list');
  return Array.from(list.children).map((li) => li.getAttribute('data-testid') ?? '');
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.clearAllMocks();
});

describe('SportNewsRail', () => {
  it('gives every landing sport a column seeded from the demo slate', () => {
    fetchEspnNewsMock.mockReturnValue(new Promise(() => {})); // never resolves: seeds stay
    renderRail();
    for (const entry of SPORT_LANDINGS) {
      expect(screen.getByTestId(`news-col-${entry.key}`), entry.key).toBeTruthy();
    }
    // Golf's seeded Presidents Cup story paints before any network reply.
    expect(screen.getByTestId('news-col-golf').textContent).toContain('Medinah Matchplay');
    // Headlines open in the on-site reader, tagged with the sport.
    const link = screen.getByText('Medinah Matchplay: Presidents Cup Pairings Put Home Side on the Clock').closest('a');
    expect(link?.getAttribute('href')).toMatch(/^\/sports-news\/\d+\?sport=golf$/);
  });

  it('replaces seeds with live headlines and flips the source badge', async () => {
    fetchEspnNewsMock.mockImplementation((_signal, leagues) =>
      Promise.resolve({
        articles: [liveArticle(`${(leagues as Array<{ label: string }>)[0].label}`)],
        leaguesServed: 1,
      }),
    );
    renderRail();
    const golfCol = screen.getByTestId('news-col-golf');
    await waitFor(() => {
      expect(golfCol.textContent).toContain('LIVE: PGA desk');
    });
    expect(golfCol.textContent).toContain('Live');
    // Seed story is gone once live copy arrived.
    expect(golfCol.textContent).not.toContain('Medinah Matchplay');
  });

  it('falls back to the demo badge when a desk returns nothing', async () => {
    fetchEspnNewsMock.mockResolvedValue({ articles: [], leaguesServed: 0 });
    renderRail();
    await waitFor(() => {
      expect(screen.getByTestId('news-col-soccer').textContent).toContain('Demo');
    });
    // Seeds stay on screen — an empty feed never blanks the rail.
    expect(screen.getByTestId('news-col-soccer').querySelectorAll('a').length).toBeGreaterThan(0);
  });

  it('leads each card with the provider photo when the feed ships one', async () => {
    fetchEspnNewsMock.mockImplementation((_signal, leagues) =>
      Promise.resolve({
        articles: [
          {
            ...liveArticle(`${(leagues as Array<{ label: string }>)[0].label}`),
            image: 'https://a.espncdn.com/photo/2026/0923/lead_1296x729_16-9.jpg',
          },
        ],
        leaguesServed: 1,
      }),
    );
    renderRail();
    const golfCol = screen.getByTestId('news-col-golf');
    await waitFor(() => {
      expect(golfCol.textContent).toContain('LIVE: PGA desk');
    });
    const img = golfCol.querySelector('img');
    expect(img?.getAttribute('src')).toBe('https://a.espncdn.com/photo/2026/0923/lead_1296x729_16-9.jpg');
    // Photos are decorative here — the headline sits right under them.
    expect(img?.getAttribute('alt')).toBe('');
  });

  it('shows the sport band instead of a broken image when no photo exists', async () => {
    fetchEspnNewsMock.mockImplementation((_signal, leagues) =>
      Promise.resolve({
        articles: [liveArticle(`${(leagues as Array<{ label: string }>)[0].label}`)],
        leaguesServed: 1,
      }),
    );
    renderRail();
    const golfCol = screen.getByTestId('news-col-golf');
    await waitFor(() => {
      expect(golfCol.textContent).toContain('LIVE: PGA desk');
    });
    // Empty provider image ⇒ no <img> at all, just the tinted band.
    expect(golfCol.querySelector('img')).toBeNull();
  });

  it('leads with pinned sports, reading the stored order on mount', () => {
    localStorage.setItem(PIN_STORAGE_KEY, JSON.stringify(['motorsport', 'mma']));
    renderRail();
    expect(railOrder().slice(0, 2)).toEqual(['news-col-motorsport', 'news-col-mma']);
  });

  it('reorders live when a tile pin changes the shared preference', () => {
    fetchEspnNewsMock.mockResolvedValue({ articles: [], leaguesServed: 0 });
    render(
      <MemoryRouter>
        <SportTiles matches={[]} sport="all" onSportChange={() => {}} />
        <SportNewsRail />
      </MemoryRouter>,
    );
    expect(railOrder()[0]).toBe('news-col-soccer');

    // Pinning from the mobile chip strip must work too — both renderings
    // share the one pin store. (Chip comes first in DOM order, hence scoping.)
    const chip = screen.getByTestId('sport-chip-motorsport');
    fireEvent.click(within(chip).getByRole('button', { name: 'Pin F1 to top' }));
    expect(railOrder()[0]).toBe('news-col-motorsport');
    expect(readPinnedSports()).toEqual(['motorsport']);

    // Unpinning from the tile restores the editorial order in the rail too.
    const grid = screen.getByTestId('sport-tiles-grid');
    fireEvent.click(within(grid).getByRole('button', { name: 'Unpin F1 from top' }));
    expect(railOrder()[0]).toBe('news-col-soccer');
  });
});
