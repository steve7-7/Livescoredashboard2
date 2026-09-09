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

vi.mock('@/app/context/AuthContext', () => ({
  useAuth: () => ({ user: null }),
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

describe('SureBets page header', () => {
  beforeEach(() => {
    localStorage.clear();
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

  it('does not pin itself, so the global nav keeps the only sticky bar', async () => {
    const { container } = render(<SureBets />);

    await waitFor(() => expect(screen.getByText('Arsenal')).toBeTruthy());

    // AppLayout pins the global nav at `sticky top-0 z-50` (Header.tsx:41).
    // This page used to pin its own header at the same offset and z-index, so
    // the two bars fought for top-0 and the page header painted over the nav.
    const header = container.querySelector('header');
    expect(header).toBeTruthy();
    expect(header!.className).not.toMatch(/\bsticky\b/);
    expect(header!.className).not.toMatch(/\btop-0\b/);
    expect(header!.className).not.toMatch(/\bfixed\b/);

    // The header itself is still there — title and badge, just not pinned.
    expect(screen.getByText('Sure Bets')).toBeTruthy();
    expect(screen.getByText('Premium')).toBeTruthy();
  });
});
