import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import type { EspnSummary } from '@/app/services/espnSummary';
import type { LiveMatch } from '@/app/data/sportsData';
import { MatchOverviewFacts } from './MatchOverviewFacts';

const match: LiveMatch = {
  id: 8, sport: 'soccer', league: 'Premier League',
  homeTeam: 'Manchester City', awayTeam: 'Liverpool', homeScore: 2, awayScore: 1,
  time: "75'", status: 'live', homeAbbr: 'MCI', awayAbbr: 'LIV',
  homeColor: '#6cabdd', awayColor: '#c8102e',
};
const summary = {
  sportSlug: 'soccer/eng.1', statusState: 'in',
  venue: 'Etihad Stadium', city: 'Manchester', broadcast: 'Sky Sports',
  home: { abbreviation: 'MCI', topScorer: { name: 'E. Haaland', goals: 19 } },
  away: { abbreviation: 'LIV', topScorer: { name: 'M. Salah', goals: 17 } },
  scorers: { home: [{ name: 'E. Haaland', clock: "23'" }], away: [{ name: 'M. Salah', clock: "51'" }] },
} as EspnSummary;

afterEach(cleanup);

describe('MatchOverviewFacts', () => {
  it('shows provider-published match scorers, venue, broadcast, and separate season leaders', () => {
    render(<MatchOverviewFacts match={{ ...match, broadcast: 'Older scoreboard listing' }} summary={summary} detail={null} />);
    expect(within(screen.getByRole('region', { name: 'Match information' })).getByText('Etihad Stadium, Manchester')).toBeTruthy();
    expect(screen.getByText('Sky Sports')).toBeTruthy();
    expect(screen.queryByText('Older scoreboard listing')).toBeNull();
    expect(screen.getByText(/availability varies by region/i)).toBeTruthy();
    const scorers = screen.getByRole('region', { name: 'Match scorers' });
    expect(within(scorers).getByText("23'")).toBeTruthy();
    expect(within(scorers).getByText('E. Haaland')).toBeTruthy();
    const leaders = screen.getByRole('region', { name: 'Team top scorers (season)' });
    expect(within(leaders).getByText('19 goals')).toBeTruthy();
    expect(within(leaders).getByText('17 goals')).toBeTruthy();
  });

  it('keeps scoreboard broadcast and provider venue visible when ESPN has no summary', () => {
    render(<MatchOverviewFacts match={{ ...match, broadcast: 'ESPN+' }} summary={null}
      detail={{ venue: 'Provider Arena', city: 'Boston' }} />);
    expect(screen.getByText('Provider Arena, Boston')).toBeTruthy();
    expect(screen.getByText('ESPN+')).toBeTruthy();
    expect(screen.getByText('Scorer names are unavailable from this match feed.')).toBeTruthy();
    expect(screen.getByText('Season scoring leaders are unavailable from this match feed.')).toBeTruthy();
    expect(screen.queryByText('E. Haaland')).toBeNull();
  });

  it('marks missing information honestly for upcoming matches and demos', () => {
    const upcoming: LiveMatch = { ...match, status: 'scheduled', venue: 'A sample stadium', broadcast: 'Sample TV' };
    const view = render(<MatchOverviewFacts match={upcoming} summary={null} />);
    expect(screen.getByText('A sample stadium')).toBeTruthy();
    expect(screen.getByText('Sample TV')).toBeTruthy();
    expect(screen.getByText('Scorers will appear after kickoff if reported.')).toBeTruthy();
    view.rerender(<MatchOverviewFacts match={upcoming} summary={summary} demo />);
    expect(screen.getAllByText('Not available for demo fixtures')).toHaveLength(2);
    expect(screen.queryByText('A sample stadium')).toBeNull();
    expect(screen.queryByText('Sky Sports')).toBeNull();
    expect(screen.getByText('No live scorers for demo fixtures.')).toBeTruthy();
  });

  it('does not present football goal-scorer cards for unrelated sports', () => {
    render(<MatchOverviewFacts match={{ ...match, sport: 'basketball', broadcast: 'Local TV' }} summary={null} />);
    expect(screen.getByRole('region', { name: 'Match information' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Match scorers' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Team top scorers (season)' })).toBeNull();
  });
});
