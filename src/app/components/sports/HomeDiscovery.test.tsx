import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { LiveMatch } from '@/app/data/sportsData';
import { toIsoDate } from '@/app/utils/predictionShare';
import { getPredictions } from '@/app/services/footballApi';
import HomeDiscovery from './HomeDiscovery';

vi.mock('@/app/context/AuthContext', () => ({
  useAuth: () => ({ user: null }),
}));

vi.mock('@/app/hooks/useSavedPredictions', () => ({
  useSavedPredictions: () => ({ isSaved: () => false, toggleSaved: vi.fn() }),
}));

vi.mock('@/app/services/footballApi', () => ({
  getPredictions: vi.fn(async () => ({ data: null, error: null, rawResponse: null })),
  normalizeApiPrediction: (p: any, i: number) => ({
    id: `api-${p.id ?? i}`,
    homeTeam: p.home_name || 'Home',
    awayTeam: p.away_name || 'Away',
    homeLogo: 'https://a.espncdn.com/home.png',
    awayLogo: 'https://a.espncdn.com/away.png',
    league: p.competition_name || 'League',
    date: p.start_date || '2026-09-26T16:30:00.000Z',
    prediction: 'Arsenal win',
    odds: '1.85',
    confidence: 74,
    isPremium: false,
    pickCode: p.prediction || '',
  }),
}));

vi.mock('@/app/services/espnPredictionAssets', () => ({
  attachPredictionAssets: vi.fn(async (preds: unknown[]) => preds),
}));

const getPredictionsMock = vi.mocked(getPredictions);

const fixture: LiveMatch = {
  id: 11, sport: 'soccer', league: 'Premier League', homeTeam: 'Arsenal', awayTeam: 'Chelsea',
  homeAbbr: 'ARS', awayAbbr: 'CHE', homeColor: '#cd1111', awayColor: '#144481',
  homeScore: 0, awayScore: 0, status: 'scheduled', time: '18:30',
  kickoffAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
};

const mount = (matches: LiveMatch[], source: string) => render(
  <MemoryRouter><HomeDiscovery matches={matches} source={source} /></MemoryRouter>,
);
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('home matchday panels', () => {
  it('shows up to three verified upcoming fixtures in order, plus working signup/fixtures links', () => {
    const { container } = mount([
      { ...fixture, id: 13, homeTeam: 'Past team', time: '16:00', kickoffAt: new Date(Date.now() - 86_400_000).toISOString() },
      { ...fixture, id: 12, homeTeam: 'Later team', time: '20:00', kickoffAt: new Date(Date.now() + 2 * 86_400_000).toISOString() },
      { ...fixture, id: 14, homeTeam: 'Third team', time: '21:45', kickoffAt: new Date(Date.now() + 3 * 86_400_000).toISOString() },
      { ...fixture, id: 15, homeTeam: 'Fourth team', time: '22:00', kickoffAt: new Date(Date.now() + 4 * 86_400_000).toISOString() },
      fixture,
    ], 'espn-live');

    // Past kickoffs stay out, and only the next three fixtures are listed…
    expect(screen.queryByText(/Past team/)).toBeNull();
    expect(screen.queryByText(/Fourth team/)).toBeNull();
    // …in kickoff order.
    const rows = container.querySelector('.space-y-2')!;
    expect(rows.children.length).toBe(3);
    expect(rows.children[0].textContent).toContain('Arsenal');
    expect(rows.children[1].textContent).toContain('Later team');
    expect(rows.children[2].textContent).toContain('Third team');
    // Each time shows twice now: the slate row and its prediction link.
    expect(screen.getAllByText('18:30')).toHaveLength(2);
    expect(screen.getAllByText('20:00')).toHaveLength(2);
    expect(screen.getByRole('link', { name: /Explore upcoming fixtures/ }).getAttribute('href')).toBe('/matches#upcoming-fixtures');
    expect(screen.getByRole('link', { name: /Get email updates/ }).getAttribute('href')).toBe('#newsletter');

    // The email card lists the same fixtures as prediction deep links.
    const predictLinks = screen.getAllByRole('link', { name: /Predict/ });
    expect(predictLinks).toHaveLength(3);
    expect(predictLinks[0].getAttribute('href')).toBe(`/predictions?date=${toIsoDate(fixture.kickoffAt)}&match=11`);
    expect(predictLinks[1].getAttribute('href')).toBe(`/predictions?date=${toIsoDate(new Date(Date.now() + 2 * 86_400_000).toISOString())}&match=12`);
  });

  it('keeps fixture rows compact and labels an unknown kickoff clearly on mobile', () => {
    const homeTeam = 'Club Atlético Independiente del Valle';
    const awayTeam = 'Sporting Clube de Portugal';
    const { container } = mount([
      { ...fixture, homeTeam, awayTeam, time: '' },
    ], 'espn-live');

    const teamLine = container.querySelector(`[title="${homeTeam} vs ${awayTeam}"]`);
    expect(teamLine).not.toBeNull();
    expect(teamLine?.className).toContain('truncate');
    const unknownKickoff = container.querySelector('time[aria-label="Kickoff time to be confirmed"]');
    expect(unknownKickoff?.textContent).toBe('Time TBC');
    expect(screen.getByRole('link', { name: `Predict on ${homeTeam} vs ${awayTeam}` })).toBeTruthy();
  });

  it('falls back to the predictions page when there is nothing to predict', () => {
    mount([], 'espn-live');
    expect(screen.getByText(/No upcoming fixtures to predict/)).toBeTruthy();
    expect(screen.getByRole('link', { name: /Open predictions/ }).getAttribute('href')).toBe('/predictions');
  });

  it('does not present demo or cached fixtures as upcoming facts', () => {
    const { unmount } = mount([fixture], 'fallback-demo');
    expect(screen.queryByText(/Arsenal/)).toBeNull();
    expect(screen.getByText(/No verified upcoming fixture/)).toBeTruthy();
    unmount();
    mount([fixture], 'cache');
    expect(screen.queryByText(/Arsenal/)).toBeNull();
  });
});

describe('home featured prediction card', () => {
  it('renders one real prediction from today’s feed with the predictions card', async () => {
    getPredictionsMock.mockResolvedValue({
      data: [
        { id: 7, home_name: 'Arsenal', away_name: 'Chelsea', competition_name: 'Premier League', prediction: 'H', start_date: '2026-09-26T16:30:00.000Z' },
        { id: 8, home_name: 'Man City', away_name: 'Liverpool', competition_name: 'Premier League', prediction: 'D', start_date: '2026-09-26T18:30:00.000Z' },
      ] as any,
      error: null,
      rawResponse: null,
    });
    mount([], 'espn-live');

    // Exactly one card from the feed — the first prediction…
    expect(await screen.findByRole('article')).toBeTruthy();
    expect(document.querySelectorAll('article[data-prediction-id]')).toHaveLength(1);
    expect(screen.getByText('Arsenal')).toBeTruthy();
    expect(screen.getByText('Chelsea')).toBeTruthy();
    expect(screen.queryByText(/Man City/)).toBeNull();
    // …rendered through the real predictions card chrome (pick + confidence).
    expect(screen.getByText('Premier League')).toBeTruthy();
    expect(screen.getByText(/74%/)).toBeTruthy();
    expect(getPredictionsMock).toHaveBeenCalledWith(
      expect.objectContaining({ market: 'classic', iso_date: expect.any(String) }),
    );
  });

  it('stays a two-card section when the predictions feed has nothing', async () => {
    getPredictionsMock.mockResolvedValue({ data: [], error: null, rawResponse: null });
    mount([], 'espn-live');
    expect(await screen.findByText(/No upcoming fixtures to predict/)).toBeTruthy();
    expect(document.querySelectorAll('article[data-prediction-id]')).toHaveLength(0);
  });
});
