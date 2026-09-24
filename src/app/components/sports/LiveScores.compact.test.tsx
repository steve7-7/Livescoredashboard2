import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import LiveScores from './LiveScores';
import { LiveMatch } from '@/app/data/sportsData';

// The board's favoriting flows through the favorites context; stand in with
// an empty list plus a spy so star clicks are observable without a provider.
const favState = vi.hoisted(() => ({
  favorites: [] as string[],
  replaceFavorites: vi.fn<(next: string[]) => void>(),
}));
vi.mock('@/app/hooks/useFavoriteTeams', () => ({
  useFavoriteTeams: () => favState,
}));

function makeMatches(n: number): LiveMatch[] {
  return Array.from({ length: n }, (_, i) => ({
    id: 100 + i,
    sport: 'soccer' as const,
    league: 'Premier League',
    homeTeam: `Home ${i + 1}`,
    awayTeam: `Away ${i + 1}`,
    homeScore: i % 3,
    awayScore: i % 2,
    time: `${20 + i}'`,
    status: 'live' as const,
    homeColor: '#fff',
    awayColor: '#000',
    homeAbbr: `H${i + 1}`,
    awayAbbr: `A${i + 1}`,
  }))
    // Newest-first would interleave; keep it deterministic as given.
    .sort((a, b) => a.id - b.id);
}

function renderBoard() {
  const onMatchClick = vi.fn();
  const utils = render(
    <MemoryRouter>
      <LiveScores
        matches={makeMatches(10)}
        activeSport="all"
        searchQuery=""
        onMatchClick={onMatchClick}
      />
    </MemoryRouter>
  );
  return { onMatchClick, ...utils };
}

afterEach(() => {
  cleanup();
  favState.replaceFavorites.mockClear();
});

describe('LiveScores — compact mobile board', () => {
  it('caps the phone list at six rows with a show-all control', () => {
    renderBoard();
    const list = screen.getByTestId('board-compact-list');
    expect(list.querySelectorAll('[role="button"]')).toHaveLength(6);
    expect(screen.getByRole('button', { name: 'Show all 10 matches' })).toBeTruthy();
  });

  it('expands and collapses without touching the card grid', () => {
    renderBoard();
    fireEvent.click(screen.getByRole('button', { name: 'Show all 10 matches' }));
    expect(screen.getByTestId('board-compact-list').querySelectorAll('[role="button"]')).toHaveLength(10);
    fireEvent.click(screen.getByRole('button', { name: 'Show less' }));
    expect(screen.getByTestId('board-compact-list').querySelectorAll('[role="button"]')).toHaveLength(6);
    // The desktop card grid always shows everything; the cap is mobile copy.
    expect(screen.getByTestId('board-cards').children).toHaveLength(10);
  });

  it('collapses again when the visible set changes', () => {
    const { rerender } = renderBoard();
    fireEvent.click(screen.getByRole('button', { name: 'Show all 10 matches' }));
    expect(screen.getByTestId('board-compact-list').querySelectorAll('[role="button"]')).toHaveLength(10);
    rerender(
      <MemoryRouter>
        <LiveScores
          matches={makeMatches(10)}
          activeSport="all"
          searchQuery="Home 3"
          onMatchClick={vi.fn()}
        />
      </MemoryRouter>
    );
    // Filtered result is small enough to fit uncapped — the expanded flag is
    // cleared so the next unfiltered load starts collapsed.
    expect(
      screen.queryByRole('button', { name: 'Show all 10 matches' })
    ).toBeNull();
  });

  it('rows open the match modal and keep favoriting one tap away', () => {
    const { onMatchClick } = renderBoard();
    const firstRow = screen.getByTestId('board-compact-list').querySelector('[role="button"]')!;
    expect(firstRow.textContent).toContain("20'");
    expect(firstRow.textContent).toContain('Home 1');
    expect(firstRow.textContent).toContain('0-0');
    expect(firstRow.textContent).toContain('Premier League');
    fireEvent.click(firstRow);
    expect(onMatchClick).toHaveBeenCalledTimes(1);

    // Enter key works too (rows are keyboard-operable).
    fireEvent.keyDown(firstRow, { key: 'Enter' });
    expect(onMatchClick).toHaveBeenCalledTimes(2);

    const favBtn = screen.getAllByRole('button', { name: 'Add to favorites' })[0];
    fireEvent.click(favBtn);
    expect(onMatchClick).toHaveBeenCalledTimes(2); // star tap must not open the modal
    // Favoriting follows both teams of the starred row.
    expect(favState.replaceFavorites).toHaveBeenCalledWith(['Home 1', 'Away 1']);
  });

  it('rows carry team crests and fall back to colored initials', () => {
    const rows = makeMatches(2).map((match, i) => ({
      ...match,
      id: 500 + i,
      homeLogo: 'https://example.com/home-crest.png',
      awayLogo: undefined,
      homeColor: '#123456',
    }));
    render(
      <MemoryRouter>
        <LiveScores matches={rows} activeSport="all" searchQuery="" onMatchClick={vi.fn()} />
      </MemoryRouter>
    );
    const firstRow = screen
      .getByTestId('board-compact-list')
      .querySelector('[role="button"]')!;
    const imgs = firstRow.querySelectorAll('img');
    // Home crest from the feed; the away side ships none, so no broken img.
    expect(imgs).toHaveLength(1);
    expect(imgs[0].getAttribute('src')).toBe('https://example.com/home-crest.png');
    expect(firstRow.textContent).toContain('A1'); // abbreviation chip fallback
  });
});
