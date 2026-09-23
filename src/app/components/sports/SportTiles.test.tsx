import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import SportTiles from './SportTiles';
import { SPORT_LANDINGS, type LiveMatch } from '@/app/data/sportsData';

function m(over: Partial<LiveMatch>): LiveMatch {
  return {
    id: 1,
    sport: 'soccer',
    league: 'Premier League',
    homeTeam: 'Arsenal',
    awayTeam: 'Chelsea',
    homeScore: 2,
    awayScore: 1,
    time: "67'",
    status: 'live',
    homeColor: '#EF0107',
    awayColor: '#034694',
    homeAbbr: 'ARS',
    awayAbbr: 'CHE',
    ...over,
  };
}

function renderTiles(
  matches: LiveMatch[] = [],
  opts: { sport?: (typeof SPORT_LANDINGS)[number]['key'] | 'all'; onSportChange?: (s: never) => void } = {},
) {
  const onSportChange = opts.onSportChange ?? vi.fn();
  render(
    <SportTiles
      matches={matches}
      sport={(opts.sport ?? 'all') as never}
      onSportChange={onSportChange as (s: never) => void}
    />,
  );
  return { onSportChange };
}

afterEach(cleanup);

const tile = (label: string) => screen.getByRole('button', { name: new RegExp(`^${label}`) });

describe('SportTiles', () => {
  it('renders one tile per landing-config sport', () => {
    renderTiles();
    for (const entry of SPORT_LANDINGS) {
      // Short labels (NBA, F1…) double as crest initials, so count ≥ 1.
      expect(screen.getAllByText(entry.label).length, entry.key).toBeGreaterThanOrEqual(1);
    }
    // Quiet sports say so honestly instead of inventing numbers.
    expect(screen.getAllByText('Match day').length).toBe(SPORT_LANDINGS.length);
    expect(
      screen.getAllByText(/No games on the current slate/).length,
    ).toBe(SPORT_LANDINGS.length);
  });

  it('leads tiles with live games and shows real scorelines', () => {
    renderTiles([
      m({ id: 1, leagueLogo: 'https://example.com/pl.png' }),
      m({ id: 2, homeTeam: 'Everton', awayTeam: 'Liverpool', homeAbbr: 'EVE', awayAbbr: 'LIV', homeScore: 0, awayScore: 3, time: "HT" }),
      m({ id: 3, status: 'scheduled', time: '9:00 PM' }),
    ]);
    const soccerTile = tile('Soccer');
    expect(soccerTile.textContent).toContain('2 live');
    expect(soccerTile.textContent).toContain('ARS 2–1 CHE');
    // Up to two rows — the scheduled fixture stays out while live ones lead.
    expect(soccerTile.textContent).not.toContain('ARS v CHE');
    // The league logo rides along when the feed carries one.
    expect(soccerTile.querySelector('img')?.getAttribute('src')).toBe('https://example.com/pl.png');
  });

  it('falls back to upcoming fixtures, then latest results', () => {
    renderTiles([m({ id: 4, status: 'scheduled', time: '8:00 PM' })]);
    expect(tile('Soccer').textContent).toContain('ARS v CHE');
    expect(tile('Soccer').textContent).toContain('1 on the board');

    cleanup();
    renderTiles([m({ id: 5, status: 'final', time: 'FT' })]);
    expect(tile('Soccer').textContent).toContain('ARS 2–1 CHE');
    expect(tile('Soccer').textContent).toContain('FT');
  });

  it('tapping a tile filters the board, tapping it again clears', () => {
    const { onSportChange } = renderTiles();
    fireEvent.click(tile('NBA'));
    expect(onSportChange).toHaveBeenCalledWith('basketball');

    cleanup();
    const second = renderTiles([], { sport: 'basketball' });
    const nbaTile = tile('NBA');
    expect(nbaTile.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(nbaTile);
    expect(second.onSportChange).toHaveBeenCalledWith('all');
  });

  it('uses the sport tint when no league logo exists, and labels tiles accessibly', () => {
    renderTiles([m({ id: 6, sport: 'mma', league: 'UFC' })]);
    const mma = tile('UFC');
    // Crest box falls back to initials on the configured tint colour.
    const crest = mma.querySelector('span[aria-hidden]');
    expect(crest?.textContent).toBe('UFC');
    expect(crest?.getAttribute('style')).toContain('background-color');
  });
});
