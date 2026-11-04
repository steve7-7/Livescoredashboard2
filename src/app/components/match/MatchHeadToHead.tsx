// Head-to-head, at the top of the match overview.
//
// The reference layout for a match page leads with three bands under the
// scoreline: the published win probability, the two sides' recent form with a
// stat duel, and the key players. This renders those three bands from data the
// page has already loaded — nothing here fetches, and nothing here guesses.
//
//   • Win probability ... the provider's model, or ESPN's Matchup Predictor /
//                         live win-probability series. The source is printed,
//                         because they are different claims. No model → no
//                         arcs, and a sentence saying so.
//   • Form + duel ....... the last five completed games each side's schedule
//                         returned. Every bar is arithmetic over those rows:
//                         goals scored, goals conceded, win rate. Nothing is
//                         extrapolated to a season the feed never gave us.
//   • Key players ....... the season-leading scorer ESPN published for each
//                         team, marked when they scored in this match. The
//                         reference card's invented RTG/PTR/ATC row is
//                         deliberately absent — there is no ratings feed.
//
// Reference card anatomy kept: meta row → three-cell scoreline → footer, and
// the duel rows use the two-segment bar from `MatchStatsPanel`.

import { BarChart3, History, Loader2, TrendingUp } from 'lucide-react';
import type { LiveMatch } from '@/app/data/sportsData';
import type { CentreSectionState, MatchProbability } from '@/app/hooks/useMatchCentreData';
import type { HeadToHeadResult, TeamFormGame } from '@/app/services/espnSchedule';

interface Props {
  match: LiveMatch;
  probability: MatchProbability | null;
  probabilityState: CentreSectionState;
  formHome: TeamFormGame[];
  formAway: TeamFormGame[];
  formState: CentreSectionState;
  /** Meeting record between the two sides, from the same schedule read. */
  h2h: HeadToHeadResult | null;
  /** Demo fixtures have no feed behind them — every band says so. */
  demo?: boolean;
}

/* ── Win probability ──────────────────────────────────────────────────────── */

/** The label the reader needs in order to know what the number claims. */
const SOURCE_LABEL: Record<MatchProbability['source'], string> = {
  provider: 'Stats provider model',
  predictor: 'ESPN Matchup Predictor',
  probabilities: 'ESPN win probability',
};

/**
 * One semicircular gauge.
 *
 * `pathLength={100}` makes the dash pattern read in percentage points, so the
 * arc length is the value itself — no circumference arithmetic to drift out of
 * sync with the radius, and no stroke maths in the test.
 */
function ArcGauge({ value, label, tone }: { value: number; label: string; tone: string }) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div className="flex min-w-0 flex-col items-center">
      <div className="relative w-full max-w-[9rem]">
        <svg viewBox="0 0 100 54" className="block w-full" aria-hidden="true" focusable="false">
          <path
            d="M 6 50 A 44 44 0 0 1 94 50"
            fill="none"
            strokeWidth="8"
            strokeLinecap="round"
            pathLength={100}
            className="stroke-white/10"
          />
          <path
            d="M 6 50 A 44 44 0 0 1 94 50"
            fill="none"
            strokeWidth="8"
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray={`${clamped} 100`}
            className={tone}
          />
        </svg>
        <p className="pointer-events-none absolute inset-x-0 bottom-1 text-center font-mono text-2xl font-black tabular-nums text-foreground sm:text-3xl">
          {Math.round(clamped)}%
        </p>
      </div>
      <p className="mt-1 truncate text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
        {label}
      </p>
    </div>
  );
}

function WinProbability({
  probability,
  state,
  match,
  demo,
}: {
  probability: MatchProbability | null;
  state: CentreSectionState;
  match: LiveMatch;
  demo: boolean;
}) {
  const total = probability
    ? probability.home + (probability.draw ?? 0) + probability.away
    : 0;
  // Percentages, normalized to 100 — the payloads round independently.
  const scale = (value: number) => (total > 0 ? (value / total) * 100 : 0);

  return (
    <section aria-label="Win probability" className="rounded-xl border border-border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-muted-foreground">
          <TrendingUp className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
          Win probability
        </h3>
        {probability && (
          <p className="text-[10px] text-muted-foreground">
            {SOURCE_LABEL[probability.source]}
            {probability.model ? ` · ${probability.model}` : ''}
          </p>
        )}
      </div>

      {probability && total > 0 ? (
        <>
          <div
            className={`mt-3 grid items-end gap-1 sm:gap-3 ${probability.draw != null ? 'grid-cols-3' : 'grid-cols-2'}`}
            role="img"
            aria-label={`Win probability: ${match.homeTeam} ${Math.round(scale(probability.home))} percent${probability.draw != null ? `, draw ${Math.round(scale(probability.draw))} percent` : ''}, ${match.awayTeam} ${Math.round(scale(probability.away))} percent`}
          >
            <ArcGauge value={scale(probability.home)} label="Home" tone="stroke-accent" />
            {/* A two-way market has no draw at all — the panel is two arcs
                wide, never three with a hole where a number should be. */}
            {probability.draw != null && (
              <ArcGauge value={scale(probability.draw)} label="Draw" tone="stroke-slate-400" />
            )}
            <ArcGauge value={scale(probability.away)} label="Away" tone="stroke-accent-success" />
          </div>
          <p className="mt-3 text-center text-[10px] text-muted-foreground">
            {match.homeTeam} · {match.awayTeam} — estimates, not results
          </p>
        </>
      ) : state === 'loading' && !demo ? (
        <p role="status" className="mt-3 flex items-center justify-center gap-2 py-6 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" aria-hidden="true" />
          Loading win probability…
        </p>
      ) : (
        <p className="mt-3 py-4 text-center text-xs text-muted-foreground">
          {demo
            ? 'Win probability is not available for demo fixtures.'
            : 'No win-probability model is published for this fixture. The books and ESPN both skip some competitions.'}
        </p>
      )}
    </section>
  );
}

/* ── Form + the stat duel ─────────────────────────────────────────────────── */

const PILL_CLASS: Record<TeamFormGame['result'], string> = {
  W: 'bg-emerald-500/20 text-emerald-300',
  D: 'bg-slate-500/20 text-slate-300',
  L: 'bg-red-500/20 text-red-300',
};

const RESULT_WORD: Record<TeamFormGame['result'], string> = { W: 'win', D: 'draw', L: 'loss' };

/** Last-five pills, newest first — the order the schedule arrives in. */
function FormPills({ games, team }: { games: TeamFormGame[]; team: string }) {
  if (games.length === 0) {
    return <span className="text-[10px] text-muted-foreground">No results</span>;
  }
  return (
    <ul className="flex shrink-0 gap-1" aria-label={`${team} recent form`}>
      {games.map((game, index) => (
        <li
          key={game.id || `${game.opponent}-${index}`}
          className={`flex h-5 w-5 items-center justify-center rounded text-[10px] font-black ${PILL_CLASS[game.result]}`}
          title={`${RESULT_WORD[game.result]} vs ${game.opponent}`}
        >
          <span aria-hidden="true">{game.result}</span>
          <span className="sr-only">{`${RESULT_WORD[game.result]} against ${game.opponent}`}</span>
        </li>
      ))}
    </ul>
  );
}

interface DuelMetric {
  label: string;
  home: number;
  away: number;
  format: (value: number) => string;
}

/**
 * Every duel number is arithmetic over the same games the pills show.
 *
 * `goalsFor`/`goalsAgainst` are just "points scored" and "points conceded" in
 * the schedule payload — calling a basketball figure a goal would be wrong on
 * a page that serves every sport, so the label follows the sport.
 */
function duelMetrics(home: TeamFormGame[], away: TeamFormGame[], sport: LiveMatch['sport']): DuelMetric[] {
  if (home.length === 0 || away.length === 0) return [];
  const per = (games: TeamFormGame[], pick: (g: TeamFormGame) => number) =>
    games.reduce((n, g) => n + pick(g), 0) / games.length;
  const unit = sport === 'soccer' ? 'Goals' : 'Points';
  const against = sport === 'soccer' ? 'Conceded per match' : 'Allowed per match';
  return [
    {
      label: `${unit} per match`,
      home: per(home, (g) => g.goalsFor),
      away: per(away, (g) => g.goalsFor),
      format: (v) => v.toFixed(1),
    },
    {
      label: against,
      home: per(home, (g) => g.goalsAgainst),
      away: per(away, (g) => g.goalsAgainst),
      format: (v) => v.toFixed(1),
    },
    {
      label: 'Win rate',
      home: per(home, (g) => (g.result === 'W' ? 100 : 0)),
      away: per(away, (g) => (g.result === 'W' ? 100 : 0)),
      format: (v) => `${Math.round(v)}%`,
    },
  ];
}

function DuelRow({ metric }: { metric: DuelMetric }) {
  const total = metric.home + metric.away;
  const homeWidth = total > 0 ? (metric.home / total) * 100 : 50;
  return (
    <div className="py-1.5">
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-baseline gap-2 text-sm">
        <span className="font-mono font-bold tabular-nums text-foreground">{metric.format(metric.home)}</span>
        <span className="text-center text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
          {metric.label}
        </span>
        <span className="text-right font-mono font-bold tabular-nums text-foreground">{metric.format(metric.away)}</span>
      </div>
      <div
        className="mt-1 flex h-1.5 overflow-hidden rounded-full bg-white/5"
        role="img"
        aria-label={`${metric.label}: home ${metric.format(metric.home)}, away ${metric.format(metric.away)}`}
      >
        <div className="h-full bg-accent" style={{ width: `${homeWidth}%` }} />
        <div className="h-full bg-accent-success" style={{ width: `${100 - homeWidth}%` }} />
      </div>
    </div>
  );
}

function FormDuel({
  match,
  formHome,
  formAway,
  formState,
  demo,
}: Pick<Props, 'match' | 'formHome' | 'formAway' | 'formState' | 'demo'>) {
  const metrics = duelMetrics(formHome, formAway, match.sport);
  const sample = Math.min(formHome.length, formAway.length);
  const hasForm = formHome.length > 0 || formAway.length > 0;

  return (
    <section aria-label="Recent form comparison" className="rounded-xl border border-border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-muted-foreground">
          <BarChart3 className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
          Recent form
        </h3>
        {sample > 0 && (
          <p className="text-[10px] text-muted-foreground">Last {sample} completed matches · ESPN</p>
        )}
      </div>

      {formState === 'loading' || formState === 'idle' ? (
        <p role="status" className="mt-3 flex items-center justify-center gap-2 py-6 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" aria-hidden="true" />
          Loading recent results…
        </p>
      ) : !hasForm ? (
        <p className="mt-3 py-4 text-center text-xs text-muted-foreground">
          {demo
            ? 'Recent results are not available for demo fixtures.'
            : 'ESPN has no completed matches for these teams in this competition.'}
        </p>
      ) : (
        <>
          {/* One line per team. A five-pill run plus both abbreviations does
              not fit a 360px screen, and shrinking the pills would cost the
              legibility they exist for — so the run sits beside its own team
              instead of in a race across the card. */}
          <div className="mt-3 space-y-1.5">
            {[
              { abbr: match.homeAbbr, team: match.homeTeam, games: formHome },
              { abbr: match.awayAbbr, team: match.awayTeam, games: formAway },
            ].map((side) => (
              <div key={side.team} className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate text-[11px] font-bold uppercase tracking-wide text-foreground">
                  {side.abbr}
                </span>
                <FormPills games={side.games} team={side.team} />
              </div>
            ))}
          </div>

          {metrics.length > 0 ? (
            <div className="mt-3 divide-y divide-border/60 border-t border-border/60 pt-1">
              {metrics.map((metric) => (
                <DuelRow key={metric.label} metric={metric} />
              ))}
            </div>
          ) : (
            <p className="mt-3 text-center text-[11px] text-muted-foreground">
              A head-to-head average needs results from both sides — only one team has a
              published history, so no comparison is drawn.
            </p>
          )}
        </>
      )}
    </section>
  );
}

/* ── Head-to-head record ──────────────────────────────────────────────────── */

/**
 * The meeting record between the two sides.
 *
 * The season scoring leaders the reference card shows on this side of the page
 * are already published further down the same Overview ("Team top scorers"),
 * so repeating them here as cards would be two answers to one question. The
 * record itself is the one thing the Overview does not otherwise carry, and it
 * is what the page is named after.
 */
function HeadToHeadRecord({
  match,
  h2h,
  formState,
  demo,
}: Pick<Props, 'match' | 'h2h' | 'formState' | 'demo'>) {
  const meetings = h2h?.games ?? [];
  const loading = formState === 'loading' || formState === 'idle';

  const sides = [
    { key: 'home', abbr: match.homeAbbr, team: match.homeTeam, wins: h2h?.homeWins ?? 0 },
    { key: 'draw', abbr: 'Draws', team: 'Draws', wins: h2h?.draws ?? 0 },
    { key: 'away', abbr: match.awayAbbr, team: match.awayTeam, wins: h2h?.awayWins ?? 0 },
  ];

  return (
    <section aria-label="Head-to-head record" className="rounded-xl border border-border bg-card p-3">
      <h3 className="flex items-center gap-2 px-1 text-xs font-bold uppercase tracking-widest text-muted-foreground">
        <History className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
        Head-to-head
      </h3>

      {loading && !demo ? (
        <p role="status" className="mt-2 flex items-center justify-center gap-2 py-6 text-[11px] text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" aria-hidden="true" />
          Loading record…
        </p>
      ) : meetings.length === 0 ? (
        <p className="mt-2 px-1 py-3 text-[11px] text-muted-foreground">
          {demo
            ? 'The meeting record is not available for demo fixtures.'
            : 'ESPN has no completed meetings between these sides on file.'}
        </p>
      ) : (
        <>
          <ul className="mt-2 space-y-1">
            {sides.map((side) => (
              <li
                key={side.key}
                className="flex items-center justify-between gap-2 rounded-lg bg-surface px-2.5 py-2"
                aria-label={`${side.team}: ${side.wins} ${side.key === 'draw'
                  ? (side.wins === 1 ? 'draw' : 'draws')
                  : (side.wins === 1 ? 'win' : 'wins')}`}
              >
                <span className="min-w-0 truncate text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {side.abbr}
                </span>
                <span className="font-mono text-lg font-black tabular-nums text-foreground">{side.wins}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 px-1 text-[10px] text-muted-foreground">
            Last {meetings.length} meetings · ESPN
          </p>
        </>
      )}
    </section>
  );
}

/* ── The band as a whole ──────────────────────────────────────────────────── */

export function MatchHeadToHead({
  match,
  probability,
  probabilityState,
  formHome,
  formAway,
  formState,
  h2h,
  demo = false,
}: Props) {
  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <WinProbability probability={probability} state={probabilityState} match={match} demo={demo} />
        <FormDuel
          match={match}
          formHome={formHome}
          formAway={formAway}
          formState={formState}
          demo={demo}
        />
      </div>
      <HeadToHeadRecord match={match} h2h={h2h} formState={formState} demo={demo} />
    </div>
  );
}

export default MatchHeadToHead;
