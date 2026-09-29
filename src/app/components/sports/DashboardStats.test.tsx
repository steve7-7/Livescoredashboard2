import React from 'react';
import { afterEach, describe, it, expect } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import StatsBar from './StatsBar';
import QuickLinks from './QuickLinks';

afterEach(cleanup);
import { ESPN_MATCH_LEAGUES } from '@/app/services/espnMatches';
import type { LiveMatch } from '@/app/data/sportsData';

function m(over: Partial<LiveMatch>): LiveMatch {
  return {
    id: 1,
    sport: 'soccer',
    league: 'Premier League',
    homeTeam: 'Arsenal',
    awayTeam: 'Chelsea',
    homeScore: 0,
    awayScore: 0,
    time: '',
    status: 'live',
    homeColor: '#000',
    awayColor: '#fff',
    homeAbbr: 'ARS',
    awayAbbr: 'CHE',
    ...over,
  };
}

describe('StatsBar', () => {
  it('counts real rows instead of invented marketing figures', () => {
    render(
      <StatsBar
        matches={[
          m({ status: 'live' }),
          m({ id: 2, status: 'halftime' }),
          m({ id: 3, status: 'scheduled' }),
          m({ id: 4, status: 'final' }),
        ]}
      />,
    );
    expect(screen.getByText('In play now').parentElement?.textContent).toContain('2');
    expect(screen.getByText('On the slate').parentElement?.textContent).toContain('1');
    expect(screen.getByText('Competitions tracked').parentElement?.textContent).toContain(
      String(ESPN_MATCH_LEAGUES.length),
    );
    // No fabricated audience stats remain.
    expect(screen.queryByText(/fans online|updates\/min|trending/i)).toBeNull();
  });

  it('degrades to honest placeholders when the slate is empty and keeps stat tiles compact on phones', () => {
    const { container } = render(<StatsBar matches={[]} />);
    const grid = container.querySelector('.grid.grid-cols-2');
    expect(grid).not.toBeNull();
    expect(grid?.className).toContain('sm:grid-cols-4');
    expect(grid?.className).toContain('gap-2.5');
    expect(screen.getByText('In play now').parentElement?.textContent).toContain('—');
    expect(screen.getByText('Last refresh').parentElement?.textContent).toContain('30s cycle');
  });

  it('labels cached and demo figures instead of calling them live', () => {
    const { unmount } = render(<StatsBar matches={[m({ status: 'live' })]} source="cache" />);
    expect(screen.getByText('Cached in-play')).toBeTruthy();
    expect(screen.getByText('Cache loaded')).toBeTruthy();
    expect(screen.queryByText('In play now')).toBeNull();
    unmount();

    render(<StatsBar matches={[m({ status: 'live' })]} source="fallback-demo" />);
    expect(screen.getByText('Demo matches')).toBeTruthy();
    expect(screen.getByText('Demo loaded')).toBeTruthy();
    expect(screen.queryByText('In play now')).toBeNull();
  });

  it('prints the feed clock when one is supplied', () => {
    render(<StatsBar matches={[]} lastUpdated={new Date(2026, 8, 24, 22, 14).getTime()} />);
    expect(screen.getByText('Last refresh').parentElement?.textContent).toMatch(/10:14|22:14/);
  });
});

describe('QuickLinks', () => {
  it('badges cards with board-derived counts', () => {
    render(
      <MemoryRouter>
        <QuickLinks
          matches={[
            m({ id: 1, espnLeagueSlug: 'soccer/eng.1' }),
            m({ id: 2, espnLeagueSlug: 'soccer/eng.1' }),
            m({ id: 3, sport: 'golf', espnLeagueSlug: 'golf/pga' }),
          ]}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText('2 on the board')).toBeTruthy();
    expect(screen.getByText('1 on the board')).toBeTruthy();
    // Untouched leagues promise nothing: no filler caption, just a quiet slot.
    expect(screen.queryByText('Match-day feed')).toBeNull();
    expect(screen.getAllByRole('link', { name: /Premier League/ })[0].textContent).not.toContain('Match-day feed');
  });

  it('includes the newly wired sports among the shortcuts', () => {
    render(
      <MemoryRouter>
        <QuickLinks matches={[]} />
      </MemoryRouter>,
    );
    for (const name of ['PGA Tour', 'UFC', 'Formula 1']) {
      // The card's accessible name also carries the crest initials and the
      // badge line, so match anywhere in it.
      expect(screen.getByRole('link', { name: new RegExp(name) })).toBeTruthy();
    }
  });

  it('keeps all twelve shortcuts in a keyboard-scrollable narrow-screen strip without a Match Center self-link', () => {
    render(
      <MemoryRouter>
        <QuickLinks matches={[]} />
      </MemoryRouter>,
    );
    const strip = screen.getByRole('region', { name: 'Popular league shortcuts' });
    expect(strip.getAttribute('tabindex')).toBe('0');
    expect(strip.className).toContain('overflow-x-auto');
    expect(strip.querySelectorAll('a')).toHaveLength(12);
    expect(screen.getByRole('link', { name: /Premier League/ }).getAttribute('href')).toBe('/premier-league-live-scores');
    expect(screen.queryByRole('link', { name: /View All/i })).toBeNull();
  });
});
