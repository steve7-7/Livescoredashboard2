import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

const getPredictions = vi.fn();
const getFederations = vi.fn();
const getMarkets = vi.fn();
const getBetigoloHistory = vi.fn();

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

vi.mock('../services/betigoloApi', async () => {
  const actual = await vi.importActual<typeof import('../services/betigoloApi')>(
    '../services/betigoloApi'
  );
  return { ...actual, getBetigoloHistory: () => getBetigoloHistory() };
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

const SETTLED_TIP = {
  id: 'graded-42', home_team: 'Rangers', away_team: 'Celtic',
  home_score: 2, away_score: 1, prediction: 'Home Win',
  result: 'home', league: 'Scottish Premiership', country: 'Scotland',
  odds: '1.80', date: '2026-09-24',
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

describe('PredictionsList page', () => {
  beforeEach(() => {
    getPredictions.mockReset();
    getFederations.mockReset();
    getMarkets.mockReset();
    getBetigoloHistory.mockReset();
    getPredictions.mockResolvedValue({ data: [API_PREDICTION], error: null });
    getFederations.mockResolvedValue({ data: [] });
    getMarkets.mockResolvedValue({ data: [] });
    getBetigoloHistory.mockResolvedValue({ data: [SETTLED_TIP], error: null, rawResponse: null });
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

  it('places settled prediction history after the current feed with a jump link', async () => {
    const { container } = await renderAt('/predictions');
    const history = screen.getByRole('region', { name: 'History Predictions' });

    expect(screen.getByRole('link', { name: 'History predictions' }).getAttribute('href')).toBe('#prediction-history');
    expect(history.id).toBe('prediction-history');
    expect(container.querySelector('[data-prediction-id]')!.compareDocumentPosition(history) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await waitFor(() => expect(within(history).getByText('Rangers')).toBeTruthy());
    expect(history.textContent).toContain('Scotland • Scottish Premiership');
    // Once per page consumer: the won-predictions ticker and the history
    // section each load the settled feed a single time.
    expect(getBetigoloHistory).toHaveBeenCalledTimes(2);
  });

  it('does not pass off sample history as actual settled predictions when the provider fails', async () => {
    getBetigoloHistory.mockResolvedValue({
      data: [SETTLED_TIP], error: 'Provider unavailable; showing demo history.', rawResponse: null,
    });
    await renderAt('/predictions');
    const history = screen.getByRole('region', { name: 'History Predictions' });

    await waitFor(() => expect(within(history).getByText(/Prediction history is currently unavailable/)).toBeTruthy());
    expect(within(history).queryByText('Rangers')).toBeNull();
    expect(within(history).queryByText('Wins')).toBeNull();
  });
});
