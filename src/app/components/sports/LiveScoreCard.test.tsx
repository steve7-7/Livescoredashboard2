import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { LiveMatch } from '@/app/data/sportsData';
import LiveScoreCard from './LiveScoreCard';

/**
 * What the match tile shows for each lifecycle state.
 *
 * The three states come from one endpoint and used to be indistinguishable:
 * a fixture that had not kicked off was badged "Live" with a `0'` clock, a
 * finished match could show `90'` instead of FT, and no card displayed a date
 * at all — so "kickoff" and "full time" looked the same.
 */

const base = {
  id: 1,
  sport: 'soccer' as const,
  league: 'Premier League',
  homeTeam: 'Arsenal',
  awayTeam: 'Chelsea',
  homeScore: 2,
  awayScore: 1,
  homeColor: '#EF0107',
  awayColor: '#034694',
  homeAbbr: 'ARS',
  awayAbbr: 'CHE',
};

/** Kickoff pinned to a fixed offset from today at noon local so the day label
 *  is deterministic regardless of when the test suite runs (avoiding midnight
 *  rollover flakiness in CI timezones). */
const kickoffIn = (minutes: number) => {
  const noon = new Date();
  noon.setHours(12, 0, 0, 0);
  return new Date(noon.getTime() + minutes * 60_000).toISOString();
};

function renderCard(match: LiveMatch) {
  return render(
    <MemoryRouter>
      <LiveScoreCard
        match={match}
        isFavorite={false}
        onToggleFavorite={vi.fn()}
        onClick={vi.fn()}
      />
    </MemoryRouter>,
  );
}

afterEach(cleanup);

describe('LiveScoreCard', () => {
  it('keeps long league metadata from crowding the mobile match status', () => {
    const league = 'International Champions League Qualifying';
    renderCard({ ...base, league, status: 'live', time: "44'", minute: "44'" });

    const leagueLabel = screen.getByText(league);
    expect(leagueLabel.className).toContain('min-w-0');
    expect(leagueLabel.className).toContain('truncate');
    expect(leagueLabel.getAttribute('title')).toBe(league);
    expect(screen.getByText(/live · 44'/i)).toBeTruthy();
  });

  it('escapes provider abbreviations on a failed crest rather than inserting HTML', () => {
    const hostile = '<svg onload=alert(1) data-injected="true">';
    const { container } = renderCard({
      ...base,
      homeAbbr: hostile,
      homeLogo: 'https://example.test/broken.png',
      status: 'live',
      time: "44'",
    });
    fireEvent.error(screen.getByRole('img', { name: 'Arsenal' }));
    expect(screen.getByText(hostile)).toBeTruthy();
    expect(container.querySelector('[data-injected]')).toBeNull();
  });

  describe('a match in play', () => {
    const live: LiveMatch = {
      ...base,
      status: 'live',
      time: "72'",
      minute: "72'",
      kickoffAt: kickoffIn(-72),
    };

    it('badges it live and shows the minute', () => {
      renderCard(live);
      expect(screen.getByText(/live · 72'/i)).toBeTruthy();
    });

    it('shows the score', () => {
      renderCard(live);
      expect(screen.getByText('2')).toBeTruthy();
      expect(screen.getByText('1')).toBeTruthy();
    });

    it('shows the kickoff day as well as the clock', () => {
      renderCard(live);
      // The card never used to state a date, so an in-play game and a fixture
      // looked identical apart from the badge.
      expect(screen.getByText(/today,/i)).toBeTruthy();
    });

    it('falls back to the period clock when there is no elapsed minute', () => {
      renderCard({ ...live, sport: 'basketball', minute: undefined, time: 'Q3 8:42' });
      expect(screen.getByText(/^live$/i)).toBeTruthy();
      expect(screen.getByText('Q3 8:42')).toBeTruthy();
    });
  });

  describe('a match that has not kicked off', () => {
    const scheduled: LiveMatch = {
      ...base,
      homeScore: 0,
      awayScore: 0,
      status: 'scheduled',
      time: '8:00 PM',
      kickoffAt: kickoffIn(45),
    };

    it('is badged upcoming, not live', () => {
      renderCard(scheduled);
      expect(screen.getByText(/upcoming/i)).toBeTruthy();
      expect(screen.queryByText(/^live/i)).toBeNull();
    });

    it('shows versus rather than a 0-0 scoreline', () => {
      renderCard(scheduled);
      // An unplayed fixture is not goalless; it has no score.
      expect(screen.getByText('vs')).toBeTruthy();
      expect(screen.queryByText('0')).toBeNull();
    });

    it('shows the kickoff time from the provider', () => {
      renderCard({ ...scheduled, time: 'TBD' });
      // With no provider clock the card still names the kickoff.
      expect(screen.getByText(/today,/i)).toBeTruthy();
      expect(screen.getByText('TBD')).toBeTruthy();
    });

    it('says so when no kickoff is known at all', () => {
      renderCard({ ...scheduled, kickoffAt: undefined, time: 'TBD' });
      expect(screen.getByText('Kickoff TBD')).toBeTruthy();
    });
  });

  describe('a finished match', () => {
    const finished: LiveMatch = {
      ...base,
      status: 'final',
      time: 'FT',
      kickoffAt: kickoffIn(-200),
    };

    it('is badged final and shows FT, never a minute', () => {
      renderCard(finished);
      expect(screen.getByText(/^final$/i)).toBeTruthy();
      expect(screen.getByText('FT')).toBeTruthy();
      expect(screen.queryByText(/\d+'/)).toBeNull();
    });

    it('still shows the final score and dims only the losing score', () => {
      renderCard(finished);
      expect(screen.getByText('2').className).toContain('text-white');
      expect(screen.getByText('2').className).not.toContain('text-white/45');
      expect(screen.getByText('1').className).toContain('text-white/45');
    });

    it('keeps both scores equally emphasized for a final draw', () => {
      renderCard({ ...finished, homeScore: 1, awayScore: 1 });
      screen.getAllByText('1').forEach((score) => {
        expect(score.className).not.toContain('text-white/45');
      });
    });
  });
});
