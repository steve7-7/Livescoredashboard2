import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { LiveMatch, NewsArticle } from '@/app/data/sportsData';
import HomeOverview from './HomeOverview';

let newsSource = 'espn-live';
let newsLoading = false;
let articles: NewsArticle[] = [];

vi.mock('./useNewsHook', () => ({
  useNews: () => ({ articles, source: newsSource, loading: newsLoading }),
}));

const match: LiveMatch = {
  id: 1, sport: 'soccer', league: 'Premier League', homeTeam: 'Arsenal', awayTeam: 'Chelsea',
  homeAbbr: 'ARS', awayAbbr: 'CHE', homeColor: '#c8102e', awayColor: '#144481',
  homeScore: 2, awayScore: 1, status: 'live', time: "57'",
};
const article: NewsArticle = {
  id: 9876, title: 'Club announces new manager', excerpt: 'Official announcement.',
  image: 'https://example.com/story.jpg', category: 'Soccer', league: 'Premier League',
  author: 'ESPN', time: '5m ago', readTime: '2 min', sport: 'soccer',
};

function mount(matches: LiveMatch[] = [match], source = 'espn-live', onMatchClick = vi.fn()) {
  return render(<MemoryRouter><HomeOverview matches={matches} source={source} onMatchClick={onMatchClick} /></MemoryRouter>);
}

afterEach(() => {
  cleanup();
  newsSource = 'espn-live';
  newsLoading = false;
  articles = [];
});

describe('home scoreboard and headlines', () => {
  it('shows provider-backed scores and story links with an action to open the match', () => {
    articles = [article];
    const open = vi.fn();
    mount([match, { ...match, id: 2, status: 'final' }], 'espn-live', open);

    expect(screen.getByRole('heading', { name: 'Live matches' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Top headlines' })).toBeTruthy();
    const scores = screen.getByRole('button', { name: /Arsenal 2 to 1 Chelsea/ });
    fireEvent.click(scores);
    expect(open).toHaveBeenCalledWith(match);
    expect(screen.getByRole('link', { name: /View all live scores/ }).getAttribute('href')).toBe('/matches');
    const story = screen.getByRole('link', { name: /Club announces new manager/ });
    expect(story.getAttribute('href')).toMatch(/^\/sports-news\/9876/);
    expect(within(story).getByText('Premier League')).toBeTruthy();
    expect(screen.queryByText(/Sample headlines/)).toBeNull();
  });

  it('labels fallback scores and headlines as examples instead of live facts', () => {
    newsSource = 'fallback-demo';
    articles = [article];
    mount([match], 'fallback-demo');

    expect(screen.getByText('Demo scores')).toBeTruthy();
    expect(screen.getByText(/Sample headlines/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Demo match: Arsenal/ })).toBeTruthy();
    expect(screen.queryByText('Live', { exact: true })).toBeNull();
  });

  it('shows honest empty and loading states without fabricated match rows', () => {
    newsLoading = true;
    mount([], 'loading');
    expect(screen.getByRole('status', { name: 'Checking matches' })).toBeTruthy();
    expect(screen.getByRole('status', { name: 'Loading headlines' })).toBeTruthy();
    cleanup();
    newsLoading = false;
    mount([], 'espn-live');
    expect(screen.getByText('No matches in play right now')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /vs/ })).toBeNull();
  });
});
