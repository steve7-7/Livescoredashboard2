import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { Prediction } from '../../data/mockData';

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: null }),
}));

vi.mock('../../hooks/useSavedPredictions', () => ({
  useSavedPredictions: () => ({
    isSaved: () => false,
    toggleSaved: vi.fn(),
    savedPredictions: new Set<string>(),
    loading: false,
  }),
}));

vi.mock('react-router', () => ({
  useNavigate: () => vi.fn(),
}));

const { PredictionCard } = await import('./PredictionCard');

const PREDICTION: Prediction = {
  id: 'api-1',
  homeTeam: 'Arsenal',
  awayTeam: 'Chelsea',
  homeLogo: 'https://a.espncdn.com/arsenal.png',
  awayLogo: 'https://a.espncdn.com/chelsea.png',
  league: 'Premier League',
  leagueLogo: 'https://a.espncdn.com/epl.png',
  leagueFlag: 'https://a.espncdn.com/eng.png',
  date: '2026-09-20T16:30:00.000Z',
  prediction: 'Arsenal win',
  odds: '1.80',
  confidence: 72,
  isPremium: true,
};

afterEach(cleanup);

describe('PredictionCard ESPN artwork', () => {
  it('renders club crests plus the league crest and flag', () => {
    render(<PredictionCard prediction={PREDICTION} onUpgrade={() => {}} />);

    const images = document.querySelectorAll('img');
    const srcs = [...images].map((img) => img.getAttribute('src'));
    expect(srcs).toContain('https://a.espncdn.com/arsenal.png');
    expect(srcs).toContain('https://a.espncdn.com/chelsea.png');
    expect(srcs).toContain('https://a.espncdn.com/epl.png');
    expect(srcs).toContain('https://a.espncdn.com/eng.png');
    expect(screen.getByText('Premier League')).toBeTruthy();
  });

  it('wraps long team names inside narrow prediction cards', () => {
    const homeTeam = 'Club Atlético Independiente del Valle';
    const awayTeam = 'Sporting Clube de Portugal';
    render(
      <PredictionCard
        prediction={{ ...PREDICTION, homeTeam, awayTeam }}
        onUpgrade={() => {}}
      />,
    );

    expect(screen.getByRole('article').className).toContain('min-w-0');
    for (const team of [homeTeam, awayTeam]) {
      const label = screen.getByText(team);
      expect(label.className).toContain('line-clamp-2');
      expect(label.className).toContain('break-words');
    }
  });

  it('renders text-only league labels when ESPN artwork is missing', () => {
    const { leagueLogo: _l, leagueFlag: _f, ...bare } = PREDICTION;
    void _l;
    void _f;
    render(
      <PredictionCard
        prediction={{ ...bare, homeLogo: '', awayLogo: '' }}
        onUpgrade={() => {}}
      />,
    );

    expect(document.querySelectorAll('img')).toHaveLength(0);
    expect(screen.getByText('Premier League')).toBeTruthy();
    // Initials take over for the missing crests.
    expect(screen.getByText('A')).toBeTruthy();
    expect(screen.getByText('C')).toBeTruthy();
  });
});
