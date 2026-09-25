import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchTrendingMatches } from './trendingMatches';

const match = {
  id: 42, sport: 'soccer', league: 'Premier League',
  homeTeam: 'Arsenal', awayTeam: 'Chelsea', homeAbbr: 'ARS', awayAbbr: 'CHE',
  homeScore: 1, awayScore: 0, status: 'live', time: "55'",
  espnEventId: '42', espnLeagueSlug: 'soccer/eng.1',
};

afterEach(() => vi.unstubAllGlobals());

describe('same-origin trending match client', () => {
  it('fetches the endpoint, respects AbortSignal and validates provider data', async () => {
    const spy = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      success: true, matches: [match], selection: 'live', source: 'espn',
    }), { status: 200 }));
    vi.stubGlobal('fetch', spy);
    const controller = new AbortController();
    const result = await fetchTrendingMatches(controller.signal);
    expect(spy).toHaveBeenCalledWith('/api/matches/trending', {
      signal: controller.signal, headers: { Accept: 'application/json' },
    });
    expect(result.matches).toHaveLength(1);
    expect(result.selection).toBe('live');
    expect(result.source).toBe('espn');
  });

  it('accepts explicitly missing scores and cached source, but drops malformed rows', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      success: true, source: 'cached', selection: 'upcoming', matches: [
        { ...match, status: 'scheduled', homeScore: null, awayScore: null },
        { ...match, id: 43, homeScore: '12' },
        { ...match, id: 44, homeScore: null }, // live 0:0 must not be invented
        { ...match, id: 45, status: 'fake' },
      ],
    }), { status: 200 })));
    const result = await fetchTrendingMatches();
    expect(result).toMatchObject({ source: 'cached', selection: 'upcoming' });
    expect(result.matches).toHaveLength(1);
    expect(result.matches[0].homeScore).toBeNull();
  });

  it('does not render SPA HTML or an HTTP 503 as live scores', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('nope', { status: 503 })));
    await expect(fetchTrendingMatches()).rejects.toThrow(/unavailable/);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>SPA fallback</html>', { status: 200 })));
    await expect(fetchTrendingMatches()).rejects.toThrow();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      success: true, matches: [match], source: 'unavailable', selection: 'live',
    }), { status: 200 })));
    await expect(fetchTrendingMatches()).rejects.toThrow(/Invalid/);
  });
});
