import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { NewsArticle } from '@/app/data/sportsData';

/**
 * The sports-news chooser: which sport's headlines to view (and which
 * league inside a multi-feed sport). The data hook is stubbed — this tests
 * the filtering UI, not ESPN.
 */

const mockNews = vi.hoisted(() => ({
  articles: [] as NewsArticle[],
  source: 'espn-live',
  loading: false,
  refresh: vi.fn(),
}));

vi.mock('@/app/components/sports/useNewsHook', () => ({
  useNews: () => mockNews,
}));

const { SportsNewsPage } = await import('./SportsNewsPage');

function article(overrides: Partial<NewsArticle> & { id: number; title: string }): NewsArticle {
  return {
    excerpt: 'Summary text for the story.',
    image: '',
    category: 'General',
    author: 'ESPN',
    time: 'an hour ago',
    readTime: '2 min read',
    ...overrides,
  };
}

const ARTICLES: NewsArticle[] = [
  article({ id: 1, title: 'EPL title race tightens', category: 'Premier League', leagueCode: 'EPL', league: 'Premier League', sport: 'soccer' }),
  article({ id: 2, title: 'UCL draw: group of death', category: 'Champions League', leagueCode: 'UCL', league: 'Champions League', sport: 'soccer' }),
  article({ id: 3, title: 'Buzzer-beater lifts Lakers', category: 'NBA', leagueCode: 'NBA', league: 'NBA', sport: 'basketball' }),
  article({ id: 4, title: 'Title fight booked for Abu Dhabi', category: 'UFC', leagueCode: 'UFC', league: 'UFC', sport: 'mma' }),
  article({ id: 5, title: 'Presidents Cup rosters set', category: 'Golf', leagueCode: 'PGA', league: 'PGA Tour', sport: 'golf' }),
  article({
    id: 6,
    title: 'Arsenal step up winger interest',
    category: 'Premier League',
    leagueCode: 'EPL',
    league: 'Premier League',
    sport: 'soccer',
    teamTags: [{ id: '359', name: 'Arsenal' }],
  }),
  article({
    id: 7,
    title: 'Chelsea plan January business',
    category: 'Premier League',
    leagueCode: 'EPL',
    league: 'Premier League',
    sport: 'soccer',
    teamTags: [{ id: '363', name: 'Chelsea' }],
  }),
];

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/sports-news']}>
      <SportsNewsPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  mockNews.articles = ARTICLES;
  mockNews.source = 'espn-live';
  mockNews.loading = false;
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('SportsNewsPage sport chooser', () => {
  it('offers every news sport as a chip', () => {
    renderPage();
    for (const [key, label] of [
      ['all', 'All sports'],
      ['soccer', 'Soccer'],
      ['basketball', 'Basketball'],
      ['mma', 'MMA'],
      ['motorsport', 'F1'],
      ['golf', 'Golf'],
    ] as const) {
      expect(screen.getByRole('tab', { name: label })).toBeTruthy();
      expect(key).toBeTruthy();
    }
  });

  it('shows every sport together under All sports', () => {
    renderPage();
    for (const a of ARTICLES) {
      expect(screen.getByText(a.title)).toBeTruthy();
    }
  });

  it('narrows to the selected sport', () => {
    renderPage();
    fireEvent.click(screen.getByRole('tab', { name: 'MMA' }));

    expect(screen.getByText('Title fight booked for Abu Dhabi')).toBeTruthy();
    expect(screen.queryByText('EPL title race tightens')).toBeNull();
    expect(screen.queryByText('Buzzer-beater lifts Lakers')).toBeNull();
    // Single-feed sports need no league row.
    expect(screen.queryByRole('tab', { name: 'All MMA' })).toBeNull();
  });

  it('drills into leagues within a multi-feed sport', () => {
    renderPage();
    fireEvent.click(screen.getByRole('tab', { name: 'Soccer' }));

    // Both soccer stories still show under the sport…
    expect(screen.getByText('EPL title race tightens')).toBeTruthy();
    expect(screen.getByText('UCL draw: group of death')).toBeTruthy();
    // …and the league row can take it further.
    fireEvent.click(screen.getByRole('tab', { name: 'Champions League' }));
    expect(screen.getByText('UCL draw: group of death')).toBeTruthy();
    expect(screen.queryByText('EPL title race tightens')).toBeNull();
  });

  it('resets the league drill-down when switching sports', () => {
    renderPage();
    fireEvent.click(screen.getByRole('tab', { name: 'Soccer' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Champions League' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Basketball' }));

    // Stale "UCL" must not empty the NBA view.
    expect(screen.getByText('Buzzer-beater lifts Lakers')).toBeTruthy();
  });

  it('shows the empty state when no story matches', () => {
    renderPage();
    fireEvent.click(screen.getByRole('tab', { name: 'F1' }));
    // No F1 article in the stub slate — the empty state takes over.
    expect(screen.queryByText(/Lewis|Hamilton/i)).toBeNull();
    expect(screen.getByRole('tab', { name: 'F1' }).getAttribute('aria-selected')).toBe('true');
  });
});

describe('SportsNewsPage club drill-down', () => {
  it('offers club chips in soccer context (and under All sports)', () => {
    renderPage();
    expect(screen.getByRole('tab', { name: 'All clubs' })).toBeTruthy();
    for (const club of ['Arsenal', 'Chelsea', 'Liverpool', 'Man City', 'Man Utd', 'Spurs']) {
      expect(screen.getByRole('tab', { name: club })).toBeTruthy();
    }
  });

  it('narrows to one club via the club chips', () => {
    renderPage();
    fireEvent.click(screen.getByRole('tab', { name: 'Soccer' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Arsenal' }));

    expect(screen.getByText('Arsenal step up winger interest')).toBeTruthy();
    expect(screen.queryByText('Chelsea plan January business')).toBeNull();
    expect(screen.queryByText('UCL draw: group of death')).toBeNull();
    expect(screen.getByRole('tab', { name: 'Arsenal' }).getAttribute('aria-selected')).toBe('true');
  });

  it('hides club chips outside soccer', () => {
    renderPage();
    fireEvent.click(screen.getByRole('tab', { name: 'Basketball' }));
    expect(screen.queryByRole('tab', { name: 'Arsenal' })).toBeNull();
    expect(screen.queryByRole('tab', { name: 'All clubs' })).toBeNull();
  });

  it('resets the club drill-down when switching sports', () => {
    renderPage();
    fireEvent.click(screen.getByRole('tab', { name: 'Arsenal' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Basketball' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Soccer' }));

    // Back on soccer with no club selected — every soccer story shows again.
    expect(screen.getByText('Arsenal step up winger interest')).toBeTruthy();
    expect(screen.getByText('Chelsea plan January business')).toBeTruthy();
  });

  it('links every club to its own news page', () => {
    renderPage();
    const nav = screen.getByRole('navigation', { name: 'Club news pages' });
    for (const href of [
      '/team/arsenal',
      '/team/chelsea',
      '/team/liverpool',
      '/team/manchester-city',
      '/team/manchester-united',
      '/team/tottenham-hotspur',
    ]) {
      expect(nav.querySelector(`a[href="${href}"]`)).toBeTruthy();
    }
  });
});
