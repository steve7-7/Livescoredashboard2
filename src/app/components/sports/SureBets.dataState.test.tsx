import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const fetchSupabaseApi = vi.fn();
const getPredictions = vi.fn();

vi.mock('@/app/services/supabaseApi', () => ({
  fetchSupabaseApi: (...args: unknown[]) => fetchSupabaseApi(...args),
}));

// The backup feed (football-prediction-api), routed through the same proxy.
vi.mock('@/app/services/footballApi', () => ({
  getPredictions: () => getPredictions(),
}));

vi.mock('@/app/services/espnPredictionAssets', () => ({
  attachPredictionAssets: async (predictions: any[]) => predictions.map((prediction) => ({
    ...prediction,
    homeLogo: 'https://assets.test/arsenal.png',
    awayLogo: 'https://assets.test/chelsea.png',
    leagueLogo: 'https://assets.test/premier-league.png',
    leagueFlag: 'https://flagcdn.com/w20/gb-eng.png',
  })),
}));

vi.mock('@/app/context/AuthContext', () => ({
  useAuth: () => ({ user: null }),
}));

vi.mock('react-router', () => ({
  useNavigate: () => vi.fn(),
}));

const { SureBets } = await import('./SureBets');

const PREDICTIONS_OK = {
  pagination: { no_of_docs_total: 120, no_of_docs_in_page: 10, page: 1 },
  matches: [
    {
      id: 'm1',
      home_team: 'Arsenal',
      away_team: 'Chelsea',
      date: '2026-08-30',
      date_time: '2026-08-30T14:00:00',
      league: '47',
      prediction: '1',
      prediction_odd: 1.85,
      prediction_probability: 62,
      is_finished: false,
    },
  ],
};

const LEAGUES_OK = { league: [{ id: '47', name: 'Premier League' }] };

/** Mirrors fetchSupabaseApi: it throws with the upstream `error` message. */
function httpError(message: string) {
  return Promise.reject(new Error(message));
}

describe('SureBets data states', () => {
  beforeEach(() => {
    localStorage.clear();
    fetchSupabaseApi.mockReset();
    getPredictions.mockReset();
    getPredictions.mockResolvedValue({ data: null, error: null });
  });

  afterEach(() => {
    // RTL auto-cleanup only registers when vitest `globals` are on; this
    // project runs with globals: false, so clean up manually.
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders matches when both endpoints succeed', async () => {
    fetchSupabaseApi.mockImplementation((service: string) =>
      service === 'sureBetsLeagues' ? Promise.resolve(LEAGUES_OK) : Promise.resolve(PREDICTIONS_OK),
    );

    const { container } = render(<SureBets />);

    await waitFor(() => expect(screen.getByText('Arsenal')).toBeTruthy());
    expect(screen.getByText('Chelsea')).toBeTruthy();
    expect(screen.getByText('Premier League')).toBeTruthy();
    await waitFor(() => {
      expect(container.querySelector('img[alt="Arsenal crest"]')?.getAttribute('src')).toBe('https://assets.test/arsenal.png');
      expect(container.querySelector('img[alt="Chelsea crest"]')?.getAttribute('src')).toBe('https://assets.test/chelsea.png');
      expect(container.querySelector('img[alt="Premier League country flag"]')?.getAttribute('src')).toBe('https://flagcdn.com/w20/gb-eng.png');
    });
  });

  it('resolves league names from a nested league lookup response', async () => {
    fetchSupabaseApi.mockImplementation((service: string) =>
      service === 'sureBetsLeagues'
        ? Promise.resolve({ data: { league: [{ league_id: '47', displayName: 'Premier League' }] } })
        : Promise.resolve(PREDICTIONS_OK),
    );

    render(<SureBets />);

    await waitFor(() => expect(screen.getByText('Premier League')).toBeTruthy());
    expect(screen.queryByText('League 47')).toBeNull();
  });

  it('still renders predictions when the leagues lookup fails', async () => {
    fetchSupabaseApi.mockImplementation((service: string) =>
      service === 'sureBetsLeagues'
        ? httpError('RAPIDAPI_TODAY_FOOTBALL_PREDICTION_KEY is not configured')
        : Promise.resolve(PREDICTIONS_OK),
    );

    render(<SureBets />);

    // A failing league list must not take the whole page down.
    await waitFor(() => expect(screen.getByText('Arsenal')).toBeTruthy());
    expect(screen.queryByText(/Error Loading Predictions/i)).toBeNull();
  });

  it('surfaces the real upstream error instead of a generic message', async () => {
    fetchSupabaseApi.mockImplementation((service: string) =>
      service === 'sureBetsLeagues'
        ? Promise.resolve(LEAGUES_OK)
        : httpError('RAPIDAPI_TODAY_FOOTBALL_PREDICTION_KEY is not configured'),
    );

    render(<SureBets />);

    await waitFor(() => expect(screen.getByText(/Error Loading Predictions/i)).toBeTruthy());
    expect(screen.getByText(/RAPIDAPI_TODAY_FOOTBALL_PREDICTION_KEY is not configured/)).toBeTruthy();
  });

  it('recovers after a failed load when the user retries', async () => {
    fetchSupabaseApi.mockImplementation((service: string) => {
      if (service === 'sureBetsLeagues') return Promise.resolve(LEAGUES_OK);
      return httpError('Upstream API request failed');
    });

    render(<SureBets />);
    await waitFor(() => expect(screen.getByText(/Error Loading Predictions/i)).toBeTruthy());

    // The provider recovers: retry now succeeds.
    fetchSupabaseApi.mockImplementation((service: string) =>
      service === 'sureBetsLeagues' ? Promise.resolve(LEAGUES_OK) : Promise.resolve(PREDICTIONS_OK),
    );

    fireEvent.click(screen.getByRole('button', { name: /Try Again/i }));

    await waitFor(() => expect(screen.getByText('Arsenal')).toBeTruthy());
  });

  it('falls back to the football-prediction-api feed when Sure Bets is down', async () => {
    fetchSupabaseApi.mockImplementation((service: string) =>
      service === 'sureBetsLeagues'
        ? Promise.resolve(LEAGUES_OK)
        : httpError('RAPIDAPI_TODAY_FOOTBALL_PREDICTION_KEY is not configured'),
    );
    getPredictions.mockResolvedValue({
      data: [
        {
          id: 40838,
          start_date: '2026-08-30T19:00:00',
          home_team: 'Feyenoord',
          away_team: 'VVV-Venlo',
          prediction: '1',
          probabilities: { '1': 0.542, X: 0.296, '2': 0.163 },
          odds: { '1': 1.217, X: 6.168, '2': 12.205 },
          competition_name: 'Eredivisie',
          status: 'pending',
          result: '',
        },
        {
          // Finished matches are never premium-locked, so odds are visible —
          // and the score is checked against the stored prediction.
          id: 40839,
          start_date: '2026-08-29T19:00:00',
          home_team: 'Ajax',
          away_team: 'PSV',
          prediction: '1',
          probabilities: { '1': 0.61, X: 0.22, '2': 0.17 },
          odds: { '1': 1.65, X: 4.1, '2': 5.2 },
          competition_name: 'Eredivisie',
          status: 'finished',
          result: '2-1',
        },
      ],
      error: null,
    });

    render(<SureBets />);

    // Real picks render, mapped into the Sure Bets card shape…
    await waitFor(() => expect(screen.getByText('Feyenoord')).toBeTruthy());
    expect(screen.getAllByText('Eredivisie')).toHaveLength(2);
    expect(screen.getByText('1.65')).toBeTruthy(); // odds for the predicted outcome
    expect(screen.getByText('61% probability')).toBeTruthy();
    expect(screen.getByText('2-1')).toBeTruthy();
    expect(screen.getByText(/Correct/i)).toBeTruthy(); // 2-1 == prediction "1"

    // …and the failover says so, quoting the original reason.
    expect(screen.getByText(/Showing the backup predictions feed/i)).toBeTruthy();
    expect(screen.getByText(/RAPIDAPI_TODAY_FOOTBALL_PREDICTION_KEY is not configured/)).toBeTruthy();
    expect(screen.queryByText(/Error Loading Predictions/i)).toBeNull();
  });

  it('still shows the error when both feeds fail', async () => {
    fetchSupabaseApi.mockImplementation((service: string) =>
      service === 'sureBetsLeagues'
        ? Promise.resolve(LEAGUES_OK)
        : httpError('RAPIDAPI_TODAY_FOOTBALL_PREDICTION_KEY is not configured'),
    );
    getPredictions.mockResolvedValue({ data: null, error: 'Supabase API returned 503' });

    render(<SureBets />);

    await waitFor(() => expect(screen.getByText(/Error Loading Predictions/i)).toBeTruthy());
    expect(screen.queryByText(/Showing the backup predictions feed/i)).toBeNull();
  });

  it('distinguishes "the API returned no matches" from "filters hid them"', async () => {
    fetchSupabaseApi.mockImplementation((service: string) =>
      service === 'sureBetsLeagues'
        ? Promise.resolve(LEAGUES_OK)
        : Promise.resolve({ pagination: { no_of_docs_total: 0, no_of_docs_in_page: 10, page: 1 }, matches: [] }),
    );

    render(<SureBets />);

    await waitFor(() => expect(screen.getByText(/No matches found/i)).toBeTruthy());
    // Nothing to filter, so the copy must not blame the user's filters.
    expect(screen.queryByText(/Try adjusting your search or filters/i)).toBeNull();
  });
});
