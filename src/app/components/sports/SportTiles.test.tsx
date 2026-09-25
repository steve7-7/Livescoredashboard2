import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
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
  const utils = render(
    <MemoryRouter>
      <SportTiles
        matches={matches}
        sport={(opts.sport ?? 'all') as never}
        onSportChange={onSportChange as (s: never) => void}
      />
    </MemoryRouter>,
  );
  return { onSportChange, ...utils };
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const tileEl = (key: string) => screen.getByTestId(`sport-tile-${key}`);
const filterBtn = (key: string, label: string) =>
  within(tileEl(key)).getByRole('button', { name: `Show ${label} matches on the board` });
const pinBtn = (key: string, name: string) => within(tileEl(key)).getByRole('button', { name });

describe('SportTiles', () => {
  it('renders one tile per landing-config sport', () => {
    const { container } = renderTiles();
    for (const entry of SPORT_LANDINGS) {
      expect(tileEl(entry.key), entry.key).toBeTruthy();
    }
    expect(container.querySelectorAll('[data-testid^="sport-tile-"]').length).toBe(
      SPORT_LANDINGS.length,
    );
    // Quiet sports say so honestly instead of inventing numbers.
    expect(screen.getAllByText('Match day').length).toBe(SPORT_LANDINGS.length);
    expect(screen.getAllByText(/No games on the current slate/).length).toBe(
      SPORT_LANDINGS.length,
    );
  });

  it('leads tiles with live games and shows real scorelines', () => {
    renderTiles([
      m({ id: 1, leagueLogo: 'https://example.com/pl.png' }),
      m({
        id: 2,
        homeTeam: 'Everton',
        awayTeam: 'Liverpool',
        homeAbbr: 'EVE',
        awayAbbr: 'LIV',
        homeScore: 0,
        awayScore: 3,
        time: 'HT',
      }),
      m({ id: 3, status: 'scheduled', time: '9:00 PM' }),
    ]);
    const soccer = tileEl('soccer');
    expect(soccer.textContent).toContain('2 live');
    expect(soccer.textContent).toContain('ARS 2–1 CHE');
    // Up to two rows — the scheduled fixture stays out while live ones lead.
    expect(soccer.textContent).not.toContain('ARS v CHE');
    // The league logo rides along when the feed carries one.
    expect(soccer.querySelector('img')?.getAttribute('src')).toBe('https://example.com/pl.png');
  });

  it('falls back to upcoming fixtures, then latest results', () => {
    renderTiles([m({ id: 4, status: 'scheduled', time: '8:00 PM' })]);
    expect(tileEl('soccer').textContent).toContain('ARS v CHE');
    expect(tileEl('soccer').textContent).toContain('1 on the board');

    cleanup();
    renderTiles([m({ id: 5, status: 'final', time: 'FT' })]);
    expect(tileEl('soccer').textContent).toContain('ARS 2–1 CHE');
    expect(tileEl('soccer').textContent).toContain('FT');
  });

  it('tapping the tile filters the board, tapping it again clears', () => {
    const { onSportChange } = renderTiles();
    fireEvent.click(filterBtn('basketball', 'NBA'));
    expect(onSportChange).toHaveBeenCalledWith('basketball');

    cleanup();
    const second = renderTiles([], { sport: 'basketball' });
    const nba = filterBtn('basketball', 'NBA');
    expect(nba.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(nba);
    expect(second.onSportChange).toHaveBeenCalledWith('all');
  });

  it('links the sport name to its hub page', () => {
    renderTiles();
    for (const entry of SPORT_LANDINGS) {
      const link = within(tileEl(entry.key)).getByRole('link', { name: entry.label });
      expect(link.getAttribute('href'), entry.key).toBe(entry.href);
    }
  });

  it('pins a sport to the front and persists the order across renders', () => {
    renderTiles();
    fireEvent.click(pinBtn('motorsport', 'Pin F1 to top'));

    const grid = screen.getByTestId('sport-tiles-grid');
    expect(grid.children[0].getAttribute('data-testid')).toBe('sport-tile-motorsport');
    expect(JSON.parse(localStorage.getItem('scorehub.pinned-sports') ?? '[]')).toEqual([
      'motorsport',
    ]);
    expect(pinBtn('motorsport', 'Unpin F1 from top').getAttribute('aria-pressed')).toBe('true');

    // Fresh mount (new visit): pin order survives.
    cleanup();
    renderTiles();
    expect(screen.getByTestId('sport-tiles-grid').children[0].getAttribute('data-testid')).toBe(
      'sport-tile-motorsport',
    );

    // Unpin restores the editorial default order.
    fireEvent.click(pinBtn('motorsport', 'Unpin F1 from top'));
    expect(screen.getByTestId('sport-tiles-grid').children[0].getAttribute('data-testid')).toBe(
      'sport-tile-soccer',
    );
    expect(JSON.parse(localStorage.getItem('scorehub.pinned-sports') ?? '[]')).toEqual([]);
  });

  it('uses the sport tint when no league logo exists', () => {
    renderTiles([m({ id: 6, sport: 'mma', league: 'UFC' })]);
    const mma = tileEl('mma');
    // Crest box falls back to initials on the configured tint colour.
    const crest = mma.querySelector('span[aria-hidden]');
    expect(crest?.textContent).toBe('UFC');
    expect(crest?.getAttribute('style')).toContain('background-color');
  });

  it('swaps a failed league logo for the tint badge instead of a broken image', () => {
    renderTiles([m({ id: 7, leagueLogo: 'https://cdn.example/stale-logo.png' })]);
    const soccer = tileEl('soccer');
    const img = soccer.querySelector('img') as HTMLImageElement;
    expect(img?.getAttribute('src')).toBe('https://cdn.example/stale-logo.png');

    fireEvent.error(img);

    // The stale URL is dropped and the initials badge takes its place.
    expect(soccer.querySelector('img')).toBeNull();
    const crest = soccer.querySelector('span[aria-hidden]');
    expect(crest?.textContent).toBe('SOC');
    expect(crest?.getAttribute('style')).toContain('background-color');
    // The chip strip follows the same fallback.
    expect(screen.getByTestId('sport-chip-soccer').querySelector('img')).toBeNull();
  });
});

describe('SportTiles — mobile chip strip', () => {
  const chipEl = (key: string) => screen.getByTestId(`sport-chip-${key}`);

  it('renders one chip per sport, mirroring the grid', () => {
    renderTiles();
    const strip = screen.getByTestId('sport-tiles-strip');
    expect(strip.querySelectorAll('[data-testid^="sport-chip-"]').length).toBe(
      SPORT_LANDINGS.length,
    );
    // The strip follows the same pinned ordering as the cards.
    expect(strip.children[0].getAttribute('data-testid')).toBe(
      `sport-chip-${SPORT_LANDINGS[0].key}`,
    );
  });

  it('chips carry the live count but stay quiet on an empty slate', () => {
    renderTiles([
      m({ id: 1, sport: 'soccer' }),
      m({ id: 2, sport: 'soccer', status: 'halftime' }),
    ]);
    expect(within(chipEl('soccer')).getByText('2 live')).toBeTruthy();
    expect(within(chipEl('golf')).queryByText('Match day')).toBeNull();
    expect(within(chipEl('golf')).queryByText(/\d+ on board/)).toBeNull();
  });

  it('a chip body filters the board and the pin reorders both renderings', () => {
    const { onSportChange } = renderTiles();
    fireEvent.click(
      within(chipEl('tennis')).getByRole('button', { name: 'Filter the board to Tennis' }),
    );
    expect(onSportChange).toHaveBeenCalledWith('tennis');

    fireEvent.click(within(chipEl('motorsport')).getByRole('button', { name: 'Pin F1 to top' }));
    expect(screen.getByTestId('sport-tiles-grid').children[0].getAttribute('data-testid')).toBe(
      'sport-tile-motorsport',
    );
    expect(screen.getByTestId('sport-tiles-strip').children[0].getAttribute('data-testid')).toBe(
      'sport-chip-motorsport',
    );
  });

  it('the chip label links to the hub page', () => {
    renderTiles();
    const link = within(chipEl('mma')).getByRole('link', { name: 'UFC / MMA' });
    expect(link.getAttribute('href')).toBe('/mma-scores');
  });
});
