import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { Prediction } from '@/app/data/mockData';
import { normalizeBetigoloResult } from '@/app/services/betigoloApi';
import PredictionsHero from './PredictionsHero';

afterEach(cleanup);

const fixture: Prediction = {
  id: 'api-12',
  homeTeam: 'Arsenal',
  awayTeam: 'Chelsea',
  homeLogo: '',
  awayLogo: '',
  league: 'Premier League',
  date: '2026-09-27T17:30:00.000Z',
  prediction: 'Arsenal win',
  odds: '1.85',
  confidence: 74,
  isPremium: true,
};

const sureBet: Prediction = {
  ...fixture,
  id: 'sure-1',
  homeTeam: 'Feyenoord',
  awayTeam: 'Ajax',
  league: 'Eredivisie',
  homeLogo: 'https://assets.test/Feyenoord.png',
  awayLogo: 'https://assets.test/Ajax.png',
  leagueLogo: 'https://assets.test/eredivisie.png',
  leagueFlag: 'https://flagcdn.com/w20/nl.png',
  prediction: 'Feyenoord win',
  odds: '2.10',
  confidence: 81,
  status: 'upcoming',
};

const historyPick = normalizeBetigoloResult({
  id: 'history-1',
  home_team: 'Arsenal',
  away_team: 'Chelsea',
  home_score: 2,
  away_score: 1,
  prediction: 'Arsenal win',
  result: 'home',
  odds: '1.85',
  league: 'Premier League',
  country: 'England',
  date: '2026-09-25',
}, 0);

const baseProps = {
  sureBets: [] as Prediction[],
  sureBetsLoading: false,
  history: null,
  historyLoading: false,
  isPremium: false,
  count: 1,
  selectedDate: '2026-09-27',
  loading: false,
  apiFailed: false,
};

describe('PredictionsHero', () => {
  it('keeps the Predictions heading and fixture preview while respecting pending-pick locks', () => {
    const { container } = render(<PredictionsHero {...baseProps} featured={fixture} />);

    expect(screen.getByRole('heading', { level: 1, name: 'Predictions' })).toBeTruthy();
    expect(container.querySelector('img[src="/home-stadium.jpg"]')?.getAttribute('alt')).toBe('');
    expect(screen.getByText('Featured pick')).toBeTruthy();
    expect(screen.getByText('Arsenal')).toBeTruthy();
    expect(screen.getByText('Chelsea')).toBeTruthy();
    expect(screen.getByAltText('Flag of England').getAttribute('src')).toBe('https://flagcdn.com/w20/gb-eng.png');
    expect(screen.getByText('Premium pick locked')).toBeTruthy();
    expect(screen.getByText('1.85')).toBeTruthy();
    expect(screen.getByText('74%')).toBeTruthy();
    expect(container.textContent).not.toContain(fixture.prediction);
    expect(screen.getByRole('link', { name: /Explore predictions/ }).getAttribute('href')).toBe('#prediction-board');
    expect(screen.getByRole('link', { name: /View history/ }).getAttribute('href')).toBe('#prediction-history');
  });

  it('previews a Sure Bets selection and settled history with accurately labelled summary figures', () => {
    render(
      <PredictionsHero
        {...baseProps}
        featured={fixture}
        sureBets={[sureBet]}
        history={[historyPick]}
        isPremium
      />,
    );

    expect(screen.getByText('Sure Bets')).toBeTruthy();
    expect(screen.getByText('Eredivisie')).toBeTruthy();
    expect(screen.getByAltText('Feyenoord').getAttribute('src')).toBe('https://assets.test/Feyenoord.png');
    expect(screen.getByAltText('Ajax').getAttribute('src')).toBe('https://assets.test/Ajax.png');
    expect(screen.getByAltText('Flag of Netherlands').getAttribute('src')).toBe('https://flagcdn.com/w20/nl.png');
    expect(screen.getByText('Feyenoord')).toBeTruthy();
    expect(screen.getByText('Feyenoord win')).toBeTruthy();
    expect(screen.getByText('Arsenal 2–1 Chelsea')).toBeTruthy();
    expect(screen.getByText('Arsenal win · 1.85 odds')).toBeTruthy();
    expect(screen.getByText('1 / 1')).toBeTruthy();
    expect(screen.getAllByText('+0.85u')).toHaveLength(2);
    expect(screen.getByText('1.85u')).toBeTruthy();
    expect(screen.getByText('Average odds')).toBeTruthy();
  });

  it('does not reveal a pending Sure Bet to a free user, while keeping settled picks visible', () => {
    render(
      <PredictionsHero
        {...baseProps}
        featured={fixture}
        sureBets={[sureBet]}
        history={[historyPick]}
      />,
    );

    expect(screen.getByText('Premium pick locked')).toBeTruthy();
    expect(screen.queryByText('Feyenoord win')).toBeNull();
    expect(screen.getByText('Arsenal win · 1.85 odds')).toBeTruthy();
  });

  it('has an honest loading card when no fixture has arrived yet', () => {
    render(<PredictionsHero {...baseProps} featured={null} loading historyLoading />);

    expect(screen.getByText('Checking the prediction board')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Checking the fixture list.' })).toBeTruthy();
    expect(screen.getByText('Loading settled history…')).toBeTruthy();
  });

  it('explains unavailable and empty-board states without inventing a fixture', () => {
    const { rerender } = render(<PredictionsHero {...baseProps} featured={null} apiFailed />);
    expect(screen.getByText('No picks for this date yet.')).toBeTruthy();
    expect(screen.queryByText('Featured pick')).toBeNull();

    rerender(<PredictionsHero {...baseProps} featured={null} apiFailed={false} />);
    expect(screen.getByText('Your next pick starts here')).toBeTruthy();
    expect(screen.queryByText('Your next pick starts here.')).toBeNull();
  });

  it('summarises settled history in tiles only when a summary exists', () => {
    const { rerender } = render(<PredictionsHero {...baseProps} featured={null} />);
    // With no settled history there are no dash placeholders — one honest line.
    expect(screen.getByText(/History metrics appear once picks settle/)).toBeTruthy();
    expect(screen.queryByText('History wins')).toBeNull();
    expect(screen.queryByText('—')).toBeNull();

    rerender(<PredictionsHero {...baseProps} featured={null} history={[historyPick]} />);
    expect(screen.getByText('History wins')).toBeTruthy();
    expect(screen.getByText('1 / 1')).toBeTruthy();
    expect(screen.getByText(/flat 1-unit stake per settled pick/)).toBeTruthy();
  });
});
