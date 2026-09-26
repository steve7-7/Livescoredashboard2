import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { LiveMatch } from '@/app/data/sportsData';

const getPredictions = vi.fn();
const getBetigoloHistory = vi.fn();

vi.mock('@/app/services/footballApi', () => ({
  getPredictions: (...args: unknown[]) => getPredictions(...args),
}));

vi.mock('@/app/services/betigoloApi', () => ({
  getBetigoloHistory: () => getBetigoloHistory(),
}));

import HeroSection, { LiveMatchTicker } from './HeroSection';
import { LiveTickerStrip } from '../LiveTickerStrip';

/**
 * The hero sat on top of the live match ticker.
 *
 * HeroSection is `position: relative` and paints an `absolute inset-0`
 * background image. It also carried `-mt-20`, pulling its box up 80px over
 * whatever rendered above it — on the Dashboard that is LiveTickerStrip, whose
 * container was unpositioned. A positioned element paints above an unpositioned
 * sibling, so the hero's image covered the bottom of the ticker.
 *
 * jsdom performs no layout, so these assert on the declared styles rather than
 * on measured overlap.
 */

afterEach(() => { cleanup(); vi.useRealTimers(); });

const renderHero = (featuredMatches: LiveMatch[] = [], source = 'loading') => render(
  <MemoryRouter>
    <HeroSection featuredMatches={featuredMatches} source={source} onMatchClick={() => {}} />
  </MemoryRouter>,
);

describe('hero does not overlap the ticker', () => {
  it('has no negative top margin pulling it over the preceding element', () => {
    const { container } = renderHero();

    const section = container.querySelector('section');
    expect(section).not.toBeNull();
    // `-mt-20` was the direct cause of the overlap.
    expect(section!.className).not.toMatch(/-mt-\d/);
  });

  it('keeps its background clipped to its own box', () => {
    const { container } = renderHero();

    expect(container.querySelector('section')!.className).toContain('overflow-hidden');
  });
});

describe('hero fallback and navigation', () => {
  const fixture: LiveMatch = {
    id: 404,
    sport: 'soccer',
    league: 'Premier League',
    homeTeam: 'Home FC',
    awayTeam: 'Away FC',
    homeAbbr: '<img src=x onerror=alert(1)>',
    awayAbbr: 'AWY',
    homeLogo: 'https://example.test/broken.png',
    homeColor: '#123456',
    awayColor: '#654321',
    homeScore: 2,
    awayScore: 1,
    status: 'live',
    time: "44'",
  };

  it('keeps the stadium hero and links to scores, upcoming fixtures, and the real email form', () => {
    const { container } = renderHero();
    expect(screen.getByText('Checking live scores')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Explore live matches/i }).getAttribute('href')).toBe('#match-snapshot');
    expect(screen.getByRole('link', { name: /Join for alerts/i }).getAttribute('href')).toBe('#newsletter');
    expect(screen.getByRole('link', { name: /upcoming fixtures/i }).getAttribute('href')).toBe('/matches#upcoming-fixtures');
    expect(container.querySelector('img[src="/home-stadium.jpg"]')?.getAttribute('alt')).toBe('');
    expect(screen.getByText('The next game starts here.')).toBeTruthy();
  });

  it('keeps the match card available on phones and opens the selected match', () => {
    const onMatchClick = vi.fn();
    render(<MemoryRouter><HeroSection featuredMatches={[fixture]} source="espn-live" onMatchClick={onMatchClick} /></MemoryRouter>);
    const card = screen.getByRole('button', { name: /Open match details: Home FC vs Away FC/ });
    expect(card.className).not.toMatch(/\bhidden\b/);
    fireEvent.click(card);
    expect(onMatchClick).toHaveBeenCalledWith(fixture);
  });

  it('features an upcoming fixture over finished results, and labels finished-only slates FINAL', () => {
    const finished = { ...fixture, id: 99, homeTeam: 'Last match', status: 'final' as const, time: 'FT' };
    const upcoming = { ...fixture, id: 100, homeTeam: 'Next match', status: 'scheduled' as const, time: 'Tomorrow' };
    const { rerender } = render(<MemoryRouter><HeroSection featuredMatches={[finished, upcoming]} source="espn-live" onMatchClick={vi.fn()} /></MemoryRouter>);
    expect(screen.getByRole('button', { name: /Open match details: Next match/ })).toBeTruthy();
    expect(screen.getByText('UPCOMING')).toBeTruthy();
    rerender(<MemoryRouter><HeroSection featuredMatches={[finished]} source="espn-live" onMatchClick={vi.fn()} /></MemoryRouter>);
    expect(screen.getByRole('button', { name: /Open match details: Last match/ })).toBeTruthy();
    expect(screen.getByText('FINAL')).toBeTruthy();
    expect(screen.queryByText('UPCOMING')).toBeNull();
  });

  it('never calls cached scores live and counts half-time as in play', () => {
    const { unmount } = renderHero([fixture], 'cache');
    expect(screen.getByText('Cached scores')).toBeTruthy();
    expect(screen.getByText('CACHED')).toBeTruthy();
    expect(screen.queryByText('LIVE')).toBeNull();
    unmount();

    renderHero([{ ...fixture, status: 'halftime' }], 'espn-live');
    expect(screen.getByText('Live now')).toBeTruthy();
    expect(screen.getByText('1 match')).toBeTruthy();
  });

  it('treats provider abbreviations as text after a crest fails, not HTML', () => {
    const { container } = renderHero([fixture], 'fallback-demo');
    fireEvent.error(screen.getByRole('img', { name: 'Home FC' }));

    expect(screen.getByText(fixture.homeAbbr)).toBeTruthy();
    expect(screen.getByText('Demo scores')).toBeTruthy();
    expect(container.querySelector('img[src="x"]')).toBeNull();
  });
});

describe('responsive live match ticker', () => {
  it('uses a phone-safe card width and scrolls to the active card instead of a fixed desktop offset', async () => {
    vi.useFakeTimers();
    const mobileMatch: LiveMatch = {
      id: 404,
      sport: 'soccer',
      league: 'Premier League',
      homeTeam: 'Home FC',
      awayTeam: 'Away FC',
      homeAbbr: 'HOM',
      awayAbbr: 'AWY',
      homeLogo: '',
      awayLogo: '',
      homeColor: '#123456',
      awayColor: '#654321',
      homeScore: 2,
      awayScore: 1,
      status: 'live',
      time: "44'",
    };
    const matches = [mobileMatch, { ...mobileMatch, id: 405, homeTeam: 'Manchester City', awayTeam: 'Tottenham' }];
    const { container } = render(
      <LiveMatchTicker matches={matches} onMatchClick={vi.fn()} />,
    );
    const viewport = container.querySelector('[data-testid="live-match-ticker-viewport"]') as HTMLDivElement;
    const cards = viewport.querySelectorAll('button');
    expect(viewport.className).toContain('snap-x');
    expect(cards[0].className).toContain('w-56');
    expect(cards[0].className).toContain('max-w-full');

    const scrollTo = vi.fn();
    Object.defineProperty(viewport, 'scrollTo', { configurable: true, value: scrollTo });
    vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue({ left: 20 } as DOMRect);
    vi.spyOn(cards[1], 'getBoundingClientRect').mockReturnValue({ left: 254 } as DOMRect);
    viewport.scrollLeft = 15;

    await act(async () => { vi.advanceTimersByTime(3000); });

    expect(scrollTo).toHaveBeenCalledWith({ left: 249, behavior: 'smooth' });
    vi.useRealTimers();
  });
});

describe('ticker strip paints above the hero', () => {
  it('declares positioning and a z-index on its container', async () => {
    // The strip renders null until it has rows, so give the betigolo feed one.
    getBetigoloHistory.mockResolvedValue({
      data: [
        {
          id: 'demo-1',
          home_team: 'Manchester City',
          away_team: 'Liverpool',
          home_score: 2,
          away_score: 1,
          league: 'Premier League',
        },
      ],
      error: null,
      rawResponse: null,
    });
    getPredictions.mockResolvedValue({ data: [] });

    const { container } = render(<LiveTickerStrip />);

    await vi.waitFor(() => {
      expect(container.querySelector('.ticker-strip-container')).not.toBeNull();
    });

    const css = container.querySelector('style')?.textContent ?? '';
    const start = css.indexOf('.ticker-strip-container');
    const end = css.indexOf('.ticker-strip-wrapper');
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);

    const containerRule = css.slice(start, end);
    expect(containerRule).toMatch(/position:\s*relative/);
    expect(containerRule).toMatch(/z-index:\s*\d+/);
  });
});
