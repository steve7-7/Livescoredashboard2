import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { fetchSupabaseApi } from '@/app/services/supabaseApi';
import SureBetsSection from './SureBetsSection';

vi.mock('@/app/services/supabaseApi', () => ({ fetchSupabaseApi: vi.fn() }));
// Crest enrichment does real network I/O — the section renders placeholder
// artwork until it settles, so the tests get an identity transform instead.
vi.mock('@/app/services/espnPredictionAssets', () => ({
  attachPredictionAssets: (rows: unknown[]) => Promise.resolve(rows),
}));
// PredictionCard (shared by both feeds) reads auth + bookmark state.
vi.mock('@/app/context/AuthContext', () => ({
  useAuth: () => ({ user: null }),
}));
vi.mock('@/app/hooks/useSavedPredictions', () => ({
  useSavedPredictions: () => ({
    isSaved: () => false,
    toggleSaved: vi.fn(),
    savedPredictions: new Set<string>(),
    loading: false,
  }),
}));

const api = vi.mocked(fetchSupabaseApi);

const sureBetRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'sb-1',
  home_team: 'Arsenal',
  away_team: 'Chelsea',
  date: '2026-09-25',
  date_time: '2026-09-25T18:30:00Z',
  league: 'eng.1',
  league_name: 'Premier League',
  prediction: '1',
  prediction_odd: 1.85,
  prediction_probability: 74,
  is_finished: false,
  ...overrides,
});

const mount = (props: Partial<React.ComponentProps<typeof SureBetsSection>> = {}) =>
  render(
    <MemoryRouter>
      <SureBetsSection
        existing={[]}
        isPremium={false}
        onUpgrade={() => {}}
        sharedMatchId=""
        {...props}
      />
    </MemoryRouter>,
  );

afterEach(() => { cleanup(); api.mockReset(); });

describe('sure bets section on the predictions page', () => {
  it('renders sure-bets rows, locks pending picks for free users and keeps finished results visible', async () => {
    api.mockResolvedValue({
      matches: [
        sureBetRow(),
        sureBetRow({
          id: 'sb-2', home_team: 'Milan', away_team: 'Inter', prediction: 'X',
          prediction_odd: 3.2, prediction_probability: 38,
          is_finished: true, result_score: '1-1',
        }),
      ],
    });
    mount();

    expect(await screen.findByRole('heading', { name: /Sure bets/ })).toBeTruthy();
    // Team names from the feed render on the shared cards…
    expect(screen.getByText('Arsenal')).toBeTruthy();
    expect(screen.getByText('Chelsea')).toBeTruthy();
    expect(screen.getByText('Milan')).toBeTruthy();
    expect(screen.getByText('Inter')).toBeTruthy();
    // …the 1X2 code "X" becomes the human pick label on the finished row…
    expect(screen.getByText('Draw')).toBeTruthy();
    // …and the pending pick is locked (label hidden) with an upgrade action.
    expect(screen.queryByText('Arsenal win')).toBeNull();
    expect(screen.getAllByText('Unlock pick')).toHaveLength(1);
  });

  it('shows every sure bet unlocked for premium users', async () => {
    api.mockResolvedValue({ matches: [sureBetRow()] });
    mount({ isPremium: true });
    // 1X2 code "1" becomes "<home> win" once the lock lifts.
    expect(await screen.findByText('Arsenal win')).toBeTruthy();
    expect(screen.queryByText('Unlock pick')).toBeNull();
  });

  it('does not duplicate matches that are already in the main list', async () => {
    api.mockResolvedValue({ matches: [
      sureBetRow(),
      sureBetRow({ id: 'sb-3', home_team: 'Liverpool', away_team: 'Everton' }),
    ] });
    mount({
      existing: [
        {
          id: 'api-1', homeTeam: 'arsenal', awayTeam: 'Chelsea', homeLogo: '', awayLogo: '',
          league: 'Premier League', date: '2026-09-25', prediction: 'Arsenal win',
          odds: '1.85', confidence: 74, isPremium: true,
        } as any,
      ],
    });
    expect(await screen.findByText('Liverpool')).toBeTruthy();
    // The duplicate Arsenal–Chelsea sure bet is dropped, case-insensitively.
    expect(screen.queryByText('Arsenal')).toBeNull();
  });

  it('stays quiet when the feed is empty or unavailable', async () => {
    api.mockResolvedValue({ matches: [] });
    const first = mount();
    await waitFor(() => expect(first.container.textContent).toBe(''));
    first.unmount();

    api.mockRejectedValue(new Error('no secret'));
    const second = mount();
    await waitFor(() => expect(second.container.textContent).toBe(''));
    expect(second.container.querySelector('section')).toBeNull();
  });
});
