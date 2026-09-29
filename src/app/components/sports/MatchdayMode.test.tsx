import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LiveMatch } from '@/app/data/sportsData';
import { pinnedMatchKey } from '@/app/hooks/usePinnedMatches';
import { MatchdayMode } from './MatchdayMode';

const matches: LiveMatch[] = Array.from({ length: 8 }, (_, id) => ({ id, sport: 'soccer', league: 'Premier League',
  homeTeam: `Home ${id}`, awayTeam: `Away ${id}`, homeScore: id, awayScore: 0, status: 'live', time: "20'",
  homeColor: '#fff', awayColor: '#000', homeAbbr: 'H', awayAbbr: 'A' }));
const makePin = (match: LiveMatch) => ({ key: pinnedMatchKey(match, 'api-live'), homeTeam: match.homeTeam, awayTeam: match.awayTeam, league: match.league });
afterEach(cleanup);

describe('Matchday mode', () => {
  it('opens a full-window dialog, paginates and restores trigger focus on Escape', async () => {
    render(<MatchdayMode matches={matches} filteredMatches={matches} pins={[]} source="api-live" onOpenMatch={vi.fn()} />);
    const trigger = screen.getByRole('button', { name: 'Matchday mode' });
    act(() => trigger.focus());
    fireEvent.click(trigger);
    await screen.findByRole('main', { name: 'Matchday scores' });
    const dialog = screen.getByRole('dialog', { name: 'Matchday board' });
    expect(dialog.className).toContain('inset-0');
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(6);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Next' }));
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(2);
    expect(within(dialog).getByText('Page 2 of 2 · 8 matches')).toBeTruthy();
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it('keeps pinned matches independent of filters and removes stale scores when they leave the feed', async () => {
    const pin = makePin(matches[0]);
    const props = { filteredMatches: [matches[1]], pins: [pin], source: 'api-live', onOpenMatch: vi.fn() };
    const { rerender } = render(<MatchdayMode {...props} matches={matches} />);
    fireEvent.click(screen.getByRole('button', { name: 'Matchday mode' }));
    await screen.findByRole('main', { name: 'Matchday scores' });
    expect(screen.queryByText('Home 0')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Pinned matches (1)' }));
    expect(screen.getByText('Home 0')).toBeTruthy();
    rerender(<MatchdayMode {...props} matches={matches.map((match) => match.id === 0 ? { ...match, homeScore: 9 } : match)} />);
    expect(screen.getByText('9 – 0')).toBeTruthy();
    rerender(<MatchdayMode {...props} matches={matches.slice(1)} />);
    expect(screen.queryByText('9 – 0')).toBeNull();
    expect(screen.getByText('Not in the current feed')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Open Match Centre: Home 0 vs Away 0' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('clamps the page after feed changes and opens the current match, closing the board', async () => {
    const onOpenMatch = vi.fn();
    const { rerender } = render(<MatchdayMode matches={matches} filteredMatches={matches} pins={[]} source="api-live" onOpenMatch={onOpenMatch} />);
    fireEvent.click(screen.getByRole('button', { name: 'Matchday mode' }));
    await screen.findByRole('main', { name: 'Matchday scores' });
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    const fresh = [{ ...matches[0], homeScore: 7 }];
    rerender(<MatchdayMode matches={fresh} filteredMatches={fresh} pins={[]} source="api-live" onOpenMatch={onOpenMatch} />);
    expect(screen.getByText('Page 1 of 1 · 1 match')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open Match Centre: Home 0 vs Away 0' }));
    expect(onOpenMatch).toHaveBeenCalledWith(fresh[0]);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('labels demo fixtures and never invents a score for upcoming matches', async () => {
    const upcoming = [{ ...matches[0], status: 'scheduled' as const, time: '18:00' }];
    render(<MatchdayMode matches={upcoming} filteredMatches={upcoming} pins={[]} source="fallback-demo" onOpenMatch={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Matchday mode' }));
    await screen.findByRole('main', { name: 'Matchday scores' });
    expect(screen.getByText('Demo · Upcoming')).toBeTruthy();
    expect(screen.getByText('vs')).toBeTruthy();
    expect(screen.queryByText('0')).toBeNull();
    expect(screen.getByText('18:00')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Pinned matches (0)' }));
    expect(screen.getByText('No pinned matches yet')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Exit matchday' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
