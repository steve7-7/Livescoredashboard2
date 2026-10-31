import { describe, expect, it } from 'vitest';
import {
  americanToDecimal,
  BETTING_PROVIDER_PRIORITY,
  BETTING_PROVIDERS,
  coreAtsPath,
  coreEventOddsPath,
  coreFuturesPath,
  coreOddsRecordsPath,
  corePredictorPath,
  coreProbabilitiesPath,
  coreSportSegment,
  dayStamp,
  decimalToAmerican,
  LEAGUE_KEY_TO_ESPN_PATH,
  listProviderQuotes,
  mapOdds,
  normalizeForm,
  normalizeRecord,
  ODDS_LEAGUES,
  parsePredictor,
  parseWinProbabilities,
  priceToDecimal,
  resolveProvider,
} from './espnOdds';

describe('dayStamp', () => {
  it('formats today as YYYYMMDD in UTC', () => {
    // 2026-10-16T12:00:00Z — midday UTC so every timezone agrees on the date.
    expect(dayStamp(0, Date.UTC(2026, 9, 16, 12))).toBe('20261016');
  });

  it('offsets forward by whole days', () => {
    expect(dayStamp(3, Date.UTC(2026, 9, 16, 12))).toBe('20261019');
    expect(dayStamp(10, Date.UTC(2026, 9, 16, 12))).toBe('20261026');
  });

  it('rolls over month boundaries', () => {
    expect(dayStamp(1, Date.UTC(2026, 0, 31, 12))).toBe('20260201');
  });

  it('treats non-finite offsets as today', () => {
    const now = Date.UTC(2026, 9, 16, 12);
    expect(dayStamp(NaN, now)).toBe('20261016');
    expect(dayStamp(1.9, now)).toBe('20261017');
  });
});

describe('odds maths', () => {
  it('converts American to decimal', () => {
    expect(americanToDecimal(-110)).toBe(1.909);
    expect(americanToDecimal('+150')).toBe(2.5);
    expect(americanToDecimal('-175')).toBe(1.571);
    expect(americanToDecimal('+145')).toBe(2.45);
    expect(americanToDecimal('EV')).toBe(2);
    expect(americanToDecimal('even')).toBe(2);
  });

  it('rejects magnitudes below even money instead of inventing prices', () => {
    // A `-3.5` spread misread as American odds would price at 34.33.
    expect(americanToDecimal(-3)).toBeNull();
    expect(americanToDecimal(99)).toBeNull();
    expect(americanToDecimal(0)).toBeNull();
    expect(americanToDecimal(null)).toBeNull();
    expect(americanToDecimal('')).toBeNull();
    expect(americanToDecimal('suspended')).toBeNull();
  });

  it('converts decimal back to American labels', () => {
    expect(decimalToAmerican(1.909)).toBe('-110');
    expect(decimalToAmerican(2.5)).toBe('+150');
    expect(decimalToAmerican(1.571)).toBe('-175');
    expect(decimalToAmerican(2.45)).toBe('+145');
    expect(decimalToAmerican(2)).toBe('+100');
    expect(decimalToAmerican(1)).toBeNull();
    expect(decimalToAmerican(null)).toBeNull();
  });

  it('round-trips through both formats', () => {
    for (const american of ['-110', '+150', '-175', '+145', '-220', '+180', '-105']) {
      const decimal = americanToDecimal(american);
      expect(decimal).not.toBeNull();
      expect(decimalToAmerican(decimal)).toBe(american);
    }
  });

  it('reads prices that are already decimal', () => {
    expect(priceToDecimal(1.91)).toBe(1.91);
    expect(priceToDecimal('2.45')).toBe(2.45);
    expect(priceToDecimal(-110)).toBe(1.909);
    expect(priceToDecimal('EV')).toBe(2);
    expect(priceToDecimal('0.95')).toBeNull();
    expect(priceToDecimal(0)).toBeNull();
  });
});

describe('resolveProvider', () => {
  it('maps the documented betting provider ids', () => {
    expect(resolveProvider({ id: '38', name: 'Caesars Sportsbook' })).toEqual({ id: '38', name: 'Caesars' });
    expect(resolveProvider({ id: '37' })).toEqual({ id: '37', name: 'FanDuel' });
    expect(resolveProvider({ id: '41' })).toEqual({ id: '41', name: 'DraftKings' });
    expect(resolveProvider({ id: '58' })).toEqual({ id: '58', name: 'BetMGM' });
    expect(resolveProvider({ id: '68' })).toEqual({ id: '68', name: 'ESPN BET' });
    expect(resolveProvider({ id: '2000' })).toEqual({ id: '2000', name: 'Bet365' });
  });

  it('canonicalizes names when the id is missing', () => {
    expect(resolveProvider({ name: 'DraftKings Sportsbook' })).toEqual({ id: null, name: 'DraftKings' });
    expect(resolveProvider({ name: 'bet365' })).toEqual({ id: null, name: 'Bet365' });
  });

  it('keeps unknown books verbatim instead of misattributing them', () => {
    expect(resolveProvider({ id: '999', name: 'Some New Book' })).toEqual({ id: '999', name: 'Some New Book' });
    expect(resolveProvider(null)).toEqual({ id: null, name: 'ESPN' });
  });

  it('covers every priority id', () => {
    for (const id of BETTING_PROVIDER_PRIORITY) {
      expect(BETTING_PROVIDERS[id]).toBeTruthy();
    }
  });
});

describe('mapOdds', () => {
  const entry = (overrides: Record<string, unknown> = {}) => ({
    provider: { id: '68', name: 'ESPN BET', priority: 1 },
    details: 'LAL -5.5',
    spread: -5.5,
    overUnder: 224.5,
    homeTeamOdds: { moneyLine: -220 },
    awayTeamOdds: { moneyLine: 180 },
    ...overrides,
  });

  it('maps a moneyline + spread + total entry to decimal', () => {
    const odds = mapOdds({ odds: [entry()] });
    expect(odds.home).toBe(1.455);
    expect(odds.away).toBe(2.8);
    expect(odds.draw).toBeNull();
    expect(odds.spread).toBe(-5.5);
    expect(odds.over_under).toBe(224.5);
    // Bare line entry: home money prices the over, away money the under.
    expect(odds.over_odds).toBe(1.455);
    expect(odds.under_odds).toBe(2.8);
    expect(odds.provider).toBe('ESPN BET');
    expect(odds.provider_id).toBe('68');
    expect(odds.details).toBe('LAL -5.5');
  });

  it('maps a three-way soccer entry', () => {
    const odds = mapOdds({
      odds: [
        entry({
          details: 'ARS vs CHE',
          spread: null,
          overUnder: 2.5,
          homeTeamOdds: { moneyLine: 150 },
          drawOdds: { moneyLine: 220 },
          awayTeamOdds: { moneyLine: 190 },
        }),
      ],
    });
    expect(odds.home).toBe(2.5);
    expect(odds.draw).toBe(3.2);
    expect(odds.away).toBe(2.9);
    expect(odds.over_under).toBe(2.5);
  });

  // Shape copied from the live site scoreboard for NFL event 401873008
  // (2026-10-19). This is the shape `/api/matches/odds` actually reads; the
  // core-API shape above is only used by the detail endpoints.
  const scoreboardEntry = (overrides: Record<string, unknown> = {}) => ({
    provider: { id: '68', name: 'ESPN BET', priority: 1 },
    details: 'SF -7.5',
    overUnder: 51.5,
    spread: -7.5,
    awayTeamOdds: { favorite: false, underdog: true },
    homeTeamOdds: { favorite: true, underdog: false },
    moneyline: {
      home: { close: { odds: '-395' }, open: { odds: '-250' } },
      away: { close: { odds: '+310' }, open: { odds: '+205' } },
    },
    pointSpread: {
      home: { close: { line: '-7.5', odds: '-108' } },
      away: { close: { line: '+7.5', odds: '-112' } },
    },
    total: {
      over: { close: { line: 'o51.5', odds: '-115' } },
      under: { close: { line: 'u51.5', odds: '-105' } },
    },
    ...overrides,
  });

  it('reads every payout from the site scoreboard market blocks', () => {
    const odds = mapOdds({ odds: [scoreboardEntry()] });
    expect(odds.home).toBe(1.253);
    expect(odds.away).toBe(4.1);
    expect(odds.spread).toBe(-7.5);
    expect(odds.spread_home_odds).toBe(1.926);
    expect(odds.spread_away_odds).toBe(1.893);
    expect(odds.over_under).toBe(51.5);
    expect(odds.over_odds).toBe(1.87);
    expect(odds.under_odds).toBe(1.952);
  });

  it('reports the opening total line and payouts from the site board', () => {
    // Live shape, soccer eng.1 event 401879246 (Liverpool vs Arsenal,
    // 2026-11-01): every leg carries both an `open` and a `close` snapshot.
    const odds = mapOdds({
      odds: [
        scoreboardEntry({
          details: 'ARS +140',
          overUnder: 2.5,
          total: {
            over: { open: { line: 'o2.5', odds: '-145' }, close: { line: 'o2.5', odds: '-115' } },
            under: { open: { line: 'u2.5', odds: '+105' }, close: { line: 'u2.5', odds: '-105' } },
          },
        }),
      ],
    });
    expect(odds.over_under).toBe(2.5);
    expect(odds.over_odds).toBe(1.87);
    expect(odds.under_odds).toBe(1.952);
    // Movement is only ever the published snapshot, never a re-derivation.
    expect(odds.over_under_open).toBe(2.5);
    expect(odds.over_odds_open).toBe(1.69);
    expect(odds.under_odds_open).toBe(2.05);
  });

  it('reads the same movement out of the core snapshot block', () => {
    const odds = mapOdds({
      odds: [
        entry({
          overUnder: 2.5,
          open: {
            over: { value: 2.25, decimal: 2.25 },
            under: { value: 1.6, decimal: 1.6 },
            total: { alternateDisplayValue: '3.5', american: '3.5' },
          },
        }),
      ],
    });
    expect(odds.over_under).toBe(2.5);
    expect(odds.over_under_open).toBe(3.5);
    expect(odds.over_odds_open).toBe(2.25);
    expect(odds.under_odds_open).toBe(1.6);
  });

  it('leaves the opening snapshot null when the book published none', () => {
    const odds = mapOdds({ odds: [entry()] });
    expect(odds.over_under_open).toBeNull();
    expect(odds.over_odds_open).toBeNull();
    expect(odds.under_odds_open).toBeNull();
  });

  it('falls back to the close lines when the bare spread/total are absent', () => {
    const odds = mapOdds({
      odds: [scoreboardEntry({ spread: null, overUnder: null, details: 'Game' })],
    });
    expect(odds.spread).toBe(-7.5);
    expect(odds.over_under).toBe(51.5);
    expect(odds.over_odds).toBe(1.87);
    expect(odds.under_odds).toBe(1.952);
  });

  it('prefers books in priority order, not payload order', () => {
    const odds = mapOdds({
      odds: [
        entry({ provider: { id: '999', name: 'Obscure Book' }, homeTeamOdds: { moneyLine: -300 } }),
        entry({ provider: { id: '37', name: 'FanDuel' }, homeTeamOdds: { moneyLine: -220 } }),
      ],
    });
    expect(odds.provider).toBe('FanDuel');
    expect(odds.home).toBe(1.455);
  });

  it('shows DraftKings prices under the neutral ESPN label', () => {
    // Every NFL/NBA/WNBA/NHL competition on ESPN's public board carries this
    // provider and nothing else, so dropping it would empty the panel.
    for (const id of ['41', '100']) {
      const onlyDraftKings = mapOdds({
        odds: [entry({ provider: { id, name: 'DraftKings' }, homeTeamOdds: { moneyLine: -220 }, awayTeamOdds: { moneyLine: 180 } })],
      });
      expect(onlyDraftKings.home).toBe(1.455);
      expect(onlyDraftKings.away).toBe(2.8);
      expect(onlyDraftKings.provider).toBe('ESPN');
      expect(onlyDraftKings.provider_id).toBeNull();
    }

    // A nameless provider 100 entry is still recognised by id alone.
    const byId = mapOdds({ odds: [entry({ provider: { id: '100' }, homeTeamOdds: { moneyLine: -220 } })] });
    expect(byId.provider).toBe('ESPN');
    expect(byId.home).toBe(1.455);

    // A published book still wins when it rides alongside a neutralised one.
    const mixed = mapOdds({
      odds: [
        entry({ provider: { id: '41', name: 'DraftKings' }, homeTeamOdds: { moneyLine: -220 } }),
        entry({ provider: { id: '68', name: 'ESPN BET' }, homeTeamOdds: { moneyLine: -180 } }),
      ],
    });
    expect(mixed.provider).toBe('ESPN BET');
    expect(mixed.home).toBe(1.556);

    // …and an unknown book outranks the neutral label too.
    const unknown = mapOdds({
      odds: [
        entry({ provider: { id: '100', name: 'DraftKings' }, homeTeamOdds: { moneyLine: -220 } }),
        entry({ provider: { id: '999', name: 'Obscure Book' }, homeTeamOdds: { moneyLine: -180 } }),
      ],
    });
    expect(unknown.provider).toBe('Obscure Book');
    expect(unknown.home).toBe(1.556);
  });

  it('combines markets across entries instead of dropping them', () => {
    const odds = mapOdds({
      odds: [
        entry({ overUnder: null, homeTeamOdds: { moneyLine: -220 }, awayTeamOdds: { moneyLine: 180 } }),
        entry({
          provider: { id: '37', name: 'FanDuel' },
          details: 'O/U',
          overUnder: 224.5,
          homeTeamOdds: { moneyLine: -110 },
          awayTeamOdds: { moneyLine: -110 },
        }),
      ],
    });
    expect(odds.home).toBe(1.455);
    expect(odds.over_under).toBe(224.5);
    expect(odds.over_odds).toBe(1.909);
    expect(odds.under_odds).toBe(1.909);
  });

  it('reads over/under payouts keyed by details text', () => {
    const odds = mapOdds({
      odds: [
        entry({ details: 'O 224.5', overUnder: 224.5, homeTeamOdds: { moneyLine: -115 } }),
        entry({ details: 'U 224.5', overUnder: 224.5, awayTeamOdds: { moneyLine: -105 } }),
      ],
    });
    expect(odds.over_odds).toBe(1.87);
    expect(odds.under_odds).toBe(1.952);
  });

  it('skips BTTS lines — they are not over/under payouts', () => {
    const odds = mapOdds({
      odds: [entry({ details: 'Both teams to score - Yes', overUnder: null, homeTeamOdds: { moneyLine: -120 } })],
    });
    expect(odds.over_odds).toBeNull();
    expect(odds.under_odds).toBeNull();
    // The moneyline itself still counts.
    expect(odds.home).toBe(1.833);
  });

  it('never reads a spread line as a price', () => {
    const odds = mapOdds({
      odds: [{ provider: { id: '68' }, homeTeamOdds: { spread: -3.5 }, awayTeamOdds: { spread: 3.5 } }],
    });
    expect(odds.home).toBeNull();
    expect(odds.away).toBeNull();
    expect(odds.spread_home_odds).toBeNull();
  });

  it('reads spread payouts only from unambiguous odds keys', () => {
    const odds = mapOdds({
      odds: [
        entry({
          homeTeamOdds: { moneyLine: -220, spreadOdds: -110 },
          awayTeamOdds: { moneyLine: 180, spreadOdds: -110 },
        }),
      ],
    });
    expect(odds.spread_home_odds).toBe(1.909);
    expect(odds.spread_away_odds).toBe(1.909);
  });

  it('tolerates a single non-array odds object', () => {
    const odds = mapOdds({ odds: entry() });
    expect(odds.home).toBe(1.455);
  });

  it('returns an empty mapping when nothing is published', () => {
    for (const comp of [{}, { odds: [] }, { odds: [null] }, null, undefined, 'nope', []]) {
      const odds = mapOdds(comp);
      expect(odds.home).toBeNull();
      expect(odds.away).toBeNull();
      expect(odds.over_under).toBeNull();
    }
  });
});

describe('ODDS_LEAGUES', () => {
  it('keeps a short primary slate of well-formed boards', () => {
    const primary = ODDS_LEAGUES.filter((lg) => !lg.secondary);
    expect(primary.length).toBeGreaterThan(0);
    expect(primary.length).toBeLessThanOrEqual(20);
    for (const lg of ODDS_LEAGUES) {
      expect(lg.path).toMatch(/^[a-z]+\/[a-z0-9][a-z0-9._-]{0,79}$/);
      expect(lg.sport).toMatch(/^[a-z]+$/);
    }
  });

  it('covers every secondary sport explicitly', () => {
    const secondarySports = new Set(ODDS_LEAGUES.filter((lg) => lg.secondary).map((lg) => lg.sport));
    expect(secondarySports.has('tennis')).toBe(true);
    expect(secondarySports.has('motorsport')).toBe(true);
  });

  it('maps every short league key onto a real board', () => {
    const paths = new Set(ODDS_LEAGUES.map((lg) => lg.path));
    for (const path of Object.values(LEAGUE_KEY_TO_ESPN_PATH)) {
      expect(paths.has(path)).toBe(true);
    }
  });
});

describe('core betting path builders', () => {
  const ref = { sport: 'soccer', league: 'eng.1', eventId: '704624', competitionId: '704624' };

  it('builds the documented event endpoints', () => {
    const base = 'v2/sports/soccer/leagues/eng.1/events/704624/competitions/704624';
    expect(coreEventOddsPath(ref)).toBe(`${base}/odds`);
    expect(coreProbabilitiesPath(ref)).toBe(`${base}/probabilities`);
    expect(corePredictorPath(ref)).toBe(`${base}/predictor`);
  });

  it('builds the season and team endpoints', () => {
    expect(coreFuturesPath({ sport: 'football', league: 'nfl', season: '2026' })).toBe(
      'v2/sports/football/leagues/nfl/seasons/2026/futures',
    );
    expect(coreAtsPath({ sport: 'basketball', league: 'nba', season: '2026', type: '2', teamId: '13' })).toBe(
      'v2/sports/basketball/leagues/nba/seasons/2026/types/2/teams/13/ats',
    );
    expect(coreOddsRecordsPath({ sport: 'basketball', league: 'nba', season: '2026', type: '2', teamId: '13' })).toBe(
      'v2/sports/basketball/leagues/nba/seasons/2026/types/2/teams/13/odds-records',
    );
  });

  it('maps the app motorsport value onto the racing segment', () => {
    expect(coreSportSegment('motorsport')).toBe('racing');
    expect(coreFuturesPath({ sport: 'motorsport', league: 'f1', season: '2026' })).toBe(
      'v2/sports/racing/leagues/f1/seasons/2026/futures',
    );
  });

  it.each([
    [{ ...ref, sport: 'cricket' }],
    [{ ...ref, sport: 'soccer/../../admin' }],
    [{ ...ref, league: '../evil' }],
    [{ ...ref, league: 'eng.1?x=1' }],
    [{ ...ref, eventId: 'abc' }],
    [{ ...ref, competitionId: '1;drop' }],
    [{ ...ref, eventId: '' }],
  ])('returns null for an invalid event ref: %j', (bad) => {
    expect(coreEventOddsPath(bad)).toBeNull();
    expect(coreProbabilitiesPath(bad)).toBeNull();
    expect(corePredictorPath(bad)).toBeNull();
  });

  it.each([
    [{ sport: 'cricket', league: 'ipl', season: '2026' }],
    [{ sport: 'soccer', league: 'eng.1', season: '20x6' }],
    [{ sport: 'soccer', league: 'eng.1', season: '26' }],
  ])('returns null for an invalid futures ref: %j', (bad) => {
    expect(coreFuturesPath(bad)).toBeNull();
  });

  it.each([
    [{ sport: 'soccer', league: 'eng.1', season: '20x6', type: '2', teamId: '1' }],
    [{ sport: 'soccer', league: 'eng.1', season: '2026', type: 'x', teamId: '1' }],
    [{ sport: 'soccer', league: 'eng.1', season: '2026', type: '2', teamId: 'abc' }],
    [{ sport: 'soccer', league: 'eng.1', season: '2026', type: '222', teamId: '1' }],
  ])('returns null for an invalid team-odds ref: %j', (bad) => {
    expect(coreAtsPath(bad)).toBeNull();
    expect(coreOddsRecordsPath(bad)).toBeNull();
  });

  it('only ever emits paths the /api/espn proxy allowlists for host=core', async () => {
    const { isEspnProxyPathAllowed } = await import('../api/espn');
    const paths = [
      coreEventOddsPath(ref),
      coreProbabilitiesPath(ref),
      corePredictorPath(ref),
      coreFuturesPath({ sport: 'football', league: 'nfl', season: '2026' }),
      coreAtsPath({ sport: 'basketball', league: 'nba', season: '2026', type: '2', teamId: '13' }),
      coreOddsRecordsPath({ sport: 'hockey', league: 'nhl', season: '2026', type: '2', teamId: '7' }),
    ];
    expect(paths).not.toContain(null);
    for (const path of paths) {
      expect(isEspnProxyPathAllowed(path as string, 'core')).toBe(true);
      // And they must not be replayable against the site hosts.
      expect(isEspnProxyPathAllowed(path as string, 'site')).toBe(false);
      expect(isEspnProxyPathAllowed(path as string, 'web')).toBe(false);
    }
  });
});

describe('parseWinProbabilities', () => {
  it('reads percentage payloads', () => {
    expect(parseWinProbabilities({ homeWinPercentage: 64.8, awayWinPercentage: 35.2 })).toEqual({
      home: 65,
      draw: null,
      away: 35,
    });
  });

  it('reads 0-1 shares and string percents', () => {
    expect(parseWinProbabilities({ homeWinPercentage: 0.648, awayWinPercentage: '35.2%' })).toEqual({
      home: 65,
      draw: null,
      away: 35,
    });
  });

  it('reads tie percentages when present', () => {
    expect(parseWinProbabilities({ homeWinPercentage: 45, tiePercentage: 27, awayWinPercentage: 28 })).toEqual({
      home: 45,
      draw: 27,
      away: 28,
    });
  });

  it('returns null when neither side parsed', () => {
    expect(parseWinProbabilities({})).toBeNull();
    expect(parseWinProbabilities(null)).toBeNull();
    expect(parseWinProbabilities({ homeWinPercentage: 500 })).toBeNull();
  });

  it('takes the latest usable entry from a time series', () => {
    expect(
      parseWinProbabilities([
        { homeWinPercentage: 50, awayWinPercentage: 50 },
        { homeWinPercentage: 64.8, awayWinPercentage: 35.2 },
      ]),
    ).toEqual({ home: 65, draw: null, away: 35 });
  });

  it('unwraps core collection envelopes and skips dead entries', () => {
    expect(
      parseWinProbabilities({
        count: 3,
        items: [
          { homeWinPercentage: 50, awayWinPercentage: 50 },
          { lastModified: '2026-10-16T00:00:00Z' },
          'not-an-entry',
        ],
      }),
    ).toEqual({ home: 50, draw: null, away: 50 });
  });

  it('never reads a team id as a chance', () => {
    expect(parseWinProbabilities({ homeTeam: '12', awayTeam: '34' })).toBeNull();
    expect(parseWinProbabilities({ homeTeam: 12, awayTeam: 34 })).toBeNull();
  });
});

describe('parsePredictor', () => {
  it('reads team-nested chances', () => {
    expect(
      parsePredictor({
        homeTeam: { id: '12', winChance: 62.4 },
        awayTeam: { id: '34', winChance: 37.6 },
      }),
    ).toEqual({ home: 62, draw: null, away: 38 });
  });

  it('unwraps predictor wrappers and reads draw chances', () => {
    expect(
      parsePredictor({
        predictor: {
          homeTeam: { chance: 0.45 },
          awayTeam: { chance: 0.28 },
          tie: { chance: 0.27 },
        },
      }),
    ).toEqual({ home: 45, draw: 27, away: 28 });
  });

  it('accepts flat predictor payloads', () => {
    expect(parsePredictor({ homeWinPercentage: 70, awayWinPercentage: 30 })).toEqual({
      home: 70,
      draw: null,
      away: 30,
    });
  });

  it('returns null when the payload carries no chances', () => {
    expect(parsePredictor(null)).toBeNull();
    expect(parsePredictor({})).toBeNull();
    expect(parsePredictor({ homeTeam: { id: '12' }, awayTeam: { id: '34' } })).toBeNull();
    expect(parsePredictor({ items: [] })).toBeNull();
  });
});

describe('listProviderQuotes', () => {
  const coreItem = (id: string, home: number, away: number, extra: Record<string, unknown> = {}) => ({
    provider: { id, name: `Book ${id}`, priority: 1 },
    homeTeamOdds: { moneyLine: home, open: { moneyLine: { value: 1.769 } } },
    awayTeamOdds: { moneyLine: away },
    ...extra,
  });

  it('keeps every published book instead of collapsing to one price', () => {
    const quotes = listProviderQuotes({ items: [coreItem('100', -130, 110), coreItem('2000', -120, 105)] });
    expect(quotes).toHaveLength(2);
    // Neutral books rank last, so the publishable brand leads the table.
    expect(quotes[0].provider).toBe('Bet365');
    expect(quotes[1].provider).toBe('ESPN');
    expect(quotes[0].home).toBeCloseTo(1.833, 3);
    expect(quotes[0].away).toBeCloseTo(2.05, 3);
  });

  it('reads the opening price off the core snapshot blocks', () => {
    const [quote] = listProviderQuotes({ items: [coreItem('2000', -130, 110)] });
    expect(quote.homeOpen).toBeCloseTo(1.769, 3);
    // No away snapshot published → no invented opening price.
    expect(quote.awayOpen).toBeNull();
  });

  it('accepts a bare array and a competition node alike', () => {
    const entry = coreItem('2000', -130, 110);
    expect(listProviderQuotes([entry])).toHaveLength(1);
    expect(listProviderQuotes({ id: '401', odds: [entry] })).toHaveLength(1);
  });

  it('keeps a spread and total on the book that published them', () => {
    const [quote] = listProviderQuotes({
      items: [
        {
          provider: { id: '2000', name: 'Bet365' },
          spread: -2.5,
          overUnder: 42.5,
          homeTeamOdds: { moneyLine: -130, spreadOdds: -108 },
          awayTeamOdds: { moneyLine: 110, spreadOdds: -112 },
          overOdds: -115,
          underOdds: -105,
        },
      ],
    });
    expect(quote.spreadLine).toBe(-2.5);
    expect(quote.totalLine).toBe(42.5);
    expect(quote.homeSpread).toBeCloseTo(1.926, 3);
    expect(quote.over).toBeCloseTo(1.87, 3);
    expect(quote.under).toBeCloseTo(1.952, 3);
  });

  it('does not read a BTTS label as an over/under market', () => {
    const [quote] = listProviderQuotes({
      items: [
        {
          provider: { id: '2000' },
          details: 'Both teams to score',
          homeTeamOdds: { moneyLine: 150 },
          awayTeamOdds: { moneyLine: -180 },
        },
      ],
    });
    expect(quote.over).toBeNull();
    expect(quote.under).toBeNull();
    expect(quote.home).toBeCloseTo(2.5, 3);
  });

  it('returns nothing for shapes it cannot read', () => {
    expect(listProviderQuotes(null)).toEqual([]);
    expect(listProviderQuotes({})).toEqual([]);
    expect(listProviderQuotes('nope')).toEqual([]);
    expect(listProviderQuotes({ items: [null, 3, 'x'] })).toEqual([]);
  });

  it('lists a book once even when ESPN repeats its node', () => {
    const quotes = listProviderQuotes({ items: [coreItem('2000', -130, 110), coreItem('2000', -140, 105)] });
    expect(quotes).toHaveLength(1);
  });
});

describe('normalizeForm', () => {
  it('keeps the letters ESPN actually sends, oldest first', () => {
    // Chelsea's live string: D L W W L, ending on their latest result (a loss).
    expect(normalizeForm('DLWWL')).toEqual(['D', 'L', 'W', 'W', 'L']);
  });

  it('accepts lowercase and strips separators without reordering', () => {
    expect(normalizeForm('w-w-d')).toEqual(['W', 'W', 'D']);
    expect(normalizeForm('WDL')).toEqual(['W', 'D', 'L']);
  });

  it('keeps only the five most recent of a longer run', () => {
    expect(normalizeForm('WWWWWWWDL')).toEqual(['W', 'W', 'W', 'D', 'L']);
  });

  it('returns null rather than an empty strip', () => {
    expect(normalizeForm('')).toBeNull();
    expect(normalizeForm(null)).toBeNull();
    expect(normalizeForm(undefined)).toBeNull();
    expect(normalizeForm(42)).toBeNull();
  });

  it('drops characters that are not results', () => {
    // "1"/"N"/"-" are not outcomes; a chip for each would be meaningless.
    expect(normalizeForm('W1N-L')).toEqual(['W', 'L']);
    expect(normalizeForm('123')).toBeNull();
  });
});

describe('normalizeRecord', () => {
  it('keeps a record verbatim instead of splitting it', () => {
    expect(normalizeRecord('4-1-3')).toBe('4-1-3');
    expect(normalizeRecord('10-3')).toBe('10-3');
    expect(normalizeRecord(' 38-14-6 ')).toBe('38-14-6');
  });

  it('rejects anything that is not a W-L-style record', () => {
    expect(normalizeRecord('5th in Premier League')).toBeNull();
    expect(normalizeRecord('')).toBeNull();
    expect(normalizeRecord('4')).toBeNull();
    expect(normalizeRecord('4-1-3-2')).toBeNull();
    expect(normalizeRecord(null)).toBeNull();
    expect(normalizeRecord(41)).toBeNull();
  });
});
