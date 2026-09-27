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

const picksState = vi.hoisted(() => ({ predictions: [] as unknown[] }));
vi.mock('@/app/services/footballApi', () => ({
  getPredictions: async () => ({ data: picksState.predictions, error: null }),
  normalizeApiPrediction: (row: Record<string, unknown>) => row,
}));

function winRow(id: string, home: string, away: string, outcome = 'win') {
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
    outcome,
  };
}

function mount() {
  return render(<MemoryRouter><PredictionPulseRail /></MemoryRouter>);
}

beforeEach(() => {
  betigolo.history = { data: null, error: null };
  picksState.predictions = [];
});

afterEach(() => {
  cleanup();
});

describe('prediction pulse rail', () => {
  it('shows the settled record over the whole feed plus the latest wins', async () => {
    betigolo.history = {
      data: [
        winRow('w1', 'Turriff United', 'Rothes'),
        winRow('w2', 'Loss United', 'Loss City', 'loss'),
        winRow('w3', 'Formartine', 'Fraserburgh'),
      ],
      error: null,
    };
    mount();

    expect(screen.getByRole('heading', { name: 'Prediction Pulse' })).toBeTruthy();
    // The badge covers the FULL settled feed: 2W · 1L · 67%.
    expect(await screen.findByText('2W · 1L · 67%')).toBeTruthy();
    expect(screen.getByText(/Turriff United/)).toBeTruthy();
    expect(screen.getByText(/Formartine/)).toBeTruthy();
    expect(screen.getAllByText('Won +1.06 @ 2.06')).toHaveLength(2);
    // Losses never appear as win rows.
    expect(screen.queryByText(/Loss United/)).toBeNull();
    expect(screen.getByRole('link', { name: /View all predictions/ }).getAttribute('href')).toBe('/predictions');
  });

  it('links a today-picks line to the predictions page when picks are open', async () => {
    betigolo.history = { data: [winRow('w1', 'Turriff United', 'Rothes')], error: null };
    picksState.predictions = [
      { id: 'p1', status: 'pending' },
      { id: 'p2', status: 'pending' },
      { id: 'p3', status: 'won' },
    ];
    mount();

    const picksLine = await screen.findByRole('link', { name: /Today's picks/ });
    expect(picksLine.getAttribute('href')).toBe('/predictions');
    expect(screen.getByText('2 open')).toBeTruthy();
  });

  it('stays quiet instead of presenting demo rows as a record', async () => {
    // Demo/placeholder history always arrives with an error message.
    betigolo.history = { data: [winRow('demo-1', 'Demo FC', 'Sample United')], error: 'showing demo history' };
    mount();

    expect(await screen.findByText(/No settled wins to show yet/)).toBeTruthy();
    expect(screen.queryByText(/Demo FC/)).toBeNull();
    expect(screen.queryByText(/W ·/)).toBeNull();
    expect(screen.queryByRole('link', { name: /Today's picks/ })).toBeNull();
  });
});
