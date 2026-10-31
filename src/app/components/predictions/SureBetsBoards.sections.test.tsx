import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';

/**
 * Which blocks of the ported board render.
 *
 * `/sure-bets` mounts the whole board; `/predictions` asks for `['tips']` so it
 * gets the card section without a second copy of the ticker, the spotlight, the
 * daily game and the results table. Both behaviours are pinned here, plus the
 * promise that a tips-only mount does not pay for the settled-history fetch.
 */

const fetchSupabaseApi = vi.fn();
const getPredictions = vi.fn();
const getBetigoloHistory = vi.fn();
const attachTipForm = vi.fn();

vi.mock('@/app/services/supabaseApi', () => ({
  fetchSupabaseApi: (...args: unknown[]) => fetchSupabaseApi(...args),
}));

vi.mock('@/app/services/footballApi', async () => {
  const actual = await vi.importActual<typeof import('@/app/services/footballApi')>(
    '@/app/services/footballApi',
  );
  return { ...actual, getPredictions: () => getPredictions() };
});

vi.mock('@/app/services/betigoloApi', async () => {
  const actual = await vi.importActual<typeof import('@/app/services/betigoloApi')>(
    '@/app/services/betigoloApi',
  );
  return { ...actual, getBetigoloHistory: (...args: unknown[]) => getBetigoloHistory(...args) };
});

vi.mock('@/app/services/espnPredictionAssets', () => ({
  attachPredictionAssets: async (predictions: any[]) =>
    predictions.map((prediction) => ({
      ...prediction,
      homeLogo: 'https://assets.test/arsenal.png',
      awayLogo: 'https://assets.test/chelsea.png',
      leagueLogo: null,
      leagueFlag: null,
    })),
}));

vi.mock('@/app/services/espnTipForm', async () => {
  const actual = await vi.importActual<typeof import('@/app/services/espnTipForm')>(
    '@/app/services/espnTipForm',
  );
  return { ...actual, attachTipForm: (...args: unknown[]) => attachTipForm(...args) };
});

const { SureBetsBoards } = await import('./SureBetsBoards');
const predictionsPage = (await import('@/app/pages/PredictionsList.tsx?raw')).default;

const PREDICTIONS_OK = {
  matches: [
    {
      id: 'm1',
      home_team: 'Arsenal',
      away_team: 'Chelsea',
      date: '2026-11-02',
      date_time: '2026-11-02T14:00:00',
      league: '47',
      prediction: '1',
      prediction_odd: 1.85,
      prediction_probability: 62,
      is_finished: false,
    },
  ],
};

beforeEach(() => {
  localStorage.clear();
  fetchSupabaseApi.mockReset().mockResolvedValue(PREDICTIONS_OK);
  getPredictions.mockReset().mockResolvedValue({ data: [], error: null });
  getBetigoloHistory.mockReset().mockResolvedValue({ data: [], error: null });
  attachTipForm.mockReset().mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('SureBetsBoards sections', () => {
  it('renders only the tips card when asked for the tips section', async () => {
    render(<SureBetsBoards sections={['tips']} />);

    await waitFor(() => expect(screen.getByText("Today's featured tips")).toBeTruthy());
    // The card renders once the feed resolves; the match line is split across
    // nested nodes, so the assertion is on the card's rendered text.
    await waitFor(() => expect(document.body.textContent).toContain('Arsenal vs Chelsea'));
    expect(screen.getByText('Arsenal win')).toBeTruthy();

    // The other five blocks stay on /sure-bets.
    expect(screen.queryByText('Match of the Day')).toBeNull();
    expect(screen.queryByText(/Quick Predict/)).toBeNull();
    expect(screen.queryByText('Recent tip results')).toBeNull();
    expect(screen.queryByText("This week's performance")).toBeNull();
  });

  it('does not fetch settled history for a tips-only mount', async () => {
    render(<SureBetsBoards sections={['tips']} />);

    await waitFor(() => expect(screen.getByText("Today's featured tips")).toBeTruthy());
    expect(getBetigoloHistory).not.toHaveBeenCalled();
  });

  it('still renders the whole board by default', async () => {
    render(<SureBetsBoards />);

    await waitFor(() => expect(screen.getByText("Today's featured tips")).toBeTruthy());
    expect(screen.getByText('Recent tip results')).toBeTruthy();
    expect(getBetigoloHistory).toHaveBeenCalled();
  });

  it('mounts the tips card on the predictions page', () => {
    // Lazy-mounted, so the assertion is on the source rather than a render.
    expect(predictionsPage).toContain("sections={['tips']}");
    expect(predictionsPage).toContain("import('../components/predictions/SureBetsBoards')");
  });
});
