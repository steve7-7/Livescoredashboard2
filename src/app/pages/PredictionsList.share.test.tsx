import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

const getPredictions = vi.fn();
const getFederations = vi.fn();
const getMarkets = vi.fn();

// Real normalizer (it mints the `api-<id>` ids the deep links carry), fake HTTP.
vi.mock('../services/footballApi', async () => {
  const actual = await vi.importActual<typeof import('../services/footballApi')>(
    '../services/footballApi'
  );
  return {
    ...actual,
    getPredictions: (...args: unknown[]) => getPredictions(...args),
    getFederations: () => getFederations(),
    getMarkets: () => getMarkets(),
  };
});

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: null }),
}));

vi.mock('../hooks/useSavedPredictions', () => ({
  useSavedPredictions: () => ({
    isSaved: () => false,
    toggleSaved: vi.fn(),
    savedPredictions: new Set<string>(),
    loading: false,
  }),
}));

const { PredictionsList } = await import('./PredictionsList');

const API_PREDICTION = {
  id: 1,
  home_name: 'Feyenoord',
  away_name: 'VVV-Venlo',
  start_date: '2026-08-30T19:00:00Z',
  competition_name: 'Eredivisie',
  prediction: '1',
  probability: 0.54,
  odds: { '1': 1.22, X: 6.1, '2': 12.2 },
  market: 'gg',
  federation: 'Worldwide',
};

async function renderAt(url: string) {
  const utils = render(
    <MemoryRouter initialEntries={[url]}>
      <PredictionsList />
    </MemoryRouter>
  );
  await waitFor(() => expect(utils.container.querySelector('[data-prediction-id]')).toBeTruthy());
  return utils;
}

describe('shared prediction links', () => {
  beforeEach(() => {
    getPredictions.mockReset();
    getFederations.mockReset();
    getMarkets.mockReset();
    getPredictions.mockResolvedValue({ data: [API_PREDICTION], error: null });
    getFederations.mockResolvedValue({ data: [] });
    getMarkets.mockResolvedValue({ data: [] });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('opens the day and market the sender shared, not today', async () => {
    const { container } = await renderAt('/predictions?date=2026-08-30&market=gg&match=api-1');

    expect((container.querySelector('input[type="date"]') as HTMLInputElement).value).toBe(
      '2026-08-30'
    );
    expect(getPredictions).toHaveBeenCalledWith(
      expect.objectContaining({ iso_date: '2026-08-30', market: 'gg' })
    );
  });

  it('highlights the card the link points at', async () => {
    const { container } = await renderAt('/predictions?date=2026-08-30&match=api-1');

    const card = container.querySelector('[data-prediction-id="api-1"]');
    expect(card).toBeTruthy();
    expect(card?.className).toContain('ring-accent');
    expect(container.querySelectorAll('[data-prediction-id]')).toHaveLength(1);
  });

  it('renders a plain feed when the link carries no match', async () => {
    const { container } = await renderAt('/predictions');

    const card = container.querySelector('[data-prediction-id="api-1"]');
    expect(card?.className).not.toContain('ring-accent');
  });
});
