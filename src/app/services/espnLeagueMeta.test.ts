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
    // aut.1 — aus.1 is the Australian A-League Men, not Austria.
    expect(guessLeagueRef('Austrian Bundesliga')).toMatchObject({ slug: 'aut.1' });
    expect(guessLeagueRef('Championship')).toMatchObject({ slug: 'eng.2' });
  });

  it('disambiguates names that share words with bigger competitions', () => {
    expect(guessLeagueRef('AFC Champions League Elite')).toMatchObject({ slug: 'afc.champions' });
    expect(guessLeagueRef('UEFA Champions League')).toMatchObject({ slug: 'uefa.champions' });
    expect(guessLeagueRef('UEFA Europa Conference League')).toMatchObject({ slug: 'uefa.europa.conf' });
    expect(guessLeagueRef('Europa League')).toMatchObject({ slug: 'uefa.europa' });
    expect(guessLeagueRef('FIFA Club World Cup')).toMatchObject({ slug: 'fifa.cwc' });
    expect(guessLeagueRef('World Cup')).toMatchObject({ slug: 'fifa.world' });
    expect(guessLeagueRef('Scottish Championship')).toMatchObject({ slug: 'sco.2' });
    expect(guessLeagueRef('Scottish Cup')).toMatchObject({ slug: 'sco.tennents' });
    expect(guessLeagueRef('Copa del Rey')).toMatchObject({ slug: 'esp.copa_del_rey' });
    expect(guessLeagueRef('Liga Profesional · Argentina')).toMatchObject({ slug: 'arg.1' });
    expect(guessLeagueRef('Saudi Pro League')).toMatchObject({ slug: 'ksa.1' });
    expect(guessLeagueRef('Liga MX')).toMatchObject({ slug: 'mex.1' });
    expect(guessLeagueRef('Betway Premiership')).toMatchObject({ slug: 'rsa.1' });
  });

  it('maps the 74-league expansion without stealing parent competitions', () => {
    // Qualifying boards before their parent tournaments.
    expect(guessLeagueRef('UEFA Champions League Qualifying')).toMatchObject({ slug: 'uefa.champions_qual' });
    expect(guessLeagueRef('UEFA Europa League Qualifying')).toMatchObject({ slug: 'uefa.europa_qual' });
    expect(guessLeagueRef('UEFA Conference League Qualifying')).toMatchObject({ slug: 'uefa.europa.conf_qual' });
    expect(guessLeagueRef("Women's World Cup Qualifying - UEFA")).toMatchObject({ slug: 'fifa.wworldq.uefa' });
    expect(guessLeagueRef('World Cup Qualifying - CONMEBOL')).toMatchObject({ slug: 'fifa.worldq.conmebol' });
    expect(guessLeagueRef('AFCON Qualifying')).toMatchObject({ slug: 'caf.nations_qual' });
    // Women's/youth before the men's boards they are substrings of.
    expect(guessLeagueRef("Women's FA Cup")).toMatchObject({ slug: 'eng.w.fa' });
    expect(guessLeagueRef('FA Cup')).toMatchObject({ slug: 'eng.fa' });
    expect(guessLeagueRef('Liga F')).toMatchObject({ slug: 'esp.w.1' });
    expect(guessLeagueRef('Vrouwen Eredivisie')).toMatchObject({ slug: 'ned.w.1' });
    expect(guessLeagueRef('Eredivisie')).toMatchObject({ slug: 'ned.1' });
    expect(guessLeagueRef('A-League Women')).toMatchObject({ slug: 'aus.w.1' });
    expect(guessLeagueRef('U-20 World Cup')).toMatchObject({ slug: 'fifa.world.u20' });
    // Cross-country word thieves.
    expect(guessLeagueRef('USL League One')).toMatchObject({ slug: 'usa.usl.l1' });
    expect(guessLeagueRef('USL Super League')).toMatchObject({ slug: 'usa.w.usl.1' });
    expect(guessLeagueRef('League One')).toMatchObject({ slug: 'eng.3' });
    expect(guessLeagueRef('Concacaf Champions Cup')).toMatchObject({ slug: 'concacaf.champions' });
    expect(guessLeagueRef('CONCACAF W Champions Cup')).toMatchObject({ slug: 'concacaf.w.champions_cup' });
    // Curly apostrophes are folded to ASCII before matching.
    expect(guessLeagueRef('Women’s FA Community Shield')).toMatchObject({ slug: 'eng.w.charity' });
  });

  it('blocks leagues ESPN has no surface for instead of guessing a prefix match', () => {
    expect(guessLeagueRef('Kenyan Premier League')).toBeNull();
    expect(guessLeagueRef('Egyptian Premier League')).toBeNull();
    expect(guessLeagueRef('Tunisia Ligue 1')).toBeNull();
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
