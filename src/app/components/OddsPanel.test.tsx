import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { fetchOdds, type MatchOdds, type OddsOptions, type OddsResponse } from '@/app/services/matchOdds';
import { OddsPanel } from './OddsPanel';

/**
 * OddsPanel behaviour around the DraftKings integration.
 *
 * Only `fetchOdds` is stubbed — the pure helpers the panel renders with
 * (`favouriteLabel`, `impliedProbability`, `formatOdds`) stay real, so a mistake
 * in the odds maths shows up here rather than being mocked away.
 */
vi.mock('@/app/services/matchOdds', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/app/services/matchOdds')>();
  return { ...actual, fetchOdds: vi.fn() };
});

const fetchOddsMock = vi.mocked(fetchOdds);

const dkRow = {
  id: '34118042',
  dkEventId: '34118042',
  homeTeam: 'Seattle Seahawks',
  awayTeam: 'New England Patriots',
  league: 'NFL',
  kickoffAt: '2026-09-25T00:15:00Z',
  homeOdds: 1.571,
  drawOdds: null,
  awayOdds: 2.45,
  deepLink: 'https://sportsbook.draftkings.com/event/34118042',
  american: { home: '-175', draw: null, away: '+145' },
  spread: { line: -3.5, homeOdds: 1.847, awayOdds: 1.98, homeAmerican: '-118', awayAmerican: '-102' },
  total: { line: 44.5, overOdds: 1.909, underOdds: 1.91, overAmerican: '-110', underAmerican: '-110' },
  markets: ['moneyline', 'spread', 'total'] as const,
};

const stakeRow: MatchOdds = {
  id: 'st-1',
  homeTeam: 'Seattle Seahawks',
  awayTeam: 'New England Patriots',
  league: 'NFL',
  homeOdds: 1.6,
  drawOdds: null,
  awayOdds: 2.4,
};

const ok = (matches: MatchOdds[], bookmaker: string): OddsResponse => ({
  success: true,
  bookmaker,
  oddsType: 'prematch',
  matches,
});

const failed = (error: string): OddsResponse => ({
  success: false,
  bookmaker: '',
  oddsType: 'prematch',
  matches: [],
  error,
});

/** Stub per-provider responses, keyed by the provider the panel asked for. */
function stubProviders(responses: Partial<Record<'draftkings' | 'stake', OddsResponse>>) {
  fetchOddsMock.mockImplementation(async (opts: OddsOptions = {}) => {
    const provider = opts.providers?.[0] ?? 'stake';
    return responses[provider] ?? failed(`${provider} unhandled`);
  });
}

function enableDraftKings() {
  vi.stubEnv('VITE_ENABLE_DRAFTKINGS_ODDS', 'true');
}

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('VITE_ENABLE_DRAFTKINGS_ODDS', 'false');
  fetchOddsMock.mockReset();
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe('provider switcher', () => {
  it('offers only Stake.com while DraftKings is switched off', async () => {
    stubProviders({ stake: ok([stakeRow], 'Stake.com') });
    render(<OddsPanel homeTeam="Seattle Seahawks" awayTeam="New England Patriots" />);

    expect(await screen.findByText('1.60')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /draftkings/i })).toBeNull();
    // The single-provider fast path still carries the Stake defaults.
    const opts = fetchOddsMock.mock.calls[0][0];
    expect(opts.providers).toEqual(['stake']);
    expect(opts.bookmakerName).toBe('Stake.com');
    expect(opts.bookmakerId).toBe(1);
  });

  it('leads with DraftKings when it is enabled, and can be switched back', async () => {
    enableDraftKings();
    stubProviders({ draftkings: ok([dkRow], 'DraftKings'), stake: ok([stakeRow], 'Stake.com') });
    render(<OddsPanel homeTeam="Seattle Seahawks" awayTeam="New England Patriots" />);

    const dkButton = await screen.findByRole('button', { name: /draftkings/i });
    const stakeButton = screen.getByRole('button', { name: /stake\.com/i });
    expect(dkButton.getAttribute('aria-pressed')).toBe('true');
    expect(stakeButton.getAttribute('aria-pressed')).toBe('false');

    // DraftKings is asked first, with the sport hint and no app matchId —
    // DraftKings' own event ids would never match ours.
    await waitFor(() => expect(fetchOddsMock).toHaveBeenCalled());
    expect(fetchOddsMock.mock.calls[0][0].providers).toEqual(['draftkings']);
    expect(fetchOddsMock.mock.calls[0][0].matchId).toBeUndefined();
    expect(screen.getByText('1.57')).toBeTruthy();

    fireEvent.click(stakeButton);

    await waitFor(() => expect(stakeButton.getAttribute('aria-pressed')).toBe('true'));
    const stakeCall = fetchOddsMock.mock.calls.at(-1)![0];
    expect(stakeCall.providers).toEqual(['stake']);
    expect(await screen.findByText('1.60')).toBeTruthy();
  });

  it('sends the app matchId only to the provider that can use it', async () => {
    enableDraftKings();
    stubProviders({ draftkings: ok([dkRow], 'DraftKings'), stake: ok([stakeRow], 'Stake.com') });
    render(<OddsPanel matchId={999} homeTeam="Seattle Seahawks" awayTeam="New England Patriots" sport="football" />);

    await waitFor(() => expect(fetchOddsMock).toHaveBeenCalled());
    expect(fetchOddsMock.mock.calls[0][0]).toMatchObject({ providers: ['draftkings'], sport: 'football' });

    fireEvent.click(screen.getByRole('button', { name: /stake\.com/i }));
    await waitFor(() =>
      expect(fetchOddsMock.mock.calls.at(-1)![0]).toMatchObject({ providers: ['stake'], matchId: 999 }),
    );
  });
});

describe('DraftKings failure handling', () => {
  it('falls back to the other book and says so, instead of showing an error', async () => {
    enableDraftKings();
    stubProviders({
      draftkings: failed('DraftKings refused the request (HTTP 451) — geo/bot protection'),
      stake: ok([stakeRow], 'Stake.com'),
    });
    render(<OddsPanel homeTeam="Seattle Seahawks" awayTeam="New England Patriots" />);

    // The visitor still gets prices…
    expect(await screen.findByText('1.60')).toBeTruthy();
    expect(screen.getAllByText('Stake.com').length).toBeGreaterThan(0);
    // …and an honest note about why they are not DraftKings'.
    const note = screen.getByText(/DraftKings is unavailable/i);
    expect(note.textContent).toMatch(/HTTP 451/);
    expect(note.textContent).toMatch(/Stake\.com prices instead/);
    expect(screen.queryByText(/Odds are temporarily unavailable/i)).toBeNull();
  });

  it('reports both books when neither can answer', async () => {
    enableDraftKings();
    stubProviders({
      draftkings: failed('geo-blocked'),
      stake: failed('Request timed out'),
    });
    render(<OddsPanel homeTeam="Seattle Seahawks" awayTeam="New England Patriots" />);

    expect(await screen.findByText(/Odds are temporarily unavailable/i)).toBeTruthy();
    const detail = screen.getByText(/geo-blocked/);
    expect(detail.textContent).toMatch(/Request timed out/);
    expect(fetchOddsMock).toHaveBeenCalledTimes(2);
  });

});

describe('DraftKings market detail', () => {
  it('renders spread, total and American prices alongside the decimal triple', async () => {
    enableDraftKings();
    stubProviders({ draftkings: ok([dkRow], 'DraftKings') });
    render(<OddsPanel homeTeam="Seattle Seahawks" awayTeam="New England Patriots" />);

    // Moneyline, in both formats.
    expect(await screen.findByText('1.57')).toBeTruthy();
    expect(screen.getByText('2.45')).toBeTruthy();
    expect(screen.getByText('-175')).toBeTruthy();
    expect(screen.getByText('+145')).toBeTruthy();

    // Spread: the home handicap and its mirror.
    expect(screen.getByText('Spread')).toBeTruthy();
    expect(screen.getByText('-3.5')).toBeTruthy();
    expect(screen.getByText('+3.5')).toBeTruthy();
    expect(screen.getByText('1.85')).toBeTruthy();

    // Total: over/under around one line.
    expect(screen.getByText('Total')).toBeTruthy();
    expect(screen.getByText('O 44.5')).toBeTruthy();
    expect(screen.getByText('U 44.5')).toBeTruthy();

    // Implied probability still comes from the real helper, not a mock.
    expect(screen.getByText('64%')).toBeTruthy();
  });

  it('renders the three-way grid unchanged for a Stake row', async () => {
    stubProviders({ stake: ok([{ ...stakeRow, drawOdds: 3.4 }], 'Stake.com') });
    render(<OddsPanel homeTeam="Seattle Seahawks" awayTeam="New England Patriots" />);

    expect(await screen.findByText('3.40')).toBeTruthy();
    expect(screen.queryByText('Spread')).toBeNull();
    expect(screen.queryByText('Total')).toBeNull();
  });

  it('uses a two-column layout when a sport has no draw price', async () => {
    stubProviders({ stake: ok([stakeRow], 'Stake.com') });
    render(<OddsPanel homeTeam="Seattle Seahawks" awayTeam="New England Patriots" />);
    const price = await screen.findByText('1.60');
    expect(screen.queryByText('Draw')).toBeNull();
    expect(price.parentElement?.parentElement?.className).toContain('grid-cols-2');
  });

  it('joins a DraftKings row by team name when the app matchId cannot match', async () => {
    enableDraftKings();
    stubProviders({ draftkings: ok([dkRow], 'DraftKings') });
    // Our id is 999; DraftKings' is 34118042. The join has to be by side names.
    render(<OddsPanel matchId={999} homeTeam="Seattle Seahawks" awayTeam="New England Patriots" sport="football" />);

    expect(await screen.findByText('1.57')).toBeTruthy();
    expect(screen.queryByText(/No odds are posted/i)).toBeNull();
  });

  it('matches sides even when DraftKings abbreviates them', async () => {
    enableDraftKings();
    stubProviders({
      draftkings: ok([{ ...dkRow, homeTeam: 'SEA Seahawks', awayTeam: 'NE Patriots' }], 'DraftKings'),
    });
    render(<OddsPanel matchId={999} homeTeam="Seattle Seahawks" awayTeam="New England Patriots" />);

    expect(await screen.findByText('1.57')).toBeTruthy();
  });

  it('says so when nothing matches, rather than showing the wrong fixture', async () => {
    enableDraftKings();
    stubProviders({ draftkings: ok([dkRow], 'DraftKings') });
    render(<OddsPanel matchId={999} homeTeam="Dallas Cowboys" awayTeam="New York Giants" />);

    const panel = await screen.findByText(/No odds are posted for this match yet/i);
    expect(within(panel.parentElement!).queryByText('1.57')).toBeNull();
  });
});
