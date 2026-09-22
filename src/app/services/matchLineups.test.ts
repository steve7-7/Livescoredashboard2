import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearMatchLineupsCache, fetchMatchLineups } from './matchLineups';

function json(payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

function side(name: string, formation: string) {
  return {
    team: { name },
    formation,
    starters: [
      { name: `${name} Keeper`, number: 1, position: 'Goalkeeper' },
      { name: `${name} Striker`, number: 9, position: 'Forward' },
    ],
    substitutes: [{ name: `${name} Sub`, number: 14 }],
  };
}

afterEach(() => {
  clearMatchLineupsCache();
  vi.unstubAllGlobals();
});

describe('fetchMatchLineups', () => {
  const names = { homeName: 'Arsenal', awayName: 'Chelsea' };

  it('parses the edge payload into home/away XIs and benches', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      expect(String(input)).toContain('/match-lineups/777');
      return json({ success: true, lineups: [side('Arsenal', '4-3-3'), side('Chelsea', '3-4-3')], matchId: '777' });
    });
    vi.stubGlobal('fetch', fetchMock);

    const lineups = await fetchMatchLineups(777, names);
    expect(lineups?.home.teamName).toBe('Arsenal');
    expect(lineups?.home.formation).toBe('4-3-3');
    expect(lineups?.home.starters).toHaveLength(2);
    expect(lineups?.home.starters[0]).toMatchObject({ name: 'Arsenal Keeper', number: 1, position: 'Goalkeeper' });
    expect(lineups?.home.substitutes).toHaveLength(1);
    expect(lineups?.away.teamName).toBe('Chelsea');
    // Successes are cached for the session.
    expect(await fetchMatchLineups(777, names)).toBe(lineups);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('assigns sides by team name when the provider order is swapped', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json({ lineups: [side('Chelsea FC', '3-4-3'), side('Arsenal', '4-3-3')] })),
    );
    const lineups = await fetchMatchLineups(778, names);
    expect(lineups?.home.teamName).toBe('Arsenal');
    expect(lineups?.away.teamName).toBe('Chelsea FC');
  });

  it('accepts the { home, away } object form', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json({ home: side('Arsenal', '4-3-3'), away: side('Chelsea', '3-4-3') })),
    );
    const lineups = await fetchMatchLineups(779, names);
    expect(lineups?.home.starters).toHaveLength(2);
    expect(lineups?.away.starters).toHaveLength(2);
  });

  it('resolves null for empty payloads and caches the miss briefly', async () => {
    const fetchMock = vi.fn(async () => json({ success: true, lineups: [], matchId: '780' }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await fetchMatchLineups(780, names)).toBeNull();
    expect(await fetchMatchLineups(780, names)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('bypasses a cached miss when explicitly refreshed', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(json({ lineups: [] }))
      .mockResolvedValueOnce(json({ lineups: [side('Arsenal', '4-3-3'), side('Chelsea', '4-4-2')] }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await fetchMatchLineups(782, names)).toBeNull();
    expect((await fetchMatchLineups(782, names, { force: true }))?.home.formation).toBe('4-3-3');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('refreshes published lineups so late corrections are not cached forever', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(json({ lineups: [side('Arsenal', '4-3-3')] }))
      .mockResolvedValueOnce(json({ lineups: [side('Arsenal', '4-4-2')] }));
    vi.stubGlobal('fetch', fetchMock);
    expect((await fetchMatchLineups(783, names))?.home.formation).toBe('4-3-3');
    expect((await fetchMatchLineups(783, names, { force: true }))?.home.formation).toBe('4-4-2');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('resolves null on HTTP failure without throwing', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('x', { status: 500 })));
    expect(await fetchMatchLineups(781, names)).toBeNull();
  });
});
