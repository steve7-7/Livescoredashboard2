import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import PredictionPulseRail from './PredictionPulseRail';

const betigolo = vi.hoisted(() => ({
  history: { data: null as unknown[] | null, error: null as string | null },
}));
vi.mock('@/app/services/betigoloApi', () => ({
  getBetigoloHistory: async () => betigolo.history,
  normalizeBetigoloResult: (row: Record<string, unknown>) => row,
}));

function winRow(id: string, home: string, away: string) {
  return {
    id,
    homeTeam: home,
    awayTeam: away,
    homeScore: 4,
    awayScore: 1,
    prediction: 'Home Win',
    profit: '+1.06',
    odds: '2.06',
    league: 'Regional League',
    date: '2026-09-26',
    outcome: 'win',
  };
}

function mount() {
  return render(<MemoryRouter><PredictionPulseRail /></MemoryRouter>);
}

beforeEach(() => {
  betigolo.history = { data: null, error: null };
});

afterEach(() => {
  cleanup();
});

describe('prediction pulse rail', () => {
  it('shows settled wins with the won badge and record link', async () => {
    betigolo.history = {
      data: [winRow('w1', 'Turriff United', 'Rothes'), { ...winRow('w2', 'Loss A', 'Loss B'), outcome: 'loss' }],
      error: null,
    };
    mount();

    expect(screen.getByRole('heading', { name: 'Prediction Pulse' })).toBeTruthy();
    expect(await screen.findByText('1 Won')).toBeTruthy();
    expect(screen.getByText(/Turriff United/)).toBeTruthy();
    expect(screen.getByText('Won +1.06 @ 2.06')).toBeTruthy();
    // Losses never appear in the pulse.
    expect(screen.queryByText(/Loss A/)).toBeNull();
    expect(screen.getByRole('link', { name: /View all predictions/ }).getAttribute('href')).toBe('/predictions');
  });

  it('stays quiet instead of presenting demo rows as a record', async () => {
    // Demo/placeholder history always arrives with an error message.
    betigolo.history = { data: [winRow('demo-1', 'Demo FC', 'Sample United')], error: 'showing demo history' };
    mount();

    expect(await screen.findByText(/No settled wins to show yet/)).toBeTruthy();
    expect(screen.queryByText(/Demo FC/)).toBeNull();
    expect(screen.queryByText(/Won/)).toBeNull();
  });
});
