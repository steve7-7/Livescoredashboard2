import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { getBetigoloHistory } from '@/app/services/betigoloApi';
import { getPredictions } from '@/app/services/footballApi';
import WonPredictionsTicker from './WonPredictionsTicker';

vi.mock('@/app/services/betigoloApi', () => ({
  getBetigoloHistory: vi.fn(),
  normalizeBetigoloResult: (r: any, index: number) => {
    const homeScore = Number(String(r.result ?? '').split('-')[0] || 0);
    const awayScore = Number(String(r.result ?? '').split('-')[1] || 0);
    const outcome = r.tip_successful === true ? 'win' : r.tip_successful === false ? 'loss' : 'push';
    const oddsNum = Number(r.odds ?? 1.8) || 1.8;
    return {
      id: `betigolo-${r.id ?? index}`,
      homeTeam: r.home_team ?? 'Home Team',
      awayTeam: r.away_team ?? 'Away Team',
      league: r.league ?? 'League',
      date: r.date ?? '',
      prediction: r.prediction ?? 'Match Result',
      odds: String(r.odds ?? '1.80'),
      outcome,
      homeScore,
      awayScore,
      profit: outcome === 'win' ? `+${(oddsNum - 1).toFixed(2)}` : '-1.00',
    } as any;
  },
}));

vi.mock('@/app/services/footballApi', () => ({
  getPredictions: vi.fn(),
  normalizeApiPrediction: (p: any, index: number) => ({
    id: `api-${p.id ?? index}`,
    homeTeam: p.home_name || p.home_team || 'Home',
    awayTeam: p.away_name || p.away_team || 'Away',
    homeLogo: '',
    awayLogo: '',
    league: p.competition_name || 'League',
    date: p.start_date || p.date || '',
    prediction: p.prediction || 'Match result',
    pickCode: p.prediction || '',
    odds: String(p.odds ?? '1.90'),
    confidence: 70,
    isPremium: true,
    result: p.result,
    status: p.status,
  }),
}));

const historyApi = vi.mocked(getBetigoloHistory);
const picksApi = vi.mocked(getPredictions);

const settledRow = (overrides: Record<string, unknown> = {}) => ({
  id: 1,
  home_team: 'Arsenal',
  away_team: 'Chelsea',
  result: '2-1',
  prediction: 'Home Win',
  odds: 1.85,
  tip_successful: true,
  league: 'Premier League',
  country: 'England',
  date: '2026-09-20T18:00:00Z',
  ...overrides,
});

const pickRow = (overrides: Record<string, unknown> = {}) => ({
  id: 100,
  home_name: 'Real Madrid',
  away_name: 'Barcelona',
  start_date: '2026-09-25T20:00:00Z',
  competition_name: 'La Liga',
  prediction: 'Home Win',
  odds: 2.05,
  ...overrides,
});

const mount = () => render(<MemoryRouter><WonPredictionsTicker /></MemoryRouter>);

afterEach(() => { cleanup(); historyApi.mockReset(); picksApi.mockReset(); });

describe('prediction pulse ticker (wins, then today’s picks)', () => {
  it('shows only settled wins with score, pick and profit when there are no open picks', async () => {
    historyApi.mockResolvedValue({
      data: [
        settledRow(),
        settledRow({ id: 2, home_team: 'Inter', away_team: 'Juventus', result: '3-1', odds: 1.6, tip_successful: true }),
        settledRow({ id: 3, home_team: 'Milan', away_team: 'Atalanta', result: '0-2', odds: 2.1, tip_successful: false }),
      ],
      error: null,
      rawResponse: null,
    });
    picksApi.mockResolvedValue({ data: [], error: null, rawResponse: null });
    mount();

    expect(await screen.findByRole('heading', { name: /Prediction pulse/ })).toBeTruthy();
    expect(screen.getByText('2 won')).toBeTruthy();
    // Text queries are scoped to the original group — the loop always carries
    // a duplicate pass whose text is aria-hidden.
    const group = screen.getByTestId('won-ticker-group');
    expect(within(group).getByText('2–1')).toBeTruthy();
    expect(within(group).getByText('Won +0.85 @ 1.85')).toBeTruthy();
    // Each win card opens the full graded record on the predictions page.
    const wonLink = screen.getByRole('link', { name: /Won prediction: Arsenal/ });
    expect(wonLink.className).toContain('w-[calc(100vw-2rem)]');
    expect(wonLink.className).toContain('max-w-80');
    expect(wonLink.getAttribute('href')).toBe('/predictions#prediction-history');
    // The loss is graded out of the strip entirely.
    expect(within(group).queryByText('Milan')).toBeNull();
    expect(within(group).queryByText(/Lost/)).toBeNull();
    expect(screen.queryAllByRole('region', { name: 'Prediction pulse ticker' })).toHaveLength(1);
  });

  it('shows up to twenty real wins before today’s picks', async () => {
    const wins = Array.from({ length: 25 }, (_, index) => settledRow({
      id: index + 1,
      home_team: `Home Team ${index + 1}`,
      away_team: `Away Team ${index + 1}`,
    }));
    historyApi.mockResolvedValue({ data: wins, error: null, rawResponse: null });
    picksApi.mockResolvedValue({ data: [], error: null, rawResponse: null });
    mount();

    const group = await screen.findByTestId('won-ticker-group');
    expect(screen.getByText('20 won')).toBeTruthy();
    expect(within(group).getAllByRole('link', { name: /Won prediction:/ })).toHaveLength(20);
  });

  it('shows today’s pending picks after the wins in the same scroll pass', async () => {
    historyApi.mockResolvedValue({
      data: [settledRow()],
      error: null,
      rawResponse: null,
    });
    picksApi.mockResolvedValue({
      data: [
        pickRow(),
        pickRow({ id: 101, home_name: 'PSV', away_name: 'Ajax', prediction: 'Draw' }),
        // Settled picks never join the "today" side of the strip.
        pickRow({ id: 102, home_name: 'Roma', away_name: 'Lazio', result: '1-1', status: 'finished' }),
      ],
      error: null,
      rawResponse: null,
    });
    mount();

    expect(await screen.findByRole('heading', { name: /Prediction pulse/ })).toBeTruthy();
    expect(screen.getByText('1 won · 2 today')).toBeTruthy();
    const group = screen.getByTestId('won-ticker-group');
    expect(within(group).getByText('Real Madrid')).toBeTruthy();
    expect(within(group).getByText('PSV')).toBeTruthy();
    // Settled provider rows are filtered out of today’s side.
    expect(within(group).queryByText('Roma')).toBeNull();
    // Today’s cards deep-link to that exact pick on the predictions page.
    const madrid = screen.getByRole('link', { name: /Upcoming prediction: Real Madrid/ });
    expect(madrid.className).toContain('w-[calc(100vw-2rem)]');
    expect(madrid.getAttribute('href')).toBe('/predictions?date=2026-09-25&match=api-100');
    expect(screen.getByRole('link', { name: /Upcoming prediction: PSV/ }).getAttribute('href')).toContain('match=api-101');

    // Order inside the first group: every win card precedes every today card.
    const labels = Array.from(group.querySelectorAll('[aria-label]')).map((el) => el.getAttribute('aria-label'));
    const wonIndexes = labels.map((l, i) => (l?.startsWith('Won prediction') ? i : -1)).filter((i) => i >= 0);
    const todayIndexes = labels.map((l, i) => (l?.startsWith('Upcoming prediction') ? i : -1)).filter((i) => i >= 0);
    expect(wonIndexes).toHaveLength(1);
    expect(todayIndexes).toHaveLength(2);
    expect(todayIndexes[0]).toBeGreaterThan(wonIndexes[0]);
  });

  it('auto-scrolls continuously and pauses only while a card is hovered or focused', async () => {
    historyApi.mockResolvedValue({ data: [settledRow()], error: null, rawResponse: null });
    picksApi.mockResolvedValue({ data: [pickRow()], error: null, rawResponse: null });
    mount();

    const card = await screen.findByRole('link', { name: /Won prediction: Arsenal/ });
    const track = screen.getByTestId('won-ticker-track');
    // The strip scrolls from the first paint (duplicate pass included)…
    expect(track.className).toContain('trending-ticker-scrolling');
    expect(screen.getByTestId('won-ticker-copy')).toBeTruthy();
    expect(track.className).not.toContain('trending-ticker-paused');
    // …and it does NOT pause just because the pointer rests on the strip.
    fireEvent.pointerMove(screen.getByRole('region', { name: 'Prediction pulse ticker' }));
    expect(track.className).not.toContain('trending-ticker-paused');
    // It pauses while a specific card is hovered or keyboard-focused…
    fireEvent.pointerEnter(card);
    expect(track.className).toContain('trending-ticker-paused');
    fireEvent.pointerLeave(card);
    expect(track.className).not.toContain('trending-ticker-paused');
    fireEvent.focus(card);
    expect(track.className).toContain('trending-ticker-paused');
    fireEvent.blur(card);
    expect(track.className).not.toContain('trending-ticker-paused');
  });

  it('stays quiet when the history feed is unavailable and there are no picks either', async () => {
    historyApi.mockResolvedValue({ data: [settledRow()], error: 'History feed returned an empty response; showing demo history.', rawResponse: null });
    picksApi.mockResolvedValue({ data: [], error: 'Provider unavailable', rawResponse: null });
    const { container } = mount();
    await waitFor(() => expect(container.textContent).toBe(''));
    expect(container.querySelector('section')).toBeNull();
  });

  it('still scrolls today’s picks when the history feed is unavailable', async () => {
    historyApi.mockResolvedValue({ data: [settledRow()], error: 'feed down', rawResponse: null });
    picksApi.mockResolvedValue({ data: [pickRow()], error: null, rawResponse: null });
    const { container } = mount();
    const group = await screen.findByTestId('won-ticker-group');
    expect(within(group).getByText('Real Madrid')).toBeTruthy();
    expect(screen.getByText('1 today')).toBeTruthy();
    // No win cards rendered from the failed feed.
    expect(container.textContent).not.toContain('Won +0.85');
  });

  it('stays quiet when there is nothing to show at all', async () => {
    historyApi.mockResolvedValue({ data: [settledRow({ result: '0-2', tip_successful: false })], error: null, rawResponse: null });
    picksApi.mockResolvedValue({ data: [], error: null, rawResponse: null });
    const { container } = mount();
    await waitFor(() => expect(container.textContent).toBe(''));
    expect(container.querySelector('section')).toBeNull();
  });
});
