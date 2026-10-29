import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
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

  it('never counts a row the feed has not graded', async () => {
    // The normalizer has to return an outcome for every row, and an unscored one
    // falls back to 0-0 → "win". Counting those would print a perfect strike
    // rate for a feed that has graded nothing, so they are dropped instead.
    vi.spyOn(betigoloApi, 'getBetigoloHistory').mockResolvedValue({
      data: [
        { id: 'unscored-1', home_team: 'Arsenal', away_team: 'Chelsea' },
        { id: 'unscored-2', home_team: 'Spurs', away_team: 'Everton' },
      ],
      error: null,
      rawResponse: null,
    });
    const onPredictionsLoaded = vi.fn();

    render(<PredictionHistory onPredictionsLoaded={onPredictionsLoaded} />);

    await waitFor(() => expect(onPredictionsLoaded).toHaveBeenCalledWith(null));
    expect(screen.queryByText('Wins')).toBeNull();
    expect(screen.getByText('Prediction history is currently unavailable.')).toBeTruthy();
  });

  it('keeps the settled rows when the feed also sends ungraded ones', async () => {
    vi.spyOn(betigoloApi, 'getBetigoloHistory').mockResolvedValue({
      data: [
        { id: 'unscored', home_team: 'Arsenal', away_team: 'Chelsea' },
        { id: 'graded', home_team: 'Spurs', away_team: 'Everton', home_score: 2, away_score: 0, result: 'home', odds: '2.00', date: '2026-10-20' },
      ],
      error: null,
      rawResponse: null,
    });

    render(<PredictionHistory />);

    await waitFor(() => expect(screen.getByText('1 of 1 completed predictions')).toBeTruthy());
    expect(screen.queryByText('Arsenal')).toBeNull();
    expect(screen.getByText('Spurs')).toBeTruthy();
  });

  it('offers a retry that re-asks the feed', async () => {
    const history = vi.spyOn(betigoloApi, 'getBetigoloHistory')
      .mockResolvedValueOnce({ data: [], error: 'You are not subscribed to this API.', rawResponse: null })
      .mockResolvedValue({
        data: [{ id: 'graded', home_team: 'Spurs', away_team: 'Everton', home_score: 2, away_score: 0, result: 'home', odds: '2.00', date: '2026-10-20' }],
        error: null,
        rawResponse: null,
      });

    render(<PredictionHistory />);

    await waitFor(() => expect(screen.getByText('Try again')).toBeTruthy());
    fireEvent.click(screen.getByText('Try again'));

    await waitFor(() => expect(screen.getByText('Spurs')).toBeTruthy());
    expect(history).toHaveBeenCalledTimes(2);
  });

  it('asks the feed for no demo fallback at all', async () => {
    // The service's default pads an outage with six invented fixtures. Those
    // rows carry scores, so a settled filter alone would not reject them —
    // the call itself has to forbid them.
    const history = vi.spyOn(betigoloApi, 'getBetigoloHistory')
      .mockResolvedValue({ data: [], error: 'upstream down', rawResponse: null });

    render(<PredictionHistory />);

    await waitFor(() => expect(history).toHaveBeenCalled());
    expect(history).toHaveBeenCalledWith({ fallbackToDemo: false });
  });
});
