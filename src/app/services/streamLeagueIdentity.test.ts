import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearLeagueMetaCache } from './espnLeagueMeta';
import {
  identifyStreamLeagues,
  leagueCrestUrl,
  leagueDisplayName,
  leagueFlagUrl,
  resolveStreamLeagueMeta,
} from './streamLeagueIdentity';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  clearLeagueMetaCache();
});

describe('identifyStreamLeagues', () => {
  it('groups matches by league label and counts them', () => {
    const list = identifyStreamLeagues([
      { league: 'Premier League' },
      { league: 'premier  league' },
      { league: 'Saudi Pro League' },
    ]);

    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({
      raw: 'Premier League',
      identified: true,
      matchCount: 2,
      ref: { slug: 'eng.1' },
    });
    expect(list[1]).toMatchObject({ raw: 'Saudi Pro League', matchCount: 1 });
  });

  it('sorts by match count, ties alphabetical', () => {
    const list = identifyStreamLeagues([
      { league: 'Z League' },
      { league: 'A League' },
      { league: 'La Liga' },
      { league: 'La Liga' },
    ]);

    expect(list.map((l) => l.raw)).toEqual(['La Liga', 'A League', 'Z League']);
  });

  it('leaves unknown competitions unidentified instead of guessing', () => {
    const list = identifyStreamLeagues([{ league: 'Gibraltar Premier Division' }]);
    expect(list[0]).toMatchObject({ identified: false, ref: null });
  });

  it('keeps explicitly blocked leagues unidentified (no prefix mislabelling)', () => {
    const list = identifyStreamLeagues([{ league: 'Kenyan Premier League' }]);
    expect(list[0]).toMatchObject({ identified: false, ref: null });
  });

  it('opens unknown feed shapes without crashing', () => {
    expect(identifyStreamLeagues([{}, { league: '' }, { league: '  ' }])).toEqual([]);
  });
});

describe('resolveStreamLeagueMeta', () => {
  it('hydrates identified leagues with ESPN name, flag and crest', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        json({
          displayName: 'Premier League',
          season: { year: 2026 },
          country: { flag: { href: 'http://a.espncdn.com/i/teamlogos/countries/500/eng.png' } },
          logos: [{ href: 'https://a.espncdn.com/i/leaguelogos/soccer/500/23.png' }],
        }),
      ),
    );

    const [identity] = await resolveStreamLeagueMeta(
      identifyStreamLeagues([{ league: 'England Premier League' }]),
    );

    expect(identity.meta).toMatchObject({
      name: 'Premier League',
      seasonYear: 2026,
      flagUrl: 'https://a.espncdn.com/i/teamlogos/countries/500/eng.png',
    });
    expect(leagueDisplayName(identity)).toBe('Premier League');
    expect(leagueFlagUrl(identity)).toContain('eng.png');
    expect(leagueCrestUrl(identity)).toContain('leaguelogos');
  });

  it('tolerates fetch failure — falls back to guessed label, no crash', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 500 })));

    const [identity] = await resolveStreamLeagueMeta(
      identifyStreamLeagues([{ league: 'La Liga' }]),
    );

    expect(identity).toMatchObject({ identified: true, meta: null });
    expect(leagueDisplayName(identity)).toBe('La Liga'); // ref label fallback
  });

  it('falls back to provider raw text when nothing is identified', () => {
    const [identity] = identifyStreamLeagues([{ league: 'Gibraltar Premier Division' }]);
    expect(leagueDisplayName(identity)).toBe('Gibraltar Premier Division');
    expect(leagueCrestUrl(identity)).toBeUndefined();
    expect(leagueFlagUrl(identity)).toBeUndefined();
  });
});
