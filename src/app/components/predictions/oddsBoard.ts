// Pure helpers behind the matches-with-odds board.
//
// Split out of the board component so the cards, the comparison dialog and the
// board itself can share them without importing each other — and so each one
// stays testable without mounting anything.

import { formatOdds } from '../../utils/formatOdds';
import { formatKickoffTime } from '../../services/matchTime';
import { formatLine, formatPoint } from '../../services/oddsFormat';
import { matchPath, type LiveMatch, type Sport } from '../../data/sportsData';
import type { EspnMatchOdds } from '../../services/espnOdds';

export type { EspnMatchOdds };
export { matchPath };

const SPORT_LABELS: Record<string, string> = {
  soccer: 'Soccer',
  basketball: 'Basketball',
  football: 'American football',
  baseball: 'Baseball',
  hockey: 'Hockey',
  tennis: 'Tennis',
  mma: 'MMA',
  motorsport: 'Motorsport',
  golf: 'Golf',
};

const KNOWN_SPORTS = new Set<Sport>([
  'football',
  'basketball',
  'soccer',
  'baseball',
  'tennis',
  'hockey',
  'golf',
  'mma',
  'motorsport',
]);

/** The app `Sport` a ledger row belongs to, defaulting to soccer for unknown slugs. */
export function boardSport(row: { sport?: string | null }): Sport {
  const value = row.sport;
  return value && KNOWN_SPORTS.has(value as Sport) ? (value as Sport) : 'soccer';
}

export function sportLabel(sport: string): string {
  return SPORT_LABELS[sport] ?? sport.charAt(0).toUpperCase() + sport.slice(1);
}

/**
 * Two-way markets: a level result is impossible, so a draw box reaching the row
 * from a three-way feed would be a lie (mirrors the sport-page list rows).
 */
export function isTwoWaySport(sport: string): boolean {
  return (
    sport === 'basketball' ||
    sport === 'baseball' ||
    sport === 'tennis' ||
    sport === 'mma' ||
    sport === 'motorsport'
  );
}

/** Kickoff instant for sorting; rows without one go last. */
export function kickoffMs(row: EspnMatchOdds): number {
  const parsed = row.kickoffAt ? Date.parse(row.kickoffAt) : NaN;
  return Number.isFinite(parsed) ? parsed : Number.MAX_SAFE_INTEGER;
}

export interface OddsLeagueGroup {
  league: string;
  rows: EspnMatchOdds[];
}

/**
 * Group rows by competition, soonest fixture first. Groups themselves follow
 * their earliest kickoff, so the board reads chronologically across leagues
 * while each league's fixtures stay together.
 */
export function groupByLeague(rows: EspnMatchOdds[]): OddsLeagueGroup[] {
  const groups = new Map<string, EspnMatchOdds[]>();
  for (const row of [...rows].sort((a, b) => kickoffMs(a) - kickoffMs(b))) {
    const key = row.league || 'Other';
    const bucket = groups.get(key);
    if (bucket) bucket.push(row);
    else groups.set(key, [row]);
  }
  return Array.from(groups, ([league, leagueRows]) => ({ league, rows: leagueRows }));
}

/**
 * One form letter → what it means. ESPN publishes `W` / `D` / `L`; anything
 * else reaching this point was already filtered upstream, so the fallback is
 * unreachable in practice and returns the letter itself rather than a guess.
 */
export function formLetterLabel(letter: string): string {
  if (letter === 'W') return 'Win';
  if (letter === 'L') return 'Loss';
  if (letter === 'D') return 'Draw';
  return letter;
}

/** "2W 1D 2L" for a form strip; empty string when there is no form. */
export function formTally(form: string[]): string {
  if (!form.length) return '';
  const count = (letter: string) => form.filter((entry) => entry === letter).length;
  const parts = [
    count('W') ? `${count('W')}W` : null,
    count('D') ? `${count('D')}D` : null,
    count('L') ? `${count('L')}L` : null,
  ].filter(Boolean);
  return parts.join(' ');
}

/** Three-letter cap-style abbreviation derived from the team name. */
export function abbrOf(name: string): string {
  const words = name.replace(/[^A-Za-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
  if (words.length === 0) return name.slice(0, 3).toUpperCase();
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words.slice(0, 3).map((word) => word[0]).join('').toUpperCase();
}

/**
 * Match Centre seed for a ledger row.
 *
 * The page resolves `/match/:id` against the live scoreboard first; when the
 * fixture sits outside that window it falls back to this seed. Ids follow the
 * scoreboard convention (the ESPN event id as the match id) so both paths agree.
 */
export function toMatchCentreSeed(row: EspnMatchOdds): LiveMatch {
  const routeId = row.eventId || row.id;
  const numeric = Number(routeId);
  const hasMoneyline = row.homeOdds != null && row.awayOdds != null;
  const triple = hasMoneyline
    ? {
        home: formatOdds(row.homeOdds),
        ...(row.drawOdds != null ? { draw: formatOdds(row.drawOdds) } : {}),
        away: formatOdds(row.awayOdds),
      }
    : undefined;

  return {
    id: Number.isFinite(numeric) ? numeric : 0,
    sport: boardSport(row),
    league: row.league,
    homeTeam: row.homeTeam,
    awayTeam: row.awayTeam,
    homeScore: 0,
    awayScore: 0,
    time: formatKickoffTime(row.kickoffAt) ?? '',
    status: 'scheduled',
    kickoffAt: row.kickoffAt,
    venue: row.venue ?? undefined,
    // Same neutral palette the Match Centre uses when a provider ships no
    // team colours — never a guessed club colour.
    homeColor: '#f59e0b',
    awayColor: '#60a5fa',
    homeAbbr: abbrOf(row.homeTeam),
    awayAbbr: abbrOf(row.awayTeam),
    homeLogo: row.homeLogo ?? undefined,
    awayLogo: row.awayLogo ?? undefined,
    espnEventId: row.eventId || undefined,
    espnLeagueSlug: row.leaguePath || undefined,
    odds: triple,
  };
}

/** One price box on the card: market label, fixtures it belongs to, price. */
export interface PriceBox {
  key: '1' | 'X' | '2';
  title: string;
  price: number | null;
}

export function priceBoxes(row: EspnMatchOdds): PriceBox[] {
  const twoWay = isTwoWaySport(boardSport(row));
  return [
    { key: '1', title: row.homeTeam, price: row.homeOdds },
    ...(row.drawOdds != null && !twoWay
      ? [{ key: 'X' as const, title: 'Draw', price: row.drawOdds }]
      : []),
    { key: '2', title: row.awayTeam, price: row.awayOdds },
  ];
}

/** Shortest price on the board, used to highlight the value side. */
export function shortestPrice(boxes: Array<{ price: number | null }>): number | null {
  return boxes.reduce<number | null>(
    (min, box) => (box.price == null ? min : min == null || box.price < min ? box.price : min),
    null,
  );
}

/** "Spread -5.5 · O/U 224.5" — point markets, only when the feed shipped them. */
export function pointMarketLabel(row: EspnMatchOdds): string | null {
  const spreadLine = row.spread?.line != null ? formatPoint(row.spread.line) : null;
  const totalLine = row.total?.line != null ? formatLine(row.total.line) : null;
  const label = [spreadLine ? `Spread ${spreadLine}` : null, totalLine ? `O/U ${totalLine}` : null]
    .filter(Boolean)
    .join(' · ');
  return label || null;
}

/** Market label a price box maps to in the comparison maths. */
export function sideForBox(key: PriceBox['key']): 'home' | 'draw' | 'away' {
  return key === '1' ? 'home' : key === 'X' ? 'draw' : 'away';
}
