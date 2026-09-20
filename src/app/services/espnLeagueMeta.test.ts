import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearLeagueMetaCache,
  fallbackSeasonYear,
  fetchLeagueMeta,
  guessLeagueRef,
} from './espnLeagueMeta';

afterEach(() => {
  vi.unstubAllGlobals();
  clearLeagueMetaCache();
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('guessLeagueRef', () => {
  it('maps common competition spellings to ESPN slugs', () => {
    expect(guessLeagueRef('Premier League')).toMatchObject({ slug: 'eng.1' });
    expect(guessLeagueRef('England Premier League · England')).toMatchObject({ slug: 'eng.1' });
    expect(guessLeagueRef('LaLiga')).toMatchObject({ slug: 'esp.1' });
    expect(guessLeagueRef('German Bundesliga')).toMatchObject({ slug: 'ger.1' });
    expect(guessLeagueRef('Serie A · Italy')).toMatchObject({ slug: 'ita.1' });
    expect(guessLeagueRef('UEFA Champions League')).toMatchObject({ slug: 'uefa.champions' });
    expect(guessLeagueRef('NBA')).toMatchObject({ sportPath: 'basketball', slug: 'nba' });
  });

  it('prefers specific competitions over generic substrings', () => {
    expect(guessLeagueRef('Austrian Bundesliga')).toMatchObject({ slug: 'aus.1' });
    expect(guessLeagueRef('Championship')).toMatchObject({ slug: 'eng.2' });
  });

  it('returns null for unknown competitions', () => {
    expect(guessLeagueRef('Gibraltar Premier Division')).toBeNull();
    expect(guessLeagueRef('')).toBeNull();
  });
});

describe('fetchLeagueMeta', () => {
  const ref = { sportPath: 'soccer', slug: 'eng.1', label: 'Premier League' };

  it('parses flag, crest, and season year from the core-API league object', async () => {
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

    const meta = await fetchLeagueMeta(ref);
    expect(meta).toEqual({
      name: 'Premier League',
      seasonYear: 2026,
      flagUrl: 'https://a.espncdn.com/i/teamlogos/countries/500/eng.png',
      leagueLogoUrl: 'https://a.espncdn.com/i/leaguelogos/soccer/500/23.png',
    });
  });

  it('caches per league and resolves null on failure', async () => {
    const fetchMock = vi.fn(async () => json({ displayName: 'X', season: { year: 2026 } }));
    vi.stubGlobal('fetch', fetchMock);

    await fetchLeagueMeta(ref);
    await fetchLeagueMeta(ref);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    clearLeagueMetaCache();
    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 500 })));
    expect(await fetchLeagueMeta(ref)).toBeNull();
  });
});

describe('fallbackSeasonYear', () => {
  it('treats July as the European season rollover', () => {
    expect(fallbackSeasonYear(new Date('2026-09-20T12:00:00Z'))).toBe(2026);
    expect(fallbackSeasonYear(new Date('2026-03-01T12:00:00Z'))).toBe(2025);
  });
});
