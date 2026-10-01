import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { LiveMatch } from '@/app/data/sportsData';
import HomeOverview from './HomeOverview';

vi.mock('@/app/hooks/useFavoriteTeams', () => ({
  useFavoriteTeams: () => ({
    favorites: [],
    replaceFavorites: vi.fn(),
    toggleFavorite: vi.fn(),
    isFavorite: vi.fn(() => false),
  }),
}));

afterEach(cleanup);

function match(overrides: Partial<LiveMatch>): LiveMatch {
  return {
    id: 1, sport: 'soccer', league: 'Premier League', homeTeam: 'Arsenal', awayTeam: 'Chelsea',
    homeAbbr: 'ARS', awayAbbr: 'CHE', homeColor: '#c8102e', awayColor: '#144481',
    homeScore: 0, awayScore: 0, status: 'live', time: "12'",
    ...overrides,
  } as LiveMatch;
}

const feed: LiveMatch[] = [
  // Highest combined score → featured hero.
  match({ id: 10, homeTeam: 'Milan', awayTeam: 'Inter', homeAbbr: 'ACM', awayAbbr: 'INT', homeScore: 3, awayScore: 1, time: "88'" }),
  match({ id: 11, homeTeam: 'Leeds', awayTeam: 'Burnley', homeAbbr: 'LEE', awayAbbr: 'BUR', homeScore: 0, awayScore: 0, time: "8'" }),
  match({ id: 12, sport: 'basketball', league: 'NBA', homeTeam: 'Lakers', awayTeam: 'Celtics', homeAbbr: 'LAL', awayAbbr: 'BOS', homeScore: 44, awayScore: 40, time: 'Q2 8:42' }),
  match({ id: 13, status: 'scheduled', homeTeam: 'Norwich', awayTeam: 'Watford', homeAbbr: 'NOR', awayAbbr: 'WAT', homeScore: 0, awayScore: 0, time: '5:00 PM', kickoffAt: new Date(Date.now() + 3 * 3_600_000).toISOString() }),
  match({ id: 14, status: 'final', homeTeam: 'Villa', awayTeam: 'Everton', homeAbbr: 'AVL', awayAbbr: 'EVE', homeScore: 2, awayScore: 1, time: 'FT' }),
  match({ id: 15, status: 'final', homeTeam: 'Fulham', awayTeam: 'Brentford', homeAbbr: 'FUL', awayAbbr: 'BRE', homeScore: 0, awayScore: 0, time: 'FT' }),
  match({ id: 16, status: 'final', homeTeam: 'Palace', awayTeam: 'Wolves', homeAbbr: 'CRY', awayAbbr: 'WOL', homeScore: 1, awayScore: 1, time: 'FT' }),
  match({ id: 17, status: 'final', homeTeam: 'Brighton', awayTeam: 'Forest', homeAbbr: 'BHA', awayAbbr: 'NFO', homeScore: 3, awayScore: 0, time: 'FT' }),
];

function View(props: { matches?: LiveMatch[]; source?: string; onMatchClick?: (m: LiveMatch) => void }) {
  return (
    <MemoryRouter>
      <HomeOverview
        matches={props.matches ?? feed}
        source={props.source ?? 'api-live'}
        onMatchClick={props.onMatchClick ?? vi.fn()}
      />
    </MemoryRouter>
  );
}

describe('HomeOverview panels', () => {
  it('features the most watchable live match as a hero, with the rest as rows', () => {
    const { container } = render(<View />);
    // The Lakers-Celtics game has the highest combined score (84) → hero.
    const hero = screen.getByTestId('home-overview-live-hero-12');
    expect(within(hero).getByText('Featured')).toBeTruthy();
    expect(within(hero).getByText('44 - 40')).toBeTruthy();

    // Hero is excluded from the live rows; other live matches still list.
    expect(screen.queryByTestId('home-overview-live-row-12')).toBeNull();
    expect(screen.getByTestId('home-overview-live-row-10')).toBeTruthy();
    expect(screen.getByTestId('home-overview-live-row-11')).toBeTruthy();

    // The live card carries the featured hero inside it.
    expect(hero.parentElement?.parentElement?.className).toContain('border-t-accent-success/70');
    void container;
  });

  it('opens the featured match when the hero is activated', () => {
    const onMatchClick = vi.fn();
    render(<View onMatchClick={onMatchClick} />);
    fireEvent.click(screen.getByTestId('home-overview-live-hero-12'));
    expect(onMatchClick).toHaveBeenCalledWith(expect.objectContaining({ id: 12 }));
  });

  it('labels a featured demo match instead of calling it live', () => {
    render(<View source="fallback-demo" />);
    expect(screen.getByText('Featured demo')).toBeTruthy();
  });

  it('gives each panel a state-colored header with counts and an All link', () => {
    render(<View />);
    expect(screen.getByRole('heading', { name: 'Live Now' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Upcoming' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Finished' })).toBeTruthy();

    const liveHeading = screen.getByRole('heading', { name: 'Live Now' });
    const liveCard = liveHeading.parentElement!.parentElement!;
    expect(liveCard.className).toContain('border-t-accent-success/70');

    expect(screen.getByRole('link', { name: 'All Live Now matches in Match Center' }).getAttribute('href')).toBe('/matches');
    expect(screen.getAllByRole('link', { name: /All .* matches in Match Center/ })).toHaveLength(3);
  });

  it('shows upcoming kickoffs with a relative countdown chip', () => {
    render(<View />);
    const chip = screen.getByTestId('home-overview-upcoming-row-13').textContent!;
    expect(chip).toMatch(/in \d+h/);
  });

  it('emphasises the winner and dims the loser in finished rows', () => {
    render(<View />);
    const row = screen.getByTestId('home-overview-finished-row-14');
    const winner = within(row).getByText('Villa');
    const loser = within(row).getByText('Everton');
    expect(winner.className).not.toContain('text-text-tertiary');
    expect(loser.className).toContain('text-text-tertiary');
  });

  it('expands a panel beyond the collapsed rows with Show all', () => {
    render(<View />);
    // Four finished matches; three visible collapsed.
    expect(screen.getByTestId('home-overview-finished-row-14')).toBeTruthy();
    expect(screen.queryByTestId('home-overview-finished-row-17')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show all 4' }));
    expect(screen.getByTestId('home-overview-finished-row-17')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show less' }));
    expect(screen.queryByTestId('home-overview-finished-row-17')).toBeNull();
  });

  it('switches panels behind phone tabs and carries counts', async () => {
    render(<View />);
    const tablist = screen.getByRole('tablist', { name: 'Match status panels' });
    const upcomingTab = within(tablist).getByRole('tab', { name: /Upcoming/ });
    expect(upcomingTab.getAttribute('aria-selected')).toBe('false');
    // The live tab shortens the title to "Live" and carries the live count.
    const liveTab = within(tablist).getByRole('tab', { name: /Live/ });
    expect(liveTab.textContent).toContain('3');
    expect(liveTab.getAttribute('aria-selected')).toBe('true');

    fireEvent.click(upcomingTab);
    await waitFor(() => expect(upcomingTab.getAttribute('aria-selected')).toBe('true'));
    // The live panel hides (class), the upcoming one shows.
    const liveHeading = screen.getByRole('heading', { name: 'Live Now' });
    expect(liveHeading.parentElement!.parentElement!.className).toContain('hidden');
    const upcomingHeading = screen.getByRole('heading', { name: 'Upcoming' });
    expect(upcomingHeading.parentElement!.parentElement!.className).toContain('block');
  });

  it('keeps the honest empty state when the feed has nothing', () => {
    render(<View matches={[]} />);
    expect(screen.getByText('No matches in play right now')).toBeTruthy();
  });

  it('labels demo scores in the section header', () => {
    render(<View source="fallback-demo" />);
    expect(screen.getByText('Demo scores')).toBeTruthy();
  });
});

describe('HomeOverview mini-hero rows', () => {
  it('styles panel rows as mini-hero cards with stacked crests, centered scores, league on top and star top-right', () => {
    render(<View />);
    const row = screen.getByTestId('home-overview-live-row-10');
    expect(row.className).toContain('bg-gradient-to-br');
    expect(row.className).toContain('border-accent/25');
    expect(row.className).toContain('p-4');
    // Each team crest sits above its name, with the score in the middle column.
    const homeName = within(row).getByText('Milan');
    const awayName = within(row).getByText('Inter');
    expect(homeName.parentElement?.className).toContain('flex-col');
    expect(homeName.parentElement?.firstElementChild?.className).toContain('h-7 w-7');
    expect(awayName.parentElement?.className).toContain('flex-col');
    expect(awayName.parentElement?.firstElementChild?.className).toContain('h-7 w-7');
    expect(within(row).getByText('3 - 1').parentElement?.className).toContain('min-w-[56px]');
    // Favorite star sits top-right, inside the league header row.
    const star = within(row).getByRole('button', { name: 'Add to favorites' });
    expect(star.className).toContain('min-h-11');
    const header = star.closest('div.items-center.justify-between');
    expect(header?.textContent).toContain('Premier League');
    // The old underneath-line is gone from the card flow (league lives up top).
    expect(row.textContent).toContain('Premier League');
  });

  it('keeps upcoming rows on the mini-hero treatment with kickoff day in the header', () => {
    render(<View />);
    const row = screen.getByTestId('home-overview-upcoming-row-13');
    expect(row.className).toContain('bg-gradient-to-br');
    expect(row.textContent).toMatch(/in \d+h/);
    expect(row.textContent).toMatch(/Today|Tomorrow/);
  });
});
