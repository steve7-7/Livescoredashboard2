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
// state instead of invented prices. Cards link to the Match Centre and carry a
// seed fixture in router state, so a match outside the live scoreboard window
// (tomorrow's kickoff, say) still opens with its teams, kickoff and prices.

import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, RefreshCw, TrendingUp } from 'lucide-react';
import { Badge } from '../ui';
import { fetchOdds } from '@/app/services/matchOdds';
import type { EspnMatchOdds } from '@/app/services/espnOdds';
import type { Sport } from '@/app/data/sportsData';
import { OddsCard } from './OddsCard';
import { OddsCardSkeleton } from './OddsCardSkeleton';
import { boardSport, groupByLeague, sportLabel } from './oddsBoard';

// The pure helpers used to live here. They moved to `./oddsBoard` so the cards
// and the comparison dialog can share them, and are re-exported to keep the
// board's public surface — and its tests — unchanged.
export {
  abbrOf,
  boardSport,
  groupByLeague,
  isTwoWaySport,
  matchPath,
  pointMarketLabel,
  priceBoxes,
  shortestPrice,
  sportLabel,
  toMatchCentreSeed,
} from './oddsBoard';
export type { EspnMatchOdds, OddsLeagueGroup, PriceBox } from './oddsBoard';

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
        <div className="space-y-3" aria-busy="true" aria-live="polite">
          <p className="sr-only">Loading pre-match prices…</p>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }).map((_, index) => (
              <OddsCardSkeleton key={index} />
            ))}
          </div>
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
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {group.rows.map((row) => (
                  <OddsCard key={`${row.eventId || row.id}-${row.homeTeam}-${row.awayTeam}`} row={row} />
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
