import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { Prediction } from '../../data/mockData';
import { useEspnSecondOpinion } from '../../hooks/useEspnSecondOpinion';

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

vi.mock('../../hooks/useEspnSecondOpinion', () => ({
  useEspnSecondOpinion: vi.fn(),
}));

const opinionMock = vi.mocked(useEspnSecondOpinion);

const { PredictionCard } = await import('./PredictionCard');

const PREDICTION: Prediction = {
  id: 'api-1',
  homeTeam: 'Arsenal',
  awayTeam: 'Chelsea',
  homeLogo: '',
  awayLogo: '',
  league: 'Premier League',
  date: new Date(Date.now() + 3_600_000).toISOString(),
  prediction: 'Arsenal win',
  pickCode: '1',
  odds: '1.80',
  confidence: 72,
  isPremium: true,
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('PredictionCard ESPN second opinion', () => {
  it('shows the ESPN read with an agreement badge when ESPN backs the pick', () => {
    opinionMock.mockReturnValue({
      status: 'ready',
      opinion: {
        home: 58, draw: 22, away: 20, favorite: 'home',
        source: 'predictor', eventId: '704624', outcome: 'home', agrees: true,
      },
    });
    render(<PredictionCard prediction={PREDICTION} onUpgrade={() => {}} />);

    expect(screen.getByText('ESPN Predictor')).toBeTruthy();
    expect(screen.getByText('Arsenal 58% · Draw 22% · Chelsea 20%')).toBeTruthy();
    expect(screen.getByText('Agrees with pick')).toBeTruthy();
    // The published pick stays primary — the opinion sits beneath it.
    expect(screen.getByText('Arsenal win')).toBeTruthy();
  });

  it('labels the fallback source and flags disagreement', () => {
    opinionMock.mockReturnValue({
      status: 'ready',
      opinion: {
        home: 25, draw: 25, away: 50, favorite: 'away',
        source: 'probabilities', eventId: '704624', outcome: 'home', agrees: false,
      },
    });
    render(<PredictionCard prediction={PREDICTION} onUpgrade={() => {}} />);

    expect(screen.getByText('ESPN win probability')).toBeTruthy();
    expect(screen.getByText('Differs from pick')).toBeTruthy();
  });

  it('shows the read with no badge when agreement is unknowable', () => {
    opinionMock.mockReturnValue({
      status: 'ready',
      opinion: {
        home: 58, draw: null, away: 42, favorite: 'home',
        source: 'predictor', eventId: '704624', outcome: null, agrees: null,
      },
    });
    render(
      <PredictionCard
        prediction={{ ...PREDICTION, prediction: 'Over 2.5 goals', pickCode: 'over_2.5' }}
        onUpgrade={() => {}}
      />,
    );

    expect(screen.getByText('Arsenal 58% · Chelsea 42%')).toBeTruthy();
    expect(screen.queryByText('Agrees with pick')).toBeNull();
    expect(screen.queryByText('Differs from pick')).toBeNull();
  });

  it('renders nothing while loading or unavailable', () => {
    opinionMock.mockReturnValue({ status: 'loading', opinion: null });
    const { rerender } = render(<PredictionCard prediction={PREDICTION} onUpgrade={() => {}} />);
    expect(screen.queryByText('ESPN Predictor')).toBeNull();

    opinionMock.mockReturnValue({ status: 'unavailable', opinion: null });
    rerender(<PredictionCard prediction={PREDICTION} onUpgrade={() => {}} />);
    expect(screen.queryByText('ESPN Predictor')).toBeNull();
  });

  it('hides the opinion on locked cards so it cannot leak the pick', () => {
    opinionMock.mockReturnValue({
      status: 'ready',
      opinion: {
        home: 58, draw: 22, away: 20, favorite: 'home',
        source: 'predictor', eventId: '704624', outcome: 'home', agrees: true,
      },
    });
    render(<PredictionCard prediction={PREDICTION} onUpgrade={() => {}} forceLocked />);

    expect(screen.queryByText('ESPN Predictor')).toBeNull();
    expect(opinionMock).toHaveBeenCalledWith(PREDICTION, { enabled: false });
  });
});
