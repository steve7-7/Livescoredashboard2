import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildEspnOddsUrl,
  ESPN_ODDS_ENDPOINT,
  espnRowToMatchOdds,
  fetchCoreBetting,
  fetchEspnOdds,
  fetchWinProbabilities,
} from './espnOdds';
import type { EspnOddsRow } from '../../../shared/espnOdds';

function row(overrides: Partial<EspnOddsRow> = {}): EspnOddsRow {
  return {
    event_id: '401000001',
    competition_id: '401000001-comp',
    sport: 'football',
    league: 'National Football League',
    league_path: 'football/nfl',
    home_team: 'Seattle Seahawks',
    away_team: 'New England Patriots',
    home_logo: 'https://x/home.png',
    away_logo: 'https://x/away.png',
    kickoff: '2026-10-20T17:00:00Z',
    venue: 'Lumen Field',
    home_form: null,
    away_form: null,
    home_record: null,
    away_record: null,
    odds: {
      home: 1.571,
      draw: null,
      away: 2.45,
      over_under: 44.5,
      over_odds: 1.909,
      under_odds: 1.909,
      over_under_open: null,
      over_odds_open: null,
      under_odds_open: null,
      spread: -3.5,
      spread_home_odds: 1.909,
      spread_away_odds: 1.909,
      provider: 'ESPN BET',
      provider_id: '68',
    },
    is_premium: false,
    ...overrides,
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('buildEspnOddsUrl', () => {
  it('requests the default slate with no parameters', () => {
    expect(buildEspnOddsUrl()).toBe(ESPN_ODDS_ENDPOINT);
    expect(buildEspnOddsUrl({ sport: 'all' })).toBe(ESPN_ODDS_ENDPOINT);
  });

  it('narrows by sport, with explicit leagues taking precedence', () => {
    expect(buildEspnOddsUrl({ sport: 'soccer', limit: 20 })).toBe(
      `${ESPN_ODDS_ENDPOINT}?sports=soccer&limit=20`,
    );
    expect(buildEspnOddsUrl({ sport: 'soccer', leagues: ['nfl'] })).toBe(
      `${ESPN_ODDS_ENDPOINT}?leagues=nfl`,
    );
  });

  it('forwards backfill parameters', () => {
    expect(buildEspnOddsUrl({ sport: 'tennis', perLeague: 4, days: 2 })).toBe(
      `${ESPN_ODDS_ENDPOINT}?sports=tennis&perLeague=4&days=2`,
    );
  });
});

describe('espnRowToMatchOdds', () => {
  it('maps a full row with spread, total and American detail', () => {
    const mapped = espnRowToMatchOdds(row({ is_premium: true }));
    expect(mapped).toMatchObject({
      id: '401000001',
      homeTeam: 'Seattle Seahawks',
      awayTeam: 'New England Patriots',
      league: 'National Football League',
      kickoffAt: '2026-10-20T17:00:00Z',
      venue: 'Lumen Field',
      homeOdds: 1.571,
      drawOdds: null,
      awayOdds: 2.45,
      isPremium: true,
    });
    expect(mapped?.american).toEqual({ home: '-175', draw: null, away: '+145' });
    expect(mapped?.spread).toEqual({
      line: -3.5,
      homeOdds: 1.909,
      awayOdds: 1.909,
      homeAmerican: '-110',
      awayAmerican: '-110',
    });
    expect(mapped?.total).toEqual({
      line: 44.5,
      overOdds: 1.909,
      underOdds: 1.909,
      overAmerican: '-110',
      underAmerican: '-110',
      // No snapshot on this fixture, so movement stays absent rather than
      // being back-filled from the current price.
      openLine: null,
      openOverOdds: null,
      openUnderOdds: null,
    });
  });

  it('carries the opening snapshot through for line movement', () => {
    const mapped = espnRowToMatchOdds(
      row({
        odds: {
          home: 3.5,
          draw: 3.4,
          away: 1.87,
          over_under: 2.5,
          over_odds: 1.87,
          under_odds: 1.95,
          over_under_open: 3.5,
          over_odds_open: 1.69,
          under_odds_open: 2.05,
          spread: null,
          spread_home_odds: null,
          spread_away_odds: null,
          provider: 'ESPN',
          provider_id: '100',
        },
      }),
    );
    expect(mapped?.total?.line).toBe(2.5);
    expect(mapped?.total?.openLine).toBe(3.5);
    expect(mapped?.total?.openOverOdds).toBe(1.69);
    expect(mapped?.total?.openUnderOdds).toBe(2.05);
  });

  it('omits spread and total when the board carries moneyline only', () => {
    const mapped = espnRowToMatchOdds(
      row({
        odds: {
          home: 2.1,
          draw: 3.4,
          away: 3.1,
          over_under: null,
          over_odds: null,
          under_odds: null,
          over_under_open: null,
          over_odds_open: null,
          under_odds_open: null,
          spread: null,
          spread_home_odds: null,
          spread_away_odds: null,
          provider: 'ESPN BET',
          provider_id: '68',
        },
      }),
    );
    expect(mapped?.spread).toBeNull();
    expect(mapped?.total).toBeNull();
    expect(mapped?.drawOdds).toBe(3.4);
  });

  it('keeps an over/under-only row (some books skip the moneyline)', () => {
    const mapped = espnRowToMatchOdds(
      row({
        odds: {
          home: null,
          draw: null,
          away: null,
          over_under: 2.5,
          over_odds: 1.95,
          under_odds: 1.87,
          over_under_open: null,
          over_odds_open: null,
          under_odds_open: null,
          spread: null,
          spread_home_odds: null,
          spread_away_odds: null,
          provider: 'FanDuel',
          provider_id: '37',
        },
      }),
    );
    expect(mapped?.total?.line).toBe(2.5);
    expect(mapped?.providerName).toBe('FanDuel');
  });

  it.each([
    [{ home_team: '' }, 'missing home side'],
    [{ away_team: '' }, 'missing away side'],
    [
      {
        odds: {
          home: null,
          draw: null,
          away: null,
          over_under: null,
          over_odds: null,
          under_odds: null,
          spread: null,
          spread_home_odds: null,
          spread_away_odds: null,
          provider: 'ESPN BET',
          provider_id: null,
        },
      },
      'no market at all',
    ],
    [{ odds: { home: 0.5, away: NaN } }, 'implausible prices'],
  ])('drops an unusable row (%s)', (overrides, _label) => {
    void _label;
    expect(espnRowToMatchOdds(row(overrides as Partial<EspnOddsRow>))).toBeNull();
  });
});

describe('fetchEspnOdds', () => {
  const successPayload = (matches: unknown[]) => ({
    success: true,
    bookmaker: 'ESPN',
    provider: 'espn',
    oddsType: 'prematch',
    leagues: ['football/nfl'],
    matches,
    warnings: [],
    fetchedAt: '2026-10-16T00:00:00Z',
  });

  it('maps aggregator rows and never throws on a bad payload', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(JSON.stringify(successPayload([row()])))),
    );
    const res = await fetchEspnOdds({ sport: 'mapping-probe' });
    expect(res.success).toBe(true);
    expect(res.provider).toBe('espn');
    expect(res.matches).toHaveLength(1);
    expect(res.matches[0].homeTeam).toBe('Seattle Seahawks');
  });

  it('fails closed when nothing usable survives', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(JSON.stringify(successPayload([row({ home_team: '' })])))),
    );
    const res = await fetchEspnOdds({ sport: 'unusable-probe' });
    expect(res.success).toBe(false);
    expect(res.matches).toEqual([]);
  });

  it('passes server failures through with their warnings', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ success: false, matches: [], error: 'nope', warnings: ['w1'] })),
        ),
    );
    const res = await fetchEspnOdds({ sport: 'failure-probe' });
    expect(res.success).toBe(false);
    expect(res.error).toBe('nope');
    expect(res.warnings).toEqual(['w1']);
  });

  it('treats non-JSON and network failures as failures, not exceptions', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('not json')));
    await expect(fetchEspnOdds({ sport: 'non-json-probe' })).resolves.toMatchObject({ success: false });

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    await expect(fetchEspnOdds({ sport: 'offline-probe' })).resolves.toMatchObject({
      success: false,
      error: 'offline',
    });
  });

  it('de-duplicates concurrent identical requests', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(successPayload([row()]))));
    vi.stubGlobal('fetch', fetchMock);
    const [a, b] = await Promise.all([
      fetchEspnOdds({ sport: 'dedupe-probe' }),
      fetchEspnOdds({ sport: 'dedupe-probe' }),
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
  });
});

describe('core betting detail', () => {
  it('reads win probabilities through the core proxy', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ homeWinPercentage: 64.8, awayWinPercentage: 35.2 })));
    vi.stubGlobal('fetch', fetchMock);

    const probs = await fetchWinProbabilities({
      sport: 'soccer',
      league: 'eng.1',
      eventId: '704624',
      competitionId: '704624',
    });

    expect(probs).toEqual({ home: 65, draw: null, away: 35 });
    expect(String(fetchMock.mock.calls[0][0])).toContain(
      '/api/espn?path=v2/sports/soccer/leagues/eng.1/events/704624/competitions/704624/probabilities&host=core',
    );
  });

  it('resolves null for invalid refs and failed reads without throwing', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      fetchWinProbabilities({ sport: 'cricket', league: 'ipl', eventId: '1', competitionId: '1' }),
    ).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('nope', { status: 404 })));
    await expect(
      fetchWinProbabilities({ sport: 'soccer', league: 'eng.1', eventId: '1', competitionId: '1' }),
    ).resolves.toBeNull();
  });

  it('fetchCoreBetting is a null-on-failure raw read', async () => {
    await expect(fetchCoreBetting('')).resolves.toBeNull();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('nope', { status: 500 })));
    await expect(fetchCoreBetting('v2/sports/soccer/leagues/eng.1/seasons/2026/futures')).resolves.toBeNull();
  });
});

describe('form and record mapping', () => {
  it('maps the aggregator form string to per-match letters', () => {
    const mapped = espnRowToMatchOdds(row({ home_form: 'DLWWL', away_form: 'WWWDL' }));
    expect(mapped?.homeForm).toEqual(['D', 'L', 'W', 'W', 'L']);
    expect(mapped?.awayForm).toEqual(['W', 'W', 'W', 'D', 'L']);
  });

  it('carries the record through untouched', () => {
    const mapped = espnRowToMatchOdds(row({ home_record: '4-1-3', away_record: '10-3' }));
    expect(mapped?.homeRecord).toBe('4-1-3');
    expect(mapped?.awayRecord).toBe('10-3');
  });

  it('gives an empty array — not a blank chip — when ESPN publishes no form', () => {
    const mapped = espnRowToMatchOdds(row({ home_form: null, away_form: 'nonsense' }));
    expect(mapped?.homeForm).toEqual([]);
    expect(mapped?.awayForm).toEqual([]);
    expect(mapped?.homeRecord).toBeNull();
  });

  it('caps the strip at five results', () => {
    const mapped = espnRowToMatchOdds(row({ home_form: 'WWWWWWDL' }));
    expect(mapped?.homeForm).toHaveLength(5);
    expect(mapped?.homeForm).toEqual(['W', 'W', 'W', 'D', 'L']);
  });
});
