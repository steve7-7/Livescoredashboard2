import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';

const fetchSupabaseApi = vi.fn();
const getPredictions = vi.fn();

vi.mock('@/app/services/supabaseApi', () => ({
  fetchSupabaseApi: (...args: unknown[]) => fetchSupabaseApi(...args),
}));

vi.mock('@/app/services/footballApi', () => ({
  getPredictions: () => getPredictions(),
}));

// Mutable so a single file can cover both a free user and a premium user.
let mockUser: { plan?: string } | null = null;

vi.mock('@/app/context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser }),
}));

vi.mock('react-router', () => ({
  useNavigate: () => vi.fn(),
}));

const { SureBets } = await import('./SureBets');

const PREDICTIONS_OK = {
  pagination: { no_of_docs_total: 1, no_of_docs_in_page: 1, page: 1 },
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

describe('SureBets premium upsell', () => {
  beforeEach(() => {
    localStorage.clear();
    mockUser = null;
    fetchSupabaseApi.mockReset();
    getPredictions.mockReset();
    getPredictions.mockResolvedValue({ data: null, error: null });
    fetchSupabaseApi.mockImplementation((service: string) =>
      service === 'sureBetsLeagues' ? Promise.resolve(LEAGUES_OK) : Promise.resolve(PREDICTIONS_OK),
    );
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('shows exactly one page-level premium CTA to a free user', async () => {
    const { container } = render(<SureBets />);

    await waitFor(() => expect(screen.getByText('Arsenal')).toBeTruthy());

    // The regression: the sticky header carried its own "Unlock today's picks"
    // button *and* the banner below carried "Go Premium", so the page opened
    // with two competing premium cards. One banner is the intended pattern —
    // it matches PredictionsList (single banner + per-card upsell).
    expect(screen.getAllByRole('button', { name: /premium/i }).length).toBe(1);
    expect(screen.getByRole('button', { name: /go premium/i })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /unlock today/i })).toBeNull();

    // The CTA lives in the banner in <main>; the page header is chrome only.
    const header = container.querySelector('header');
    expect(header).toBeTruthy();
    expect(header!.querySelectorAll('button').length).toBe(0);
  });

  it('keeps the banner that explains what the paywall covers', async () => {
    render(<SureBets />);

    await waitFor(() => expect(screen.getByText('Arsenal')).toBeTruthy());

    expect(screen.getByText(/Today’s upcoming picks are Premium/)).toBeTruthy();
    expect(screen.getByText(/Review completed results for free/)).toBeTruthy();
  });

  it('shows no premium upsell to a premium user', async () => {
    mockUser = { plan: 'premium' };

    render(<SureBets />);

    await waitFor(() => expect(screen.getByText('Arsenal')).toBeTruthy());

    expect(screen.queryByRole('button', { name: /premium/i })).toBeNull();
    expect(screen.queryByText(/Today’s upcoming picks are Premium/)).toBeNull();
  });
});
