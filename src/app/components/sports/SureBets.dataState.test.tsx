import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const fetchSupabaseApi = vi.fn();

vi.mock('@/app/services/supabaseApi', () => ({
  fetchSupabaseApi: (...args: unknown[]) => fetchSupabaseApi(...args),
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

    render(<SureBets />);

    await waitFor(() => expect(screen.getByText('Arsenal')).toBeTruthy());
    expect(screen.getByText('Chelsea')).toBeTruthy();
    expect(screen.getByText('Premier League')).toBeTruthy();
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
