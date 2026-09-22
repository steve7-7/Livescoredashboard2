import { describe, expect, it } from 'vitest';
import {
  DK_LEAGUES,
  americanToDecimal,
  assignSides,
  classifyMarket,
  collectOffers,
  findEventGroup,
  normalizeEventGroup,
  resolveTeams,
  sameTeam,
  splitEventName,
  toDecimal,
} from '../../../supabase/functions/draftkings-odds/normalize';
import nflPayload from './__fixtures__/draftkings-nfl-v5.json';
import eplPayload from './__fixtures__/draftkings-epl-v5.json';

/**
 * Tests for the DraftKings normalizer.
 *
 * The real endpoint is unreachable from CI (no outbound network, and DraftKings
 * geo-gates and bot-walls it anyway), so these run against recorded payload
 * fixtures in both shapes DraftKings has been observed serving: the nested
 * per-event `offers` array (NFL) and flat offers carrying their own `eventId`
 * (EPL). The fixtures are hand-built from the documented shape, not captured —
 * see DRAFTKINGS_ODDS.md for the capture command to refresh them.
 */

const nfl = () => normalizeEventGroup(nflPayload, { league: DK_LEAGUES.nfl });
const epl = () => normalizeEventGroup(eplPayload, { league: DK_LEAGUES.epl });

describe('americanToDecimal', () => {
  it('converts both signs', () => {
    expect(americanToDecimal(-110)).toBe(1.909);
    expect(americanToDecimal('+145')).toBe(2.45);
    expect(americanToDecimal(145)).toBe(2.45);
    expect(americanToDecimal('-260')).toBe(1.385);
  });

  it('refuses prices that cannot exist', () => {
    expect(americanToDecimal(0)).toBeNull();
    expect(americanToDecimal(null)).toBeNull();
    expect(americanToDecimal(undefined)).toBeNull();
    expect(americanToDecimal('')).toBeNull();
    expect(americanToDecimal('EV')).toBeNull();
  });

  it('prefers oddsDecimal but falls back to the American string', () => {
    expect(toDecimal({ oddsDecimal: 1.909, oddsAmerican: '-110' })).toBe(1.909);
    expect(toDecimal({ oddsAmerican: '-110' })).toBe(1.909);
    // DraftKings emits 0 for a suspended selection; that is not a price.
    expect(toDecimal({ oddsDecimal: 0, oddsAmerican: '-110' })).toBe(1.909);
    expect(toDecimal({})).toBeNull();
  });
});

describe('sameTeam', () => {
  it('matches DraftKings abbreviations against full names', () => {
    expect(sameTeam('WAS Commanders', 'Washington Commanders')).toBe(true);
    expect(sameTeam('Man City', 'Manchester City')).toBe(true);
    expect(sameTeam('NE Patriots', 'New England Patriots')).toBe(true);
    expect(sameTeam('  manchester   city! ', 'Manchester City')).toBe(true);
  });

  it('does not match two different sides that share a city', () => {
    // The failure mode that would silently invert a price.
    expect(sameTeam('Los Angeles Lakers', 'Los Angeles Clippers')).toBe(false);
    expect(sameTeam('New York Giants', 'New York Jets')).toBe(false);
    expect(sameTeam('Inter', 'Inter Miami')).toBe(true);
    expect(sameTeam('Arsenal', 'Chelsea')).toBe(false);
    expect(sameTeam('', 'Arsenal')).toBe(false);
    expect(sameTeam(null, undefined)).toBe(false);
  });
});

describe('splitEventName', () => {
  it('reads US "Away at Home" and soccer "Home v Away"', () => {
    expect(splitEventName('New England Patriots at Seattle Seahawks')).toEqual({
      order: ['New England Patriots', 'Seattle Seahawks'],
      sep: 'at',
    });
    expect(splitEventName('Arsenal v Chelsea')).toEqual({ order: ['Arsenal', 'Chelsea'], sep: 'vs' });
    expect(splitEventName('Arsenal vs Chelsea')).toEqual({ order: ['Arsenal', 'Chelsea'], sep: 'vs' });
  });

  it('returns null when there is no separator to trust', () => {
    expect(splitEventName('Arsenal Chelsea')).toBeNull();
    expect(splitEventName('')).toBeNull();
    expect(splitEventName(undefined)).toBeNull();
  });
});

describe('resolveTeams', () => {
  it('treats the side after "at" as home in US leagues', () => {
    const teams = resolveTeams(
      { name: 'New England Patriots at Seattle Seahawks', teamName1: 'NE Patriots', teamName2: 'SEA Seahawks' },
      DK_LEAGUES.nfl,
    );
    expect(teams.home).toBe('SEA Seahawks');
    expect(teams.away).toBe('NE Patriots');
  });

  it('prefers the canonical teamName spelling when it is unambiguous', () => {
    const teams = resolveTeams(
      { name: 'Liverpool v Manchester City', teamName1: 'Liverpool', teamName2: 'Manchester City' },
      DK_LEAGUES.epl,
    );
    expect(teams.home).toBe('Liverpool');
    expect(teams.away).toBe('Manchester City');
  });

  it('falls back to the league convention when the title cannot be split', () => {
    const soccer = resolveTeams({ teamName1: 'Arsenal', teamName2: 'Chelsea' }, DK_LEAGUES.epl);
    expect(soccer.home).toBe('Arsenal');
    const us = resolveTeams({ teamName1: 'Cowboys', teamName2: 'Giants' }, DK_LEAGUES.nfl);
    expect(us.home).toBe('Giants');
    expect(us.away).toBe('Cowboys');
  });
});

describe('classifyMarket', () => {
  it('trusts the offer label over a broad category name', () => {
    // DraftKings wraps moneyline, spread and total in one "Game Lines"
    // category. Matching the combined text would call every one of them a
    // moneyline because "Game Lines" contains "line".
    expect(classifyMarket('Total', 'Game Lines', 487)).toBe('total');
    expect(classifyMarket('Point Spread', 'Game Lines', 487)).toBe('spread');
    expect(classifyMarket('Moneyline', 'Game Lines', 487)).toBe('moneyline');
    expect(classifyMarket('Game Total', 'Game Lines')).toBe('total');
    expect(classifyMarket('Puck Line', 'Game Lines')).toBe('spread');
    expect(classifyMarket('3-Way Moneyline', 'Game Lines')).toBe('moneyline');
  });

  it('rejects player props even when their label looks like a game market', () => {
    expect(classifyMarket('Player Total Points', 'Player Props', 492)).toBeNull();
    expect(classifyMarket('Passing Yards', 'Player Props', 492)).toBeNull();
    expect(classifyMarket('Total Points', 'Player Props')).toBeNull();
  });

  it('falls back to the legacy numeric category ids', () => {
    expect(classifyMarket(undefined, undefined, 487)).toBe('moneyline');
    expect(classifyMarket(undefined, undefined, 488)).toBe('spread');
    expect(classifyMarket(undefined, undefined, 489)).toBe('total');
    expect(classifyMarket(undefined, undefined, 9999)).toBeNull();
    expect(classifyMarket('Winner', 'Futures', null)).toBeNull();
  });
});

describe('findEventGroup', () => {
  it('finds the group whether it is bare or nested', () => {
    expect(findEventGroup(nflPayload)?.name).toBe('NFL');
    expect(findEventGroup(eplPayload)?.name).toBe('English Premier League');
  });

  it('returns null instead of throwing on junk', () => {
    expect(findEventGroup(null)).toBeNull();
    expect(findEventGroup({})).toBeNull();
    expect(findEventGroup('<html>blocked</html>')).toBeNull();
    expect(findEventGroup({ events: [] })).toBeNull();
  });
});

describe('normalizeEventGroup — NFL (nested offers, joined by position)', () => {
  it('prices both upcoming fixtures and skips the one already started', () => {
    const { matches, warnings } = nfl();
    expect(matches.map((m) => m.id)).toEqual(['34118042', '34118043']);
    expect(warnings.join(' ')).toMatch(/skipped 1 fixture/);
  });

  it('resolves home/away from the "Away at Home" title', () => {
    const [first] = nfl().matches;
    expect(first.homeTeam).toBe('Seattle Seahawks');
    expect(first.awayTeam).toBe('New England Patriots');
    expect(first.league).toBe('NFL');
    expect(first.kickoffAt).toBe('2026-09-25T00:15:00Z');
    expect(first.dkEventId).toBe('34118042');
    expect(first.deepLink).toBe('https://sportsbook.draftkings.com/event/34118042');
  });

  it('ignores a suspended moneyline and keeps the live one', () => {
    const [first] = nfl().matches;
    // The suspended offer carried 1.05 / 10.0 — a wildly wrong price if used.
    expect(first.homeOdds).toBe(1.571);
    expect(first.awayOdds).toBe(2.45);
    expect(first.drawOdds).toBeNull();
    expect(first.american).toEqual({ home: '-175', draw: null, away: '+145' });
    expect(first.updatedAt).toBe('2026-09-22T09:14:02Z');
  });

  it('carries spread and total detail alongside the moneyline', () => {
    const [first] = nfl().matches;
    expect(first.markets).toEqual(['moneyline', 'spread', 'total']);
    expect(first.spread).toEqual({
      line: -3.5,
      homeOdds: 1.847,
      awayOdds: 1.98,
      homeAmerican: '-118',
      awayAmerican: '-102',
    });
    expect(first.total).toEqual({
      line: 44.5,
      overOdds: 1.909,
      underOdds: 1.909,
      overAmerican: '-110',
      underAmerican: '-110',
    });
  });

  it('converts American-only prices and records only the markets it found', () => {
    const [, second] = nfl().matches;
    expect(second.homeTeam).toBe('Buffalo Bills');
    expect(second.awayTeam).toBe('Washington Commanders');
    expect(second.homeOdds).toBe(1.385);
    expect(second.awayOdds).toBe(3.1);
    expect(second.american).toEqual({ home: '-260', draw: null, away: '+210' });
    // Totals were not posted yet for this fixture — absence must be explicit,
    // not a zero.
    expect(second.markets).toEqual(['moneyline']);
    expect(second.spread).toBeNull();
    expect(second.total).toBeNull();
  });

  it('never surfaces player props as game markets', () => {
    const { matches } = nfl();
    expect(matches).toHaveLength(2);
    for (const match of matches) {
      expect(match.markets.every((m) => ['moneyline', 'spread', 'total'].includes(m))).toBe(true);
      expect(match.homeTeam).not.toMatch(/Darnold|Allen/);
    }
    const group = findEventGroup(nflPayload)!;
    const offers = collectOffers(group, group.events ?? []);
    expect(offers.some((o) => /passing|player/i.test(o.offer.label ?? ''))).toBe(false);
  });

  it('drops offers whose event is not in the events array', () => {
    // The EPL fixture carries an offer for event 33990099 that has no fixture.
    const { matches } = epl();
    expect(matches.some((m) => m.homeTeam === 'Ghost Home')).toBe(false);
  });

  it('honours oddsType and limit', () => {
    const live = normalizeEventGroup(nflPayload, { league: DK_LEAGUES.nfl, oddsType: 'live' });
    expect(live.matches.map((m) => m.id)).toEqual(['34118044']);
    expect(live.matches[0].homeTeam).toBe('New York Giants');

    const capped = normalizeEventGroup(nflPayload, { league: DK_LEAGUES.nfl, limit: 1 });
    expect(capped.matches).toHaveLength(1);

    const moneylineOnly = normalizeEventGroup(nflPayload, {
      league: DK_LEAGUES.nfl,
      markets: ['moneyline'],
    });
    expect(moneylineOnly.matches[0].spread).toBeNull();
    expect(moneylineOnly.matches[0].total).toBeNull();
    expect(moneylineOnly.matches[0].markets).toEqual(['moneyline']);
  });
});

describe('normalizeEventGroup — EPL (flat offers, joined by eventId)', () => {
  it('keeps the draw in a three-way market', () => {
    const { matches } = epl();
    expect(matches.map((m) => m.id)).toEqual(['33990011', '33990012']);
    const [first] = matches;
    expect(first.homeTeam).toBe('Arsenal');
    expect(first.awayTeam).toBe('Chelsea');
    expect(first.homeOdds).toBe(2.05);
    expect(first.drawOdds).toBe(3.4);
    expect(first.awayOdds).toBe(3.9);
    expect(first.markets).toEqual(['moneyline', 'total']);
    expect(first.total?.line).toBe(2.5);
    expect(first.total?.overOdds).toBe(1.87);
    expect(first.spread).toBeNull();
  });

  it('skips a finished fixture and uses canonical team spellings', () => {
    const { matches } = epl();
    expect(matches.some((m) => m.id === '33990013')).toBe(false);
    // The outcome label said "Man City"; the fixture must carry the canonical
    // name the rest of the app joins on.
    expect(matches[1].awayTeam).toBe('Manchester City');
    expect(matches[1].homeOdds).toBe(2.65);
    expect(matches[1].awayOdds).toBe(1.8);
    expect(matches[1].drawOdds).toBe(3.75);
    expect(matches[1].american.away).toBeNull();
  });
});

describe('assignSides', () => {
  const teams: { home: string; away: string; order: [string, string] } = {
    home: 'Seattle Seahawks',
    away: 'New England Patriots',
    order: ['New England Patriots', 'Seattle Seahawks'],
  };

  it('assigns by name when labels are present', () => {
    const sides = assignSides(
      [{ label: 'NE Patriots' }, { label: 'SEA Seahawks' }],
      teams,
    );
    expect(sides.get(0)).toBe('away');
    expect(sides.get(1)).toBe('home');
  });

  it('falls back to title order when labels are useless', () => {
    const sides = assignSides([{ label: '' }, { label: '???' }], teams);
    expect(sides.get(0)).toBe('away');
    expect(sides.get(1)).toBe('home');
  });

  it('routes a draw outcome to the draw side', () => {
    const sides = assignSides([{ label: 'Arsenal' }, { label: 'Draw' }, { label: 'Chelsea' }], {
      home: 'Arsenal',
      away: 'Chelsea',
      order: ['Arsenal', 'Chelsea'] as [string, string],
    });
    expect(sides.get(0)).toBe('home');
    expect(sides.get(1)).toBe('draw');
    expect(sides.get(2)).toBe('away');
  });

  it('never assigns the same side twice', () => {
    const sides = assignSides([{ label: 'SEA Seahawks' }, { label: 'Seahawks' }], teams);
    const values = Array.from(sides.values());
    expect(new Set(values).size).toBe(values.length);
  });
});

describe('degradation', () => {
  it('returns warnings instead of throwing on payloads it cannot read', () => {
    for (const junk of [null, undefined, {}, '<html>Access denied</html>', { eventGroup: {} }, { eventGroup: { events: [] } }]) {
      const result = normalizeEventGroup(junk, { league: DK_LEAGUES.nfl });
      expect(result.matches).toEqual([]);
      expect(result.warnings.length).toBeGreaterThan(0);
    }
  });

  it('warns when a fixture has offers but no usable moneyline', () => {
    const payload = {
      eventGroup: {
        name: 'NFL',
        events: [{ eventId: 1, name: 'A at B', teamName1: 'A', teamName2: 'B', state: 'NOT_STARTED' }],
        offerCategories: [
          { name: 'Game Lines', offers: [{ eventId: 1, label: 'Game Total', outcomes: [{ label: 'Over', oddsDecimal: 1.9, line: 44 }] }] },
        ],
      },
    };
    const result = normalizeEventGroup(payload, { league: DK_LEAGUES.nfl });
    expect(result.matches).toEqual([]);
    expect(result.warnings.join(' ')).toMatch(/no usable moneyline/);
  });

  it('warns when both sides resolve to the same name', () => {
    const payload = {
      eventGroup: {
        name: 'NFL',
        events: [{ eventId: 1, name: 'Ducks', teamName1: 'Ducks', teamName2: 'Ducks', state: 'NOT_STARTED' }],
        offerCategories: [
          { name: 'Game Lines', offers: [[{ label: 'Moneyline', outcomes: [{ label: 'Ducks', oddsDecimal: 1.9 }, { label: 'Ducks', oddsDecimal: 1.9 }] }]] },
        ],
      },
    };
    const result = normalizeEventGroup(payload, { league: DK_LEAGUES.nfl });
    expect(result.matches).toEqual([]);
    expect(result.warnings.join(' ')).toMatch(/could not resolve both sides/);
  });
});
