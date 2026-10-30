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
    // The figure now appears twice by design — once as the aggregate tile and
    // once in the card's Profit cell — so scope this to the tile.
    const netProfitTile = screen.getByText('Net profit (1u)').parentElement!;
    expect(netProfitTile.textContent).toContain('+0.85u');
    expect(screen.getByText('Total return (1u)')).toBeTruthy();
    expect(screen.getByText('Total return (1u)').parentElement!.textContent).toContain('1.85u');
  });

  it('filters by outcome and keeps the counts on the chips stable', async () => {
    vi.spyOn(betigoloApi, 'getBetigoloHistory').mockResolvedValue({
      data: [
        { id: 'w1', home_team: 'Arsenal', away_team: 'Chelsea', home_score: 2, away_score: 1, prediction: 'Home win', tip_successful: true, tip_odd: 2, league: 'PL', country: 'England', date: '2026-09-25' },
        { id: 'l1', home_team: 'Spurs', away_team: 'Everton', home_score: 0, away_score: 1, prediction: 'Home win', tip_successful: false, tip_odd: 3, league: 'PL', country: 'England', date: '2026-09-24' },
      ],
      error: null,
      rawResponse: null,
    });

    render(<PredictionHistory />);
    await waitFor(() => expect(screen.getByText('Won (1)')).toBeTruthy());

    // Both rows are on screen to start with.
    expect(screen.getByText('Arsenal')).toBeTruthy();
    expect(screen.getByText('Spurs')).toBeTruthy();

    fireEvent.click(screen.getByText('Lost (1)'));

    // Only the loss remains — and the chips themselves are unchanged, because
    // they count the country/league scope, not the outcome-filtered view.
    expect(screen.queryByText('Arsenal')).toBeNull();
    expect(screen.getByText('Spurs')).toBeTruthy();
    expect(screen.getByText('Won (1)')).toBeTruthy();
    expect(screen.getByText('Lost (1)')).toBeTruthy();

    fireEvent.click(screen.getByText('All (2)'));
    expect(screen.getByText('Arsenal')).toBeTruthy();
  });

  it('shows ROI and the current streak from the settled rows', async () => {
    vi.spyOn(betigoloApi, 'getBetigoloHistory').mockResolvedValue({
      data: [
        // +1.00 on a 2.00 winner, then -1.00: net 0 over 2 staked → 0% ROI.
        { id: 'w1', home_team: 'A', away_team: 'B', home_score: 1, away_score: 0, prediction: 'Home win', tip_successful: true, tip_odd: 2, league: 'L', country: 'C', date: '2026-09-24' },
        { id: 'l1', home_team: 'C', away_team: 'D', home_score: 0, away_score: 1, prediction: 'Home win', tip_successful: false, tip_odd: 3, league: 'L', country: 'C', date: '2026-09-25' },
      ],
      error: null,
      rawResponse: null,
    });

    render(<PredictionHistory />);
    await waitFor(() => expect(screen.getByText('ROI')).toBeTruthy());

    expect(screen.getByText('ROI').parentElement!.textContent).toContain('+0.0%');
    // The 25th is the newest row and it lost, so the streak is 1 L.
    expect(screen.getByText('Streak').parentElement!.textContent).toContain('1 L');
    expect(screen.getByText('Win rate')).toBeTruthy();
  });

  it('withholds the profit of a row the feed never priced', async () => {
    vi.spyOn(betigoloApi, 'getBetigoloHistory').mockResolvedValue({
      data: [
        {
          id: 'unpriced',
          home_team: 'Arsenal',
          away_team: 'Chelsea',
          home_score: 2,
          away_score: 1,
          prediction: 'Home win',
          tip_successful: true,
          // No odds of any kind.
          league: 'PL',
          country: 'England',
          date: '2026-09-25',
        },
      ],
      error: null,
      rawResponse: null,
    });

    render(<PredictionHistory />);
    await waitFor(() => expect(screen.getByText('Tip odds')).toBeTruthy());

    // Both the odds cell and the profit cell read as "not supplied"…
    expect(screen.getByText('Tip odds').parentElement!.textContent).toContain('—');
    expect(screen.getByText('Profit').parentElement!.textContent).toContain('—');
    // …and the view says why, rather than quietly showing a smaller record.
    expect(screen.getByText(/carry no published price/)).toBeTruthy();
  });

  it('keeps the open card open across a filter change, and opens no other', async () => {
    vi.spyOn(betigoloApi, 'getBetigoloHistory').mockResolvedValue({
      data: [
        { id: 'w1', home_team: 'Arsenal', away_team: 'Chelsea', home_score: 2, away_score: 1, prediction: 'Home win', tip_successful: true, tip_odd: 2, league: 'PL', country: 'England', date: '2026-09-25' },
        { id: 'l1', home_team: 'Spurs', away_team: 'Everton', home_score: 0, away_score: 1, prediction: 'Home win', tip_successful: false, tip_odd: 3, league: 'PL', country: 'England', date: '2026-09-24' },
      ],
      error: null,
      rawResponse: null,
    });

    render(<PredictionHistory />);
    await waitFor(() => expect(screen.getByText('Spurs')).toBeTruthy());

    // Expand the second row.
    const spursButton = screen.getByText('Spurs').closest('button')!;
    fireEvent.click(spursButton);
    expect(screen.getByText('Match date')).toBeTruthy();

    // Narrow to the wins: Spurs disappears, and nothing else must be open.
    fireEvent.click(screen.getByText('Won (1)'));
    expect(screen.queryByText('Spurs')).toBeNull();
    expect(screen.queryByText('Match date')).toBeNull();

    // Arsenal's own button is present and closed.
    const arsenalButton = screen.getByText('Arsenal').closest('button')!;
    expect(arsenalButton.getAttribute('aria-expanded')).toBe('false');

    // Going back reveals Spurs, still open — keyed by id, not by index.
    fireEvent.click(screen.getByText('All (2)'));
    expect(screen.getByText('Match date')).toBeTruthy();
    expect(screen.getByText('Spurs').closest('button')!.getAttribute('aria-expanded')).toBe('true');
  });

  it('gives the expander button semantics the reference lacked', async () => {
    vi.spyOn(betigoloApi, 'getBetigoloHistory').mockResolvedValue({
      data: [
        { id: 'w1', home_team: 'Arsenal', away_team: 'Chelsea', home_score: 2, away_score: 1, prediction: 'Home win', tip_successful: true, tip_odd: 2, league: 'PL', country: 'England', date: '2026-09-25' },
      ],
      error: null,
      rawResponse: null,
    });

    render(<PredictionHistory />);
    await waitFor(() => expect(screen.getByText('Arsenal')).toBeTruthy());

    const button = screen.getByText('Arsenal').closest('button')!;
    expect(button.tagName).toBe('BUTTON');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    // The normalizer prefixes ids (`betigolo-<feed id>`), so assert the two
    // attributes agree with each other rather than with a literal.
    const detailId = button.getAttribute('aria-controls')!;
    expect(detailId).toBeTruthy();
    expect(document.getElementById(detailId)).toBeNull();

    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(document.getElementById(detailId)).not.toBeNull();
  });

  it('renders the four labelled values the card gained', async () => {
    vi.spyOn(betigoloApi, 'getBetigoloHistory').mockResolvedValue({
      data: [
        { id: 'w1', home_team: 'Arsenal', away_team: 'Chelsea', home_score: 2, away_score: 1, prediction: 'Home win', tip_successful: true, tip_odd: 2, league: 'PL', country: 'England', date: '2026-09-25' },
      ],
      error: null,
      rawResponse: null,
    });

    render(<PredictionHistory />);
    await waitFor(() => expect(screen.getByText('Tip odds')).toBeTruthy());

    for (const label of ['Tip', 'Tip odds', 'Score', 'Profit']) {
      expect(screen.getByText(label), label).toBeTruthy();
    }
    expect(screen.getByText('Tip odds').parentElement!.textContent).toContain('2');
    expect(screen.getByText('Profit').parentElement!.textContent).toContain('+1.00u');
    // Fields the feed does not carry are absent rather than invented.
    expect(screen.queryByText('Fair odd')).toBeNull();
    expect(screen.queryByText('Sport')).toBeNull();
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
