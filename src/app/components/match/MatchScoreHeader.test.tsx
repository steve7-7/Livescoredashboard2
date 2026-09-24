import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { LiveMatch } from '@/app/data/sportsData';
import { MatchScoreHeader } from './MatchScoreHeader';

const match: LiveMatch = {
  id: 300, sport: 'basketball', league: 'NBA',
  homeTeam: 'Oklahoma City Thunder', awayTeam: 'Golden State Warriors',
  homeScore: 112, awayScore: 109, status: 'live', time: 'Q4 3:25',
  homeAbbr: 'OKC', awayAbbr: 'GSW', homeColor: '#007ac1', awayColor: '#1d428a',
};

afterEach(cleanup);

describe('MatchScoreHeader responsive details', () => {
  it('keeps teams and multi-digit scores in one row on phones and shows the period clock', () => {
    render(<MatchScoreHeader match={match} summary={null} detail={null} />);
    expect(screen.getByLabelText('Score: Oklahoma City Thunder 112, Golden State Warriors 109')).toBeTruthy();
    expect(screen.getByText('LIVE')).toBeTruthy();
    expect(screen.getByText('· Q4 3:25')).toBeTruthy();
    const grid = screen.getByText(match.homeTeam).parentElement?.parentElement;
    expect(grid?.className).toContain('grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]');
    expect(screen.getByText('OKC')).toBeTruthy(); // crest fallback with no image
    expect(screen.getByText('GSW')).toBeTruthy();
  });

  it('uses an unduplicated match minute and falls back to a crest when a logo fails', () => {
    render(<MatchScoreHeader match={{ ...match, minute: "72'", time: "72'", homeLogo: 'https://example.com/broken.png' }} summary={null} detail={null} />);
    expect(screen.getByText("· 72'")).toBeTruthy();
    fireEvent.error(screen.getByAltText(match.homeTeam));
    expect(screen.getByText('OKC')).toBeTruthy();
  });

  it('renders scheduled kickoff in local time, venue and long provider values without clipping', () => {
    const venue = 'A particularly long stadium and sports complex in the city centre';
    const scheduled: LiveMatch = { ...match, status: 'scheduled', time: '8:00 PM', kickoffAt: '2026-09-25T17:00:00Z', venue };
    render(<MatchScoreHeader match={scheduled} summary={null} detail={{ referee: 'A Referee With Several Family Names' }} />);
    expect(screen.queryByLabelText(/Score:/)).toBeNull();
    expect(screen.getByText(/local/)).toBeTruthy();
    expect(document.querySelector('time')?.getAttribute('datetime')).toBe(scheduled.kickoffAt);
    expect(screen.getByText(venue).className).toContain('break-words');
    expect(screen.getByText(venue).className).not.toContain('truncate');
    expect(screen.getByText('A Referee With Several Family Names')).toBeTruthy();
  });

  it('shows a scoreboard broadcast when no summary is available', () => {
    render(<MatchScoreHeader match={{ ...match, venue: 'Chase Center', broadcast: 'ABC' }} summary={null} detail={null} />);
    expect(screen.getByText('Chase Center')).toBeTruthy();
    expect(screen.getByText('ABC')).toBeTruthy();
  });

  it('labels probabilities as estimates and omits a draw when the provider only publishes two outcomes', () => {
    render(<MatchScoreHeader match={match} summary={null} detail={{ probabilities: { home: 60, away: 40, model: 'prematch' } }} />);
    expect(screen.getByText(/Provider win probability.*prematch.*estimates, not results/i)).toBeTruthy();
    expect(screen.getByText('Home 60%')).toBeTruthy();
    expect(screen.getByText('Away 40%')).toBeTruthy();
    expect(screen.queryByText(/Draw \d+%/)).toBeNull();
    cleanup();
    render(<MatchScoreHeader match={match} summary={null} detail={{ probabilities: { home: -2, away: 102 } }} />);
    expect(screen.queryByText(/Provider win probability/)).toBeNull();
  });
});
