import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchEspnOddsTips, favouriteOf, marginFreeSplit, priceLabel, selectionFor, SOCCER_TIP_LEAGUES, tipFromOddsRow } from './espnOddsTips';
import type { EspnMatchOdds } from './espnOdds';
import { mapOdds } from '../../../shared/espnOdds';

// Kickoff two days out, so the "already started" guard never trips by accident.
const NOW = Date.parse('2026-10-30T09:00:00Z');
const KICKOFF = '2026-11-01T15:00:00Z';

function row(overrides: Partial<EspnMatchOdds> = {}): EspnMatchOdds {
  return {
    id: '401900878',
    sport: 'soccer',
    homeTeam: 'Al Hilal',
    awayTeam: 'Al Nassr',
    league: 'Saudi Pro League',
    leaguePath: 'soccer/ksa.1',
    kickoffAt: KICKOFF,
    homeOdds: 1.8,
    drawOdds: 3.6,
    awayOdds: 4.2,
    homeLogo: 'https://a.espncdn.com/i/teamlogos/soccer/500/1.png',
    awayLogo: 'https://a.espncdn.com/i/teamlogos/soccer/500/2.png',
    venue: 'Kingdom Arena',
    eventId: '401900878',
    competitionId: '401900878',
    providerName: 'ESPN BET',
    american: { home: '-125', draw: '+260', away: '+320' },
    spread: null,
    total: null,
    homeForm: ['W', 'W', 'D', 'L', 'W'],
    awayForm: ['L', 'L', 'D', 'W', 'W'],
    homeRecord: '7-2-1',
    awayRecord: '6-3-1',
    isPremium: false,
    ...overrides,
  } as unknown as EspnMatchOdds;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('marginFreeSplit', () => {
  it('normalises three decimal prices to a split that sums to one', () => {
    const split = marginFreeSplit(row())!;
    expect(split).not.toBeNull();
    expect(split.home + split.draw + split.away).toBeCloseTo(1, 10);
    // 1/1.8 is the shortest price, so home must be the largest share.
    expect(split.home).toBeGreaterThan(split.draw);
    expect(split.draw).toBeGreaterThan(split.away);
  });

  it('removes the bookmaker margin instead of using raw 1/price', () => {
    const split = marginFreeSplit(row())!;
    const raw = 1 / 1.8;
    const total = 1 / 1.8 + 1 / 3.6 + 1 / 4.2;
    expect(split.home).toBeCloseTo(raw / total, 10);
    expect(split.home).toBeLessThan(raw);
  });

  it('returns null when the draw is unpriced (a two-way market)', () => {
    expect(marginFreeSplit(row({ drawOdds: null }))).toBeNull();
  });

  it('returns null when a side is priced at or below 1.00', () => {
    expect(marginFreeSplit(row({ awayOdds: 1 }))).toBeNull();
    expect(marginFreeSplit(row({ awayOdds: 0.5 }))).toBeNull();
  });

  it('returns null when a price is not a number', () => {
    expect(marginFreeSplit(row({ homeOdds: '1.8' as unknown as number }))).toBeNull();
  });
});

describe('favouriteOf', () => {
  it('names the shortest price', () => {
    expect(favouriteOf({ home: 0.55, draw: 0.27, away: 0.18 })).toBe('home');
    expect(favouriteOf({ home: 0.2, draw: 0.25, away: 0.55 })).toBe('away');
    expect(favouriteOf({ home: 0.2, draw: 0.6, away: 0.2 })).toBe('draw');
  });

  it('returns null when two sides are joint favourites', () => {
    expect(favouriteOf({ home: 0.4, draw: 0.4, away: 0.2 })).toBeNull();
    expect(favouriteOf({ home: 0.35, draw: 0.3, away: 0.35 })).toBeNull();
    // A clear winner is still a tip, even with the other two level.
    expect(favouriteOf({ home: 0.6, draw: 0.2, away: 0.2 })).toBe('home');
  });
});

describe('selectionFor', () => {
  it('spells out the side', () => {
    expect(selectionFor('home', 'Al Hilal', 'Al Nassr')).toBe('Al Hilal to win');
    expect(selectionFor('away', 'Al Hilal', 'Al Nassr')).toBe('Al Nassr to win');
    expect(selectionFor('draw', 'Al Hilal', 'Al Nassr')).toBe('Draw');
  });
});

describe('priceLabel', () => {
  it('prints two decimals of a real quote', () => {
    expect(priceLabel(1.8)).toBe('1.80');
    expect(priceLabel(4.25)).toBe('4.25');
  });

  it('refuses values that are not decimal prices', () => {
    expect(priceLabel(1)).toBeNull();
    expect(priceLabel(0)).toBeNull();
    expect(priceLabel(null)).toBeNull();
    expect(priceLabel('1.80')).toBeNull();
    expect(priceLabel(Number.NaN)).toBeNull();
  });
});

describe('tipFromOddsRow', () => {
  it('maps a real row onto a card', () => {
    const tip = tipFromOddsRow(row(), NOW)!;
    expect(tip).not.toBeNull();
    expect(tip.id).toBe('espn-tip-401900878');
    expect(tip.homeTeam).toBe('Al Hilal');
    expect(tip.awayTeam).toBe('Al Nassr');
    expect(tip.league).toBe('Saudi Pro League');
    expect(tip.prediction).toBe('Al Hilal to win');
    // The price is the quote as published, never a derived one.
    expect(tip.odds).toBe('1.80');
    expect(tip.predictionType).toBe('1X2');
    expect(tip.status).toBe('upcoming');
    expect(tip.isPremium).toBe(false);
    expect(tip.tipster).toBe('Market consensus');
  });

  it('derives confidence from the margin-free split, inside 1–99', () => {
    const tip = tipFromOddsRow(row(), NOW)!;
    const split = marginFreeSplit(row())!;
    expect(tip.confidence).toBe(Math.round(split.home * 100));
    expect(tip.confidence).toBeGreaterThan(0);
    expect(tip.confidence).toBeLessThan(100);
  });

  it('keeps the crests and form ESPN published', () => {
    const tip = tipFromOddsRow(row(), NOW)!;
    expect(tip.homeTeamCrest).toBe('https://a.espncdn.com/i/teamlogos/soccer/500/1.png');
    expect(tip.awayTeamCrest).toBe('https://a.espncdn.com/i/teamlogos/soccer/500/2.png');
    expect(tip.homeForm).toEqual(['W', 'W', 'D', 'L', 'W']);
    expect(tip.awayForm).toEqual(['L', 'L', 'D', 'W', 'W']);
  });

  it('carries the ESPN ids and the kickoff instant for the price comparison', () => {
    // The detail panel's compare table reads per-book prices for *this* fixture.
    // With the ids in hand it never has to scan a scoreboard and fuzzy-match two
    // club names — which could attach another match's odds to this tip.
    const tip = tipFromOddsRow(row(), NOW)!;
    expect(tip.espnRef).toEqual({
      sport: 'soccer',
      league: 'ksa.1',
      eventId: '401900878',
      competitionId: '401900878',
    });
    // `matchTime` is the display label; the resolver needs the real instant.
    expect(tip.kickoffAt).toBe('2026-11-01T15:00:00Z');
  });

  it('leaves the ref empty when the row cannot name the fixture', () => {
    const tip = tipFromOddsRow(row({ competitionId: null, leaguePath: '' } as Partial<EspnMatchOdds>), NOW)!;
    expect(tip.espnRef).toBeNull();
  });

  it('drops form letters the app does not render', () => {
    const tip = tipFromOddsRow(row({ homeForm: ['W', 'X', 'D'] as unknown as string[] }), NOW)!;
    expect(tip.homeForm).toEqual(['W', 'D']);
  });

  it('emits an emoji flag, never a URL, and a country when known', () => {
    const tip = tipFromOddsRow(row({ league: 'Premier League' }), NOW)!;
    expect(tip.flag).toBeTruthy();
    expect(tip.flag).not.toMatch(/^https?:/);
    expect(tip.country).toBe('England');
  });

  it('uses a display-label matchTime that the countdown can parse', () => {
    const tip = tipFromOddsRow(row(), NOW)!;
    expect(tip.matchTime).toMatch(/^\d{1,2} [A-Z][a-z]{2}, \d{2}:\d{2}$/);
  });

  it('picks the away side when the away price is shortest', () => {
    const tip = tipFromOddsRow(row({ homeOdds: 5.5, drawOdds: 3.8, awayOdds: 1.62 }), NOW)!;
    expect(tip.prediction).toBe('Al Nassr to win');
    expect(tip.odds).toBe('1.62');
  });

  it('picks the draw when the market favours it', () => {
    const tip = tipFromOddsRow(row({ homeOdds: 3.4, drawOdds: 2.9, awayOdds: 3.4 }), NOW)!;
    expect(tip.prediction).toBe('Draw');
    expect(tip.odds).toBe('2.90');
  });

  it('says the percentage is normalised, not forecast', () => {
    const tip = tipFromOddsRow(row(), NOW)!;
    expect(tip.analysis).toContain('real quote');
    expect(tip.analysis).toContain('not a forecast');
    expect(tip.analysis).toContain('Al Hilal');
  });

  it('skips a fixture whose kickoff is more than three hours past', () => {
    const past = new Date(NOW - 4 * 60 * 60_000).toISOString();
    expect(tipFromOddsRow(row({ kickoffAt: past }), NOW)).toBeNull();
  });

  it('keeps a fixture that started less than three hours ago', () => {
    const recent = new Date(NOW - 60 * 60_000).toISOString();
    expect(tipFromOddsRow(row({ kickoffAt: recent }), NOW)).not.toBeNull();
  });

  it('skips a row with no kickoff', () => {
    expect(tipFromOddsRow(row({ kickoffAt: undefined }), NOW)).toBeNull();
    expect(tipFromOddsRow(row({ kickoffAt: 'not-a-date' }), NOW)).toBeNull();
  });

  it('skips a row with a missing team name', () => {
    expect(tipFromOddsRow(row({ homeTeam: '  ' }), NOW)).toBeNull();
    expect(tipFromOddsRow(row({ awayTeam: '' }), NOW)).toBeNull();
  });

  it('skips non-soccer rows', () => {
    expect(tipFromOddsRow(row({ sport: 'basketball' }), NOW)).toBeNull();
  });

  it('skips a level market rather than letting order decide', () => {
    expect(tipFromOddsRow(row({ homeOdds: 2.5, drawOdds: 3.2, awayOdds: 2.5 }), NOW)).toBeNull();
  });

  it('never invents a crest when ESPN ships none', () => {
    const tip = tipFromOddsRow(row({ homeLogo: null, awayLogo: null }), NOW)!;
    expect(tip.homeTeamCrest).toBeUndefined();
    expect(tip.awayTeamCrest).toBeUndefined();
  });
});

describe('fetchEspnOddsTips', () => {
  it('requests every soccer board so the league filter has options', async () => {
    const spy = vi.spyOn(await import('./espnOdds'), 'fetchEspnOdds');
    spy.mockResolvedValue({ success: true, matches: [], provider: 'espn' } as never);
    await fetchEspnOddsTips({ now: NOW });
    expect(spy).toHaveBeenCalledTimes(1);
    const opts = spy.mock.calls[0][0]!;
    expect(opts.leagues).toEqual(SOCCER_TIP_LEAGUES);
    expect(SOCCER_TIP_LEAGUES.length).toBeGreaterThanOrEqual(12);
    expect(opts.perLeague).toBeGreaterThan(0);
  });

  it('returns tips soonest first, on the kickoff instant', async () => {
    const spy = vi.spyOn(await import('./espnOdds'), 'fetchEspnOdds');
    spy.mockResolvedValue({
      success: true,
      provider: 'espn',
      matches: [
        row({ eventId: 'b', id: 'b', kickoffAt: '2026-11-02T18:00:00Z' }),
        row({ eventId: 'a', id: 'a', kickoffAt: '2026-10-31T12:00:00Z' }),
      ],
    } as never);
    const tips = await fetchEspnOddsTips({ now: NOW });
    expect(tips.map((tip) => tip.id)).toEqual(['espn-tip-a', 'espn-tip-b']);
  });

  it('de-dupes a fixture reachable from two boards', async () => {
    const spy = vi.spyOn(await import('./espnOdds'), 'fetchEspnOdds');
    spy.mockResolvedValue({ success: true, provider: 'espn', matches: [row(), row()] } as never);
    const tips = await fetchEspnOddsTips({ now: NOW });
    expect(tips).toHaveLength(1);
  });

  it('caps the list at the requested limit', async () => {
    const spy = vi.spyOn(await import('./espnOdds'), 'fetchEspnOdds');
    spy.mockResolvedValue({
      success: true,
      provider: 'espn',
      matches: [
        row({ eventId: '1', id: '1' }),
        row({ eventId: '2', id: '2', kickoffAt: '2026-11-01T17:00:00Z' }),
        row({ eventId: '3', id: '3', kickoffAt: '2026-11-01T19:00:00Z' }),
      ],
    } as never);
    const tips = await fetchEspnOddsTips({ now: NOW, limit: 2 });
    expect(tips).toHaveLength(2);
  });

  it('resolves to an empty list when the endpoint throws', async () => {
    const spy = vi.spyOn(await import('./espnOdds'), 'fetchEspnOdds');
    spy.mockRejectedValue(new Error('offline'));
    await expect(fetchEspnOddsTips({ now: NOW })).resolves.toEqual([]);
  });

  it('resolves to an empty list when the payload has no matches', async () => {
    const spy = vi.spyOn(await import('./espnOdds'), 'fetchEspnOdds');
    spy.mockResolvedValue({ success: false } as never);
    await expect(fetchEspnOddsTips({ now: NOW })).resolves.toEqual([]);
  });

  it('drops every row it cannot turn into an honest tip', async () => {
    const spy = vi.spyOn(await import('./espnOdds'), 'fetchEspnOdds');
    spy.mockResolvedValue({
      success: true,
      provider: 'espn',
      matches: [row({ kickoffAt: undefined }), row({ drawOdds: null }), row()],
    } as never);
    const tips = await fetchEspnOddsTips({ now: NOW });
    expect(tips).toHaveLength(1);
  });
});

// ── Real ESPN soccer payload ────────────────────────────────────────────────
//
// Captured live from the site scoreboard for a Saudi Pro League fixture on
// 2026-10-31. Soccer does NOT use the `homeTeamOdds` / `awayTeamOdds` nodes the
// American sports use — the three-way market is a `moneyline` block with
// `close.odds` American strings, plus a `drawOdds.moneyLine` integer — so this
// pins the whole path from the upstream node to a priced card. If ESPN ever
// reshapes soccer odds, the tips board goes empty; this test says why.
describe('real ESPN soccer odds payload', () => {
  const SOCCER_NODE = {
    provider: { id: '100', name: 'DraftKings', priority: 1 },
    details: 'TAA +125',
    moneyline: {
      home: { open: { odds: '+125' }, close: { odds: '+125' } },
      draw: { open: { odds: '+250' }, close: { odds: '+255' } },
      away: { open: { odds: '+185' }, close: { odds: '+185' } },
    },
    drawOdds: { moneyLine: 255 },
    total: {
      over: { close: { line: 'o2.5', odds: '-125' } },
      under: { close: { line: 'u2.5', odds: '-120' } },
    },
    overUnder: 2.5,
    pointSpread: {
      home: { close: { line: '-0.5', odds: '+115' } },
      away: { close: { line: '+0.5', odds: '-170' } },
    },
  };

  it('yields a full three-way market through the shared mapper', () => {
    const mapped = mapOdds({ odds: [SOCCER_NODE] });
    // +125 → 2.25, +255 → 3.55, +185 → 2.85 — all three sides priced.
    expect(mapped.home).toBeCloseTo(2.25, 3);
    expect(mapped.draw).toBeCloseTo(3.55, 3);
    expect(mapped.away).toBeCloseTo(2.85, 3);
  });

  it('turns that market into a card the board can render', () => {
    const mapped = mapOdds({ odds: [SOCCER_NODE] });
    // `espnRowToMatchOdds` copies the mapped market onto the row's own prices;
    // the fixture repeats that so the card reads the same three quotes.
    const matchRow = row({
      league: 'Saudi Pro League',
      leaguePath: 'soccer/ksa.1',
      homeOdds: mapped.home,
      drawOdds: mapped.draw,
      awayOdds: mapped.away,
    });
    const tip = tipFromOddsRow(matchRow, NOW)!;
    expect(tip).not.toBeNull();
    expect(tip.prediction).toBe('Al Hilal to win');
    expect(tip.odds).toBe('2.25');
    // 1/2.25 against a 107.7% book: a 41% chance once the margin is removed.
    // Well under the 44% the raw 1/price would claim — that difference is the
    // bookmaker's cut, and quoting it as a probability would be dishonest.
    expect(tip.confidence).toBe(41);
  });
});
