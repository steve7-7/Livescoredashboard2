import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';

const getPredictions = vi.fn();
const getBetigoloHistory = vi.fn();

vi.mock('../services/footballApi', () => ({
  getPredictions: (...args: unknown[]) => getPredictions(...args),
}));

vi.mock('../services/betigoloApi', () => ({
  getBetigoloHistory: () => getBetigoloHistory(),
}));

import { LiveTickerStrip } from './LiveTickerStrip';

afterEach(cleanup);

/** The betigolo feed is snake_case (`home_team`), like its `BetigoloResult` type. */
const snakeCaseHistory = {
  data: [
    {
      id: 'demo-1',
      home_team: 'Manchester City',
      away_team: 'Liverpool',
      home_score: 2,
      away_score: 1,
      league: 'Premier League',
    },
  ],
  error: null,
  rawResponse: null,
};

describe('LiveTickerStrip betigolo rows', () => {
  it('shows real team abbreviations, not the HOM/AWA fallback', async () => {
    getBetigoloHistory.mockResolvedValue(snakeCaseHistory);
    getPredictions.mockResolvedValue({ data: [] });

    render(<LiveTickerStrip />);

    // The infinite-scroll effect clones every card, so match on >= 1.
    await waitFor(() => expect(screen.getAllByText('MAN').length).toBeGreaterThan(0));
    expect(screen.getAllByText('LIV').length).toBeGreaterThan(0);
    expect(screen.queryByText('HOM')).toBeNull();
    expect(screen.queryByText('AWA')).toBeNull();
  });

  it('shows the real final score instead of a simulated one', async () => {
    getBetigoloHistory.mockResolvedValue(snakeCaseHistory);
    getPredictions.mockResolvedValue({ data: [] });

    render(<LiveTickerStrip />);

    // History rows are finished matches: real score, "FT" clock.
    await waitFor(() => expect(screen.getAllByText('2 - 1').length).toBeGreaterThan(0));
    expect(screen.getAllByText('FT').length).toBeGreaterThan(0);
  });

  it('accepts camelCase rows too (the live endpoint is inconsistent)', async () => {
    getBetigoloHistory.mockResolvedValue({
      data: [{ id: 'c1', homeTeam: 'Arsenal', awayTeam: 'Chelsea' }],
      error: null,
      rawResponse: null,
    });
    getPredictions.mockResolvedValue({ data: [] });

    render(<LiveTickerStrip />);

    await waitFor(() => expect(screen.getAllByText('ARS').length).toBeGreaterThan(0));
    expect(screen.getAllByText('CHE').length).toBeGreaterThan(0);
  });
});

/** `.ticker-card` text per card — stable across renders (ignores transform). */
const cardText = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('.ticker-card')).map((card) => card.textContent);

describe('LiveTickerStrip never simulates scores', () => {
  it('renders "vs" plus a real kickoff time for upcoming predictions', async () => {
    getBetigoloHistory.mockResolvedValue({ data: [], error: null, rawResponse: null });
    getPredictions.mockResolvedValue({
      data: [
        { id: 'p1', home_name: 'Everton', away_name: 'Fulham', start_date: '2026-09-09T18:45:00Z' },
      ],
    });

    render(<LiveTickerStrip />);

    await waitFor(() => expect(screen.getAllByText('EVE').length).toBeGreaterThan(0));
    // The tips feed has no scoreline: `vs`, not an invented "2 - 1".
    expect(screen.getAllByText('vs').length).toBeGreaterThan(0);
    expect(screen.queryByText(/^\d+ - \d+$/)).toBeNull();
    // Kickoff clock (HH:mm), not the old fabricated `45'`–`94'` match minute.
    const clock = screen.getAllByText(/^\d{2}:\d{2}$/);
    expect(clock.length).toBeGreaterThan(0);
    expect(screen.queryByText(/^\d+'$/)).toBeNull();
  });

  it('is stable across refreshes instead of reshuffling scores every 30s', async () => {
    getBetigoloHistory.mockResolvedValue({ data: [], error: null, rawResponse: null });
    getPredictions.mockResolvedValue({
      data: [
        { id: 'p1', home_name: 'Everton', away_name: 'Fulham', start_date: '2026-09-09T18:45:00Z' },
        { id: 'p2', home_name: 'Leeds', away_name: 'Burnley', start_date: '2026-09-09T20:00:00Z' },
      ],
    });
    const randomSpy = vi.spyOn(Math, 'random');

    const first = render(<LiveTickerStrip />);
    await waitFor(() => expect(screen.getAllByText('EVE').length).toBeGreaterThan(0));
    const firstCards = cardText(first.container);

    cleanup();
    const second = render(<LiveTickerStrip />);
    await waitFor(() => expect(screen.getAllByText('LEE').length).toBeGreaterThan(0));

    expect(cardText(second.container)).toEqual(firstCards);
    expect(randomSpy).not.toHaveBeenCalled();
    randomSpy.mockRestore();
  });

  it('shows the real result when a settled prediction carries one', async () => {
    getBetigoloHistory.mockResolvedValue({ data: [], error: null, rawResponse: null });
    getPredictions.mockResolvedValue({
      data: [{ id: 'p9', home_name: 'Everton', away_name: 'Fulham', result: '2-1' }],
    });

    render(<LiveTickerStrip />);

    await waitFor(() => expect(screen.getAllByText('2 - 1').length).toBeGreaterThan(0));
    expect(screen.getAllByText('FT').length).toBeGreaterThan(0);
  });

  it('falls back to "vs" and the match date when a history row has no score', async () => {
    getBetigoloHistory.mockResolvedValue({
      data: [{ id: 'h1', home_team: 'Everton', away_team: 'Fulham', date: '2026-03-18T12:00:00Z' }],
      error: null,
      rawResponse: null,
    });
    getPredictions.mockResolvedValue({ data: [] });

    render(<LiveTickerStrip />);

    await waitFor(() => expect(screen.getAllByText('EVE').length).toBeGreaterThan(0));
    expect(screen.getAllByText('vs').length).toBeGreaterThan(0);
    expect(screen.queryByText(/^\d+ - \d+$/)).toBeNull();
    expect(screen.getAllByText('Mar 18').length).toBeGreaterThan(0);
  });

  it('accepts a numeric-string score instead of dropping it to "vs"', async () => {
    getBetigoloHistory.mockResolvedValue({
      data: [{ id: 'h2', home_team: 'Everton', away_team: 'Fulham', home_score: '3', away_score: '0' }],
      error: null,
      rawResponse: null,
    });
    getPredictions.mockResolvedValue({ data: [] });

    render(<LiveTickerStrip />);

    await waitFor(() => expect(screen.getAllByText('3 - 0').length).toBeGreaterThan(0));
    expect(screen.getAllByText('FT').length).toBeGreaterThan(0);
  });
});
