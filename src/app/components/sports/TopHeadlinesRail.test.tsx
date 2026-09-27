import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { NewsArticle } from '@/app/data/sportsData';
import TopHeadlinesRail from './TopHeadlinesRail';

let newsSource = 'espn-live';
let newsLoading = false;
let articles: NewsArticle[] = [];

vi.mock('./useNewsHook', () => ({
  useNews: () => ({ articles, source: newsSource, loading: newsLoading }),
}));

const article: NewsArticle = {
  id: 9876, title: 'Club announces new manager', excerpt: 'Official announcement.',
  image: 'https://example.com/story.jpg', category: 'Soccer', league: 'Premier League',
  author: 'ESPN', time: '5m ago', readTime: '2 min', sport: 'soccer',
};

function mount() {
  return render(<MemoryRouter><TopHeadlinesRail /></MemoryRouter>);
}

afterEach(() => {
  cleanup();
  newsSource = 'espn-live';
  newsLoading = false;
  articles = [];
});

describe('top headlines rail', () => {
  it('lists story links with their league and keeps the news jump target', () => {
    articles = [article];
    mount();
    expect(screen.getByRole('heading', { name: 'Top headlines' })).toBeTruthy();
    expect(document.getElementById('news')).toBeTruthy();
    const story = screen.getByRole('link', { name: /Club announces new manager/ });
    expect(story.getAttribute('href')).toMatch(/^\/sports-news\/9876/);
    expect(screen.getByRole('link', { name: /More news/ }).getAttribute('href')).toBe('/sports-news');
    expect(screen.queryByText(/Sample headlines/)).toBeNull();
    expect(screen.queryByText(/Example/)).toBeNull();
  });

  it('labels fallback stories as examples instead of live news', () => {
    newsSource = 'fallback-demo';
    articles = [article];
    mount();
    expect(screen.getByText(/Sample headlines — live news is unavailable/)).toBeTruthy();
    expect(screen.getByText(/Example/)).toBeTruthy();
  });

  it('shows honest loading and empty states', () => {
    newsLoading = true;
    mount();
    expect(screen.getByRole('status', { name: 'Loading headlines' })).toBeTruthy();
    cleanup();
    newsLoading = false;
    mount();
    expect(screen.getByText(/Headlines will appear here/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Club announces/ })).toBeNull();
  });
});
