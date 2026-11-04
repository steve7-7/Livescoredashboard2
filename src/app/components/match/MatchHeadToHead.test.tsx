/**
 * The head-to-head band at the top of a match overview.
 *
 * Everything in it is arithmetic over payloads the page already loaded, so
 * these tests are about the two ways that can go wrong:
 *
 *   1. claiming more than the feed published — a probability nobody modelled,
 *      a duel average drawn from one team's results, a meeting record invented
 *      for a fixture ESPN has never seen; and
 *   2. mislabelling what it did publish — a provider model printed as ESPN's,
 *      or a win-probability series printed as a Matchup Predictor.
 */
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import type { LiveMatch } from '@/app/data/sportsData';
import type { MatchProbability } from '@/app/hooks/useMatchCentreData';
import type { HeadToHeadResult, TeamFormGame } from '@/app/services/espnSchedule';
import { MatchHeadToHead } from './MatchHeadToHead';

function match(overrides: Partial<LiveMatch> = {}): LiveMatch {
  return {
    id: 3,
    sport: 'soccer',
    league: 'Premier League',
    homeTeam: 'Manchester City',
    awayTeam: 'Liverpool',
    homeScore: 3,
    awayScore: 2,
    time: 'FT',
    status: 'final',
    homeAbbr: 'MCI',
    awayAbbr: 'LIV',
    homeColor: '#6CABDD',
    awayColor: '#C8102E',
    ...overrides,
  };
}

function form(
  id: string,
  result: TeamFormGame['result'],
  goalsFor: number,
  goalsAgainst: number,
  opponent = 'Someone',
): TeamFormGame {
  return {
    id,
    date: '2026-09-12T14:00:00Z',
    completed: true,
    homeTeam: 'Manchester City',
    awayTeam: opponent,
    homeScore: goalsFor,
    awayScore: goalsAgainst,
    result,
    goalsFor,
    goalsAgainst,
    opponent,
    homeAway: 'H',
  };
}

/** Two wins, a draw and a loss: 8 scored, 4 conceded over four games. */
const HOME_FORM: TeamFormGame[] = [
  form('h1', 'W', 3, 1),
  form('h2', 'W', 2, 0),
  form('h3', 'D', 2, 2),
  form('h4', 'L', 1, 1),
];
/** One win, one draw, two losses: 4 scored, 6 conceded. */
const AWAY_FORM: TeamFormGame[] = [
  form('a1', 'W', 2, 1),
  form('a2', 'D', 1, 1),
  form('a3', 'L', 0, 2),
  form('a4', 'L', 1, 2),
];

const H2H: HeadToHeadResult = {
  games: [
    {
      id: 'm1',
      date: '2026-08-01T14:00:00Z',
      completed: true,
      homeTeam: 'Manchester City',
      awayTeam: 'Liverpool',
      homeScore: 2,
      awayScore: 1,
    },
  ],
  homeWins: 3,
  draws: 2,
  awayWins: 1,
};

function renderBand(props: Partial<React.ComponentProps<typeof MatchHeadToHead>> = {}) {
  return render(
    <MatchHeadToHead
      match={match()}
      probability={null}
      probabilityState="unavailable"
      formHome={HOME_FORM}
      formAway={AWAY_FORM}
      formState="ready"
      h2h={H2H}
      {...props}
    />,
  );
}

const PROVIDER: MatchProbability = { home: 41.2, draw: 20.2, away: 38.6, source: 'provider' };

afterEach(cleanup);

describe('win probability', () => {
  it('draws one arc per published outcome and names the source', () => {
    renderBand({ probability: { ...PROVIDER, source: 'predictor' }, probabilityState: 'ready' });

    const band = screen.getByRole('region', { name: 'Win probability' });
    // Normalized to 100: 41.2 + 20.2 + 38.6 lands on whole percentages.
    expect(within(band).getByText('41%')).toBeTruthy();
    expect(within(band).getByText('20%')).toBeTruthy();
    expect(within(band).getByText('39%')).toBeTruthy();
    expect(within(band).getByText(/ESPN Matchup Predictor/)).toBeTruthy();
    expect(within(band).getByText(/estimates, not results/)).toBeTruthy();
  });

  it('never presents a provider model as ESPN’s', () => {
    renderBand({ probability: PROVIDER, probabilityState: 'ready' });
    const band = screen.getByRole('region', { name: 'Win probability' });
    expect(within(band).getByText(/Stats provider model/)).toBeTruthy();
    expect(within(band).queryByText(/ESPN/)).toBeNull();
  });

  it('drops the draw arc for a two-way market instead of printing a zero', () => {
    renderBand({
      probability: { home: 62, draw: null, away: 38, source: 'predictor' },
      probabilityState: 'ready',
    });
    const band = screen.getByRole('region', { name: 'Win probability' });
    expect(within(band).getByText('62%')).toBeTruthy();
    expect(within(band).getByText('38%')).toBeTruthy();
    expect(within(band).queryByText('Draw')).toBeNull();
    expect(within(band).getByRole('img').getAttribute('aria-label')).toBe(
      'Win probability: Manchester City 62 percent, Liverpool 38 percent',
    );
  });

  it('says a fixture has no model rather than showing an even split', () => {
    renderBand();
    const band = screen.getByRole('region', { name: 'Win probability' });
    expect(within(band).getByText(/No win-probability model is published/i)).toBeTruthy();
    expect(within(band).queryByText('33%')).toBeNull();
    expect(within(band).queryByRole('img')).toBeNull();
  });

  it('keeps demo fixtures out of the model entirely', () => {
    renderBand({ demo: true });
    expect(screen.getByText(/not available for demo fixtures/i)).toBeTruthy();
  });
});

describe('recent form and the duel', () => {
  it('prints a labelled pill per result, newest first', () => {
    renderBand();
    const home = screen.getByRole('list', { name: 'Manchester City recent form' });
    const pills = within(home).getAllByRole('listitem');
    expect(pills).toHaveLength(4);
    expect(pills.map((pill) => pill.textContent?.replace(/win|draw|loss| against .*/gi, '').trim())).toEqual([
      'W', 'W', 'D', 'L',
    ]);
    // The visual letter is hidden from assistive tech; the sentence is not.
    expect(within(home).getByText('draw against Someone')).toBeTruthy();
  });

  it('derives every duel number from the games shown', () => {
    renderBand();
    const band = screen.getByRole('region', { name: 'Recent form comparison' });
    // 8 goals / 4 games vs 4 / 4
    expect(within(band).getByRole('img', { name: /Goals per match: home 2.0, away 1.0/ })).toBeTruthy();
    // 4 conceded / 4 vs 6 / 4
    expect(within(band).getByRole('img', { name: /Conceded per match: home 1.0, away 1.5/ })).toBeTruthy();
    // Two wins of four vs one of four
    expect(within(band).getByRole('img', { name: /Win rate: home 50%, away 25%/ })).toBeTruthy();
    expect(within(band).getByText(/Last 4 completed matches/)).toBeTruthy();
  });

  it('calls the unit by the sport — points in basketball, goals in football', () => {
    renderBand({ match: match({ sport: 'basketball', homeAbbr: 'BOS', awayAbbr: 'MIA' }) });
    const band = screen.getByRole('region', { name: 'Recent form comparison' });
    expect(within(band).getByRole('img', { name: /Points per match: home 2.0, away 1.0/ })).toBeTruthy();
    expect(within(band).getByRole('img', { name: /Allowed per match/ })).toBeTruthy();
    expect(within(band).queryByText(/Goals per match/)).toBeNull();
  });

  it('refuses to average a duel from one side’s results', () => {
    renderBand({ formAway: [] });
    const band = screen.getByRole('region', { name: 'Recent form comparison' });
    expect(within(band).queryByRole('img', { name: /Goals per match/ })).toBeNull();
    expect(within(band).getByText(/only one team has a published history/i)).toBeTruthy();
  });

  it('says so when neither side has results', () => {
    renderBand({ formHome: [], formAway: [] });
    expect(screen.getByText(/no completed matches for these teams/i)).toBeTruthy();
  });
});

describe('head-to-head record', () => {
  it('counts the meetings it was given', () => {
    renderBand();
    const band = screen.getByRole('region', { name: 'Head-to-head record' });
    expect(within(band).getByLabelText('Manchester City: 3 wins')).toBeTruthy();
    expect(within(band).getByLabelText('Draws: 2 draws')).toBeTruthy();
    expect(within(band).getByLabelText('Liverpool: 1 win')).toBeTruthy();
    expect(within(band).getByText(/Last 1 meetings/)).toBeTruthy();
  });

  it('shows no record rather than a 0-0-0 one when there are no meetings', () => {
    renderBand({ h2h: { games: [], homeWins: 0, draws: 0, awayWins: 0 } });
    const band = screen.getByRole('region', { name: 'Head-to-head record' });
    expect(within(band).getByText(/no completed meetings/i)).toBeTruthy();
    expect(within(band).queryByText('0')).toBeNull();
  });
});
