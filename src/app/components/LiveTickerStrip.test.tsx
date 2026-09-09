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
