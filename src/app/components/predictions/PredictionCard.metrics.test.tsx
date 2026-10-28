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

vi.mock('../../hooks/useEspnSecondOpinion', () => ({
  useEspnSecondOpinion: () => ({ status: 'loading', opinion: null }),
}));

const { PredictionCard } = await import('./PredictionCard');

const PREDICTION: Prediction = {
  id: 'api-1',
  homeTeam: 'Arsenal',
  awayTeam: 'Chelsea',
  homeLogo: '',
  awayLogo: '',
  league: 'Premier League',
  date: '2026-09-20T16:30:00.000Z',
  prediction: 'Arsenal win',
  pickCode: '1',
  odds: '1.80',
  confidence: 72,
  isPremium: true,
};

function renderCard(overrides: Partial<Prediction> = {}) {
  return render(<PredictionCard prediction={{ ...PREDICTION, ...overrides }} onUpgrade={() => {}} />);
}

afterEach(cleanup);

describe('PredictionCard model-vs-market read', () => {
  it('shows the confidence band and a full-width meter', () => {
    renderCard();
    expect(screen.getByText('72% · Strong')).toBeTruthy();

    const meter = screen.getByRole('meter', { name: 'Model confidence' });
    expect(meter.getAttribute('aria-valuenow')).toBe('72');
    expect(meter.getAttribute('aria-valuemin')).toBe('0');
    expect(meter.getAttribute('aria-valuemax')).toBe('100');
    expect((meter.firstElementChild as HTMLElement).style.width).toBe('72%');
  });

  it('bands a middling pick as fair and a weak one as cautious', () => {
    const { rerender } = renderCard({ confidence: 61 });
    expect(screen.getByText('61% · Fair')).toBeTruthy();

    rerender(<PredictionCard prediction={{ ...PREDICTION, confidence: 41 }} onUpgrade={() => {}} />);
    expect(screen.getByText('41% · Cautious')).toBeTruthy();
  });

  it('states what the price implies and the gap against the model', () => {
    renderCard();
    // 1.80 claims 56%; the model's 72% is 16 points above it.
    expect(screen.getByText('Price implies 56%')).toBeTruthy();
    expect(screen.getByText('+16 pts vs market')).toBeTruthy();
  });

  it('prints a negative gap rather than hiding a pick the market likes more', () => {
    renderCard({ confidence: 30, odds: '1.80' });
    expect(screen.getByText('-26 pts vs market')).toBeTruthy();
  });

  it('stays silent when the model and the price agree', () => {
    renderCard({ confidence: 56, odds: '1.80' });
    expect(screen.getByText('Price implies 56%')).toBeTruthy();
    expect(screen.queryByText(/pts vs market/)).toBeNull();
  });

  it('says so when there is no usable price instead of inventing one', () => {
    renderCard({ odds: '—' });
    expect(screen.getByText('No market price')).toBeTruthy();
    expect(screen.queryByText(/pts vs market/)).toBeNull();
  });

  it('names the market on the pick row, falling back to the neutral label', () => {
    const { rerender } = renderCard();
    expect(screen.getByText('Match result')).toBeTruthy();

    rerender(
      <PredictionCard
        prediction={{ ...PREDICTION, pickCode: 'gg', prediction: 'Both teams to score' }}
        onUpgrade={() => {}}
      />
    );
    // The pick text and the market name coincide, so the heading stays neutral
    // rather than printing the same words twice.
    expect(screen.getAllByText('Both teams to score')).toHaveLength(1);
    expect(screen.getByText('Pick')).toBeTruthy();

    rerender(
      <PredictionCard
        prediction={{ ...PREDICTION, pickCode: undefined, prediction: 'Win either half' }}
        onUpgrade={() => {}}
      />
    );
    expect(screen.getByText('Pick')).toBeTruthy();
  });
});

describe('PredictionCard kick-off countdown', () => {
  it('counts down to a kick-off that has not happened yet', () => {
    renderCard({ date: new Date(Date.now() + 3 * 3_600_000).toISOString() });
    expect(screen.getByText(/^in \d+h/)).toBeTruthy();
  });

  it('drops the countdown once the match is under way', () => {
    renderCard({ date: new Date(Date.now() - 3 * 3_600_000).toISOString() });
    expect(screen.queryByText(/^in \d/)).toBeNull();
    expect(screen.queryByText('Kicking off')).toBeNull();
  });
});
