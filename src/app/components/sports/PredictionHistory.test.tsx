import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import * as betigoloApi from '@/app/services/betigoloApi';
import PredictionHistory from './PredictionHistory';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('PredictionHistory data sharing and return metrics', () => {
  it('shares normalized settled rows and distinguishes net profit from gross return', async () => {
    vi.spyOn(betigoloApi, 'getBetigoloHistory').mockResolvedValue({
      data: [{
        id: 'settled-1',
        home_team: 'Arsenal',
        away_team: 'Chelsea',
        home_score: 2,
        away_score: 1,
        prediction: 'Arsenal win',
        result: 'home',
        odds: '1.85',
        league: 'Premier League',
        country: 'England',
        date: '2026-09-25',
      }],
      error: null,
      rawResponse: null,
    });
    const onPredictionsLoaded = vi.fn();

    render(<PredictionHistory onPredictionsLoaded={onPredictionsLoaded} />);

    await waitFor(() => expect(onPredictionsLoaded).toHaveBeenCalled());
    const loaded = onPredictionsLoaded.mock.calls[0]?.[0];
    expect(loaded).toHaveLength(1);
    expect(loaded?.[0]).toMatchObject({
      homeTeam: 'Arsenal',
      prediction: 'Arsenal win',
      outcome: 'win',
      profitNum: 0.85,
    });
    expect(screen.getByText('Net profit (1u)')).toBeTruthy();
    expect(screen.getByText('+0.85u')).toBeTruthy();
    expect(screen.getByText('Total return (1u)')).toBeTruthy();
    expect(screen.getByText('1.85u')).toBeTruthy();
  });

  it('does not share sample fallback rows as verified history', async () => {
    vi.spyOn(betigoloApi, 'getBetigoloHistory').mockResolvedValue({
      data: [{ id: 'demo-1', home_team: 'Demo FC', away_team: 'Example FC' }],
      error: 'History provider unavailable; showing sample data.',
      rawResponse: null,
    });
    const onPredictionsLoaded = vi.fn();

    render(<PredictionHistory onPredictionsLoaded={onPredictionsLoaded} />);

    await waitFor(() => expect(onPredictionsLoaded).toHaveBeenCalledWith(null));
    expect(screen.queryByText('Demo FC')).toBeNull();
  });
});
