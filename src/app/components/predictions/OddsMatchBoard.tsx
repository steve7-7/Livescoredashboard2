// Matches with odds — the pre-match price board on the predictions page.
//
// Picks and prices come from two independent providers: selections from the
// RapidAPI prediction aggregator (quota-bound, and periodically 429) and prices
// from the keyless ESPN board aggregator behind `/api/matches/odds`. Showing
// both means the page still lists real, dated fixtures with real prices when the
// prediction provider is out of quota — and every pick above has a market price
// it can be compared against.
//
// Everything here is feed-driven: a fixture renders only when the aggregator
// returned it with at least one market, so a quiet board shows an honest empty
// state instead of invented prices. Rows link to the Match Centre and carry a
// seed fixture in router state, so a match outside the live scoreboard window
// (tomorrow's kickoff, say) still opens with its teams, kickoff and prices.

import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { AlertCircle, ChevronRight, Loader2, RefreshCw, TrendingUp } from 'lucide-react';
import { Badge } from '../ui';
import { fetchOdds, formatOdds, type MatchOdds } from '@/app/services/matchOdds';
import type { EspnMatchOdds } from '@/app/services/espnOdds';
import { matchPath, type LiveMatch, type Sport } from '@/app/data/sportsData';
import { formatKickoffTime, formatMatchDay } from '@/app/services/matchTime';
import { formatLine, formatPoint } from '@/app/services/oddsFormat';

/** Total rows requested. The aggregator caps at 48; 18 keeps the board scannable. */
export const ODDS_BOARD_LIMIT = 18;
/** Boards scanned per league — today plus tomorrow, so the board survives midnight. */
export const ODDS_BOARD_DAYS = 2;
/** Fixtures kept per league, so one busy board cannot crowd out the rest. */
export const ODDS_BOARD_PER_LEAGUE = 3;
/**
 * "The aggregator answered but published no rows." The odds service reports
 * both of these as failures (see `fetchEspnOdds`): the mapper's own
 * `No usable ESPN odds rows`, and an HTTP 2xx whose payload had no fixtures.
 * Neither is an outage, so both render the empty state — transport errors,
 * timeouts and 5xx stay on the retry banner.
 */
const EMPTY_ANSWER = /no usable|^http 2\d\d$/i;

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
export function boardSport(row: MatchOdds): Sport {
  const value = (row as Partial<EspnMatchOdds>).sport;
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
function kickoffMs(row: MatchOdds): number {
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

function TeamLine({ name, logo }: { name: string; logo: string | null }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      {logo ? (
        <img
          decoding="async"
          src={logo}
          alt=""
          aria-hidden="true"
          loading="lazy"
          onError={(event) => {
            event.currentTarget.style.display = 'none';
          }}
          className="h-4 w-4 shrink-0 object-contain"
        />
      ) : (
        <span
          aria-hidden="true"
          className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-surface-raised text-[8px] font-bold text-text-tertiary"
        >
          {abbrOf(name).slice(0, 2)}
        </span>
      )}
      <span className="truncate text-sm font-medium text-foreground">{name}</span>
    </span>
  );
}

function OddsRow({ row }: { row: EspnMatchOdds }) {
  const routeId = row.eventId || row.id;
  const sport = boardSport(row);
  const twoWay = isTwoWaySport(sport);

  const boxes = [
    { label: '1', title: row.homeTeam, price: row.homeOdds },
    ...(row.drawOdds != null && !twoWay
      ? [{ label: 'X', title: 'Draw', price: row.drawOdds }]
      : []),
    { label: '2', title: row.awayTeam, price: row.awayOdds },
  ];
  const best = boxes.reduce<number | null>(
    (min, box) => (box.price == null ? min : min == null || box.price < min ? box.price : min),
    null,
  );

  // Point markets are the prices point-sport readers actually use; they are
  // only shown when the feed shipped the line.
  const spreadLine = row.spread?.line != null ? formatPoint(row.spread.line) : null;
  const totalLine = row.total?.line != null ? formatLine(row.total.line) : null;
  const pointLabel = [spreadLine ? `Spread ${spreadLine}` : null, totalLine ? `O/U ${totalLine}` : null]
    .filter(Boolean)
    .join(' · ');

  return (
    <Link
      to={matchPath(routeId)}
      state={{ selectedMatch: toMatchCentreSeed(row) }}
      aria-label={`View match centre for ${row.homeTeam} versus ${row.awayTeam}`}
      className="group flex items-center gap-3 px-3 py-3 transition-colors hover:bg-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent sm:gap-4 sm:px-4"
    >
      <span className="w-14 shrink-0 sm:w-[68px]">
        <span className="block text-[10px] font-semibold uppercase tracking-wider text-text-tertiary">
          {formatMatchDay(row.kickoffAt) ?? '—'}
        </span>
        <span className="block text-xs font-semibold tabular-nums text-foreground">
          {formatKickoffTime(row.kickoffAt) ?? 'TBD'}
        </span>
      </span>

      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <TeamLine name={row.homeTeam} logo={row.homeLogo} />
        <TeamLine name={row.awayTeam} logo={row.awayLogo} />
      </span>

      <span className="flex shrink-0 flex-col items-end gap-1">
        <span
          className="flex items-center gap-1"
          aria-label={`Odds: ${boxes
            .map((box) => `${box.label} ${box.price != null ? formatOdds(box.price) : 'unavailable'}`)
            .join(', ')}`}
        >
          {boxes.map((box) => (
            <span
              key={box.label}
              title={box.title}
              className={`flex w-11 flex-col items-center rounded border px-1 py-0.5 tabular-nums ${
                box.price != null && box.price === best
                  ? 'border-accent/50 bg-accent/10'
                  : 'border-border bg-surface'
              }`}
            >
              <span className="text-[9px] font-semibold uppercase text-text-tertiary">{box.label}</span>
              <span className="text-xs font-semibold text-foreground">{formatOdds(box.price)}</span>
            </span>
          ))}
        </span>
        {pointLabel && (
          <span className="text-[10px] tabular-nums text-text-tertiary">{pointLabel}</span>
        )}
      </span>

      <ChevronRight
        aria-hidden="true"
        className="hidden h-4 w-4 shrink-0 text-text-tertiary transition-transform group-hover:translate-x-0.5 group-hover:text-accent sm:block"
      />
    </Link>
  );
}

/**
 * The odds board itself. Self-contained: it fetches its own slate so a slow or
 * failed prediction feed never delays or suppresses the prices.
 */
export function OddsMatchBoard() {
  const [rows, setRows] = useState<EspnMatchOdds[]>([]);
  const [bookmaker, setBookmaker] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [sport, setSport] = useState<string>('all');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setFailed(false);
    void fetchOdds({
      limit: ODDS_BOARD_LIMIT,
      perLeague: ODDS_BOARD_PER_LEAGUE,
      days: ODDS_BOARD_DAYS,
      oddsType: 'prematch',
    })
      .then((res) => {
        if (!alive) return;
        if (res.success) {
          setRows(res.matches as EspnMatchOdds[]);
          setBookmaker(res.bookmaker || null);
          return;
        }
        // "Answered with nothing to show" is a quiet slate, not an outage —
        // keep the honest empty state instead of an error banner.
        if (EMPTY_ANSWER.test(res.error ?? '')) {
          setRows([]);
          return;
        }
        setRows([]);
        setFailed(true);
      })
      .catch(() => {
        if (!alive) return;
        setRows([]);
        setFailed(true);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [attempt]);

  const sports = useMemo(() => Array.from(new Set(rows.map(boardSport))), [rows]);
  // A sport filter can be left pointing at a board that no longer has rows
  // (a refresh dropped it) — fall back to "all" rather than an empty board.
  const activeSport = sport !== 'all' && !sports.includes(sport as Sport) ? 'all' : sport;
  const visible = useMemo(
    () => (activeSport === 'all' ? rows : rows.filter((row) => boardSport(row) === activeSport)),
    [rows, activeSport],
  );
  const groups = useMemo(() => groupByLeague(visible), [visible]);

  return (
    <section aria-labelledby="odds-board-heading" className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent/15 text-accent">
          <TrendingUp className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2
            id="odds-board-heading"
            className="font-display text-xl font-semibold uppercase tracking-wide text-foreground"
          >
            Matches with odds
          </h2>
          <p className="text-xs text-text-secondary">
            Upcoming fixtures with published pre-match prices. Open one for its Match Centre.
          </p>
        </div>
        {!loading && rows.length > 0 && (
          <Badge className="ml-auto border border-border bg-card text-text-secondary">
            {rows.length} {rows.length === 1 ? 'fixture' : 'fixtures'}
            {bookmaker ? ` · ${bookmaker}` : ''}
          </Badge>
        )}
        <button
          type="button"
          onClick={() => setAttempt((value) => value + 1)}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-xs font-semibold text-foreground hover:bg-surface-raised disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          {loading ? 'Loading…' : 'Refresh'}
        </button>
      </div>

      {sports.length > 1 && (
        <div className="flex flex-wrap items-center gap-2" aria-label="Filter odds by sport">
          {[{ key: 'all', label: 'All sports' }, ...sports.map((value) => ({ key: value, label: sportLabel(value) }))].map(
            (chip) => (
              <button
                key={chip.key}
                type="button"
                aria-pressed={activeSport === chip.key}
                onClick={() => setSport(chip.key)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  activeSport === chip.key
                    ? 'bg-accent text-background'
                    : 'border border-border bg-card text-foreground hover:bg-surface-raised'
                }`}
              >
                {chip.label}
              </button>
            ),
          )}
        </div>
      )}

      {loading && rows.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-border bg-card py-10 text-center">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-hidden="true" />
          <p className="text-sm text-text-secondary">Loading pre-match prices…</p>
        </div>
      ) : failed && rows.length === 0 ? (
        <div className="flex items-start gap-3 rounded-xl border border-premium/30 bg-premium/10 p-4 text-sm text-premium">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">Pre-match odds are temporarily unavailable.</p>
            <p className="text-premium/80">
              The odds feed did not answer. Refresh to try again — prices usually appear a few hours
              before kickoff.
            </p>
          </div>
        </div>
      ) : groups.length === 0 ? (
        <div className="rounded-xl border border-border bg-card p-6 text-center">
          <p className="font-semibold text-foreground">No pre-match prices available right now</p>
          <p className="mt-1 text-sm text-text-secondary">
            Prices are posted closer to kickoff. If this persists, the odds feed may be briefly
            unavailable — refresh to try again.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {groups.map((group) => (
            <div key={group.league}>
              <div className="mb-2 flex items-center gap-2 px-1">
                <h3 className="truncate text-sm font-bold text-foreground">{group.league}</h3>
                <span className="ml-auto shrink-0 text-xs text-text-tertiary">
                  {group.rows.length} {group.rows.length === 1 ? 'match' : 'matches'}
                </span>
              </div>
              <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
                {group.rows.map((row) => (
                  <OddsRow key={`${row.eventId || row.id}-${row.homeTeam}-${row.awayTeam}`} row={row} />
                ))}
              </div>
            </div>
          ))}
          <p className="text-[11px] leading-relaxed text-text-tertiary">
            Pre-match prices{bookmaker ? ` via ${bookmaker}` : ''} are informational only and may shift
            before kick-off. Must be 18+. Please gamble responsibly.
          </p>
        </div>
      )}
    </section>
  );
}

export default OddsMatchBoard;
