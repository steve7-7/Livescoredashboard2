import { useEffect, useState } from 'react';
import { Card } from './ui/card';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { TrendingUp, Loader2, AlertCircle, RefreshCw } from 'lucide-react';
import {
  favouriteLabel,
  fetchOdds,
  formatOdds,
  impliedProbability,
  type MatchOdds,
  type OddsPointMarkets,
  type OddsResponse,
} from '@/app/services/matchOdds';
import { fuzzyFindOdds } from '@/app/services/teamMatch';
import type { EspnMatchOdds } from '@/app/services/espnOdds';
import { formatPoint, formatLine } from '@/app/services/oddsFormat';
import { marketVig, priceMove } from '@/app/utils/oddsValue';

interface OddsPanelProps {
  /** If provided, filters the odds feed to this exact match. */
  matchId?: string | number;
  /** Home team name — soft fuzzy fallback if the upstream ignores matchId. */
  homeTeam?: string;
  awayTeam?: string;
  /** App `Sport` value — narrows the odds slate to one request. */
  sport?: string;
  /** Title override */
  title?: string;
  /** Max odds cards to show (default: 1 when matchId set, else 5). */
  limit?: number;
}

function fuzzyFind(matches: MatchOdds[], homeTeam?: string, awayTeam?: string): MatchOdds | null {
  if (!homeTeam && !awayTeam) return matches[0] ?? null;
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, ' ').replace(/\s+/g, ' ').trim();
  const home = homeTeam ? norm(homeTeam) : '';
  const away = awayTeam ? norm(awayTeam) : '';
  let best: { m: MatchOdds; score: number } | null = null;
  for (const m of matches) {
    const mh = norm(m.homeTeam);
    const ma = norm(m.awayTeam);
    let score = 0;
    if (home && (mh.includes(home) || home.includes(mh) || mh.startsWith(home.slice(0, 4)))) score += 1;
    if (away && (ma.includes(away) || away.includes(ma) || ma.startsWith(away.slice(0, 4)))) score += 1;
    if (score >= 2 || (!away && score === 1) || (!home && score === 1)) {
      if (!best || score > best.score) best = { m, score };
    }
  }
  return best ? best.m : null;
}

/**
 * Locate this fixture in the odds slate.
 *
 * The feed carries its own event ids, so an app `matchId` usually does not
 * match — the join has to be by team name. `fuzzyFindOdds` runs first because
 * it handles abbreviated spellings ("WAS Wizards" ↔ "Washington Wizards")
 * and refuses to guess when two fixtures could match; the substring heuristic
 * stays as the looser last resort.
 */
function findMatch(matches: MatchOdds[], matchId?: string | number, homeTeam?: string, awayTeam?: string): MatchOdds | null {
  if (matchId != null) {
    const exact = matches.find((m) => String(m.id) === String(matchId));
    if (exact) return exact;
  }
  if (homeTeam && awayTeam) {
    const strict = fuzzyFindOdds(matches, homeTeam, awayTeam);
    if (strict) return strict;
  }
  return matchId != null || homeTeam || awayTeam ? fuzzyFind(matches, homeTeam, awayTeam) : null;
}

/**
 * Narrow a row to its point-market detail, when the feed shipped any.
 * See `OddsPointMarkets`; rows without spread/total/american detail simply
 * render the moneyline grid.
 */
function asPointMarkets(match: MatchOdds): OddsPointMarkets | null {
  const candidate = match as Partial<OddsPointMarkets>;
  return candidate.spread || candidate.total || candidate.american
    ? (candidate as OddsPointMarkets)
    : null;
}

export function OddsPanel({ matchId, homeTeam, awayTeam, sport, title, limit }: OddsPanelProps) {
  const [resp, setResp] = useState<OddsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    const result = await fetchOdds({
      limit: limit ?? (matchId ? 20 : 5),
      oddsType: 'prematch',
      sport,
    });
    setResp(result);
    setError(result.success ? null : result.error ?? 'Odds unavailable');
    setLoading(false);
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId, homeTeam, awayTeam, sport]);

  const visible: MatchOdds[] = (() => {
    if (!resp?.success) return [];
    if (matchId || homeTeam || awayTeam) {
      const found = findMatch(resp.matches, matchId, homeTeam, awayTeam);
      return found ? [found] : [];
    }
    return resp.matches.slice(0, limit ?? 5);
  })();

  return (
    <Card className="bg-slate-900/60 backdrop-blur-sm border-slate-800/50 shadow-xl">
      <div className="p-4 sm:p-6 lg:p-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <div className="h-1 w-6 rounded-full bg-accent" />
            <h3 className="break-words text-lg font-black uppercase tracking-tight text-white sm:text-2xl">
              {title ?? 'Betting Odds'}
            </h3>
            {resp?.bookmaker && (
              <Badge className="bg-slate-800 text-slate-200 ring-1 ring-white/10">
                {resp.bookmaker}
              </Badge>
            )}
          </div>
          <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
            <Button
              variant="outline"
              size="sm"
              onClick={() => load()}
              disabled={loading}
              className="min-h-11 border-border text-gray-200 hover:bg-surface-raised"
            >
              <RefreshCw className={`mr-2 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          </div>
        </div>

        {loading && (
          <div className="flex flex-col items-center justify-center py-12 gap-3 text-white">
            <Loader2 className="h-8 w-8 animate-spin text-accent" />
            <p className="text-sm">Loading odds…</p>
          </div>
        )}

        {!loading && error && (
          <div className="flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">Odds are temporarily unavailable.</p>
              <p className="text-amber-200/80">
                {error}. Pre-match odds usually appear a few hours before kickoff.
              </p>
            </div>
          </div>
        )}

        {!loading && !error && visible.length === 0 && (
          <div className="flex flex-col items-center justify-center py-12 gap-3 text-white">
            <TrendingUp className="h-8 w-8" />
            <p className="text-sm">No odds are posted for this match yet.</p>
          </div>
        )}

        {!loading && !error && visible.length > 0 && (
          <div className="space-y-4">
            {visible.map((m) => (
              <OddsRow key={`${m.id}-${m.homeTeam}-${m.awayTeam}`} match={m} />
            ))}
            <p className="pt-2 text-[11px] leading-relaxed text-white">
              Odds are for informational purposes only and may shift before kick-off. Must be 18+.
              Please gamble responsibly.
            </p>
          </div>
        )}
      </div>
    </Card>
  );
}

/**
 * Line movement, read from the opening snapshot and nothing else.
 *
 * "Line opened 3.5 → now 2.5" is a fact the book published; when no opening
 * line was published this returns null rather than inventing a direction. The
 * over-price drift is appended only when the two decimals actually differ, so
 * rounding noise never becomes a caption.
 */
function totalMovement(total: NonNullable<OddsPointMarkets['total']>): string | null {
  const parts: string[] = [];
  if (total.openLine != null && total.line != null && Math.abs(total.openLine - total.line) >= 0.01) {
    parts.push(`Line opened ${formatLine(total.openLine)} → now ${formatLine(total.line)}`);
  }
  const drift = priceMove(total.openOverOdds, total.overOdds);
  if (drift && drift.direction !== 'flat' && total.openOverOdds != null && total.overOdds != null) {
    parts.push(`Over ${total.openOverOdds.toFixed(2)} → ${total.overOdds.toFixed(2)}`);
  }
  return parts.length ? parts.join(' · ') : null;
}

function OddsRow({ match }: { match: MatchOdds }) {
  const fav = favouriteLabel(match);
  const homeP = impliedProbability(match.homeOdds);
  const drawP = impliedProbability(match.drawOdds);
  const awayP = impliedProbability(match.awayOdds);
  const detail = asPointMarkets(match);
  // No-vig chances: the prices above with the book's margin divided out.
  const vig = marketVig({ home: match.homeOdds, draw: match.drawOdds, away: match.awayOdds });
  const total = detail?.total ?? null;
  const totalVig = total ? marketVig({ home: total.overOdds, draw: null, away: total.underOdds }) : null;
  const totalNote = total ? totalMovement(total) : null;
  // Flag-only freemium marker from the ESPN feed: shown, never enforced here.
  const isPremium = (match as Partial<EspnMatchOdds>).isPremium === true;

  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm font-bold text-white">
            {match.homeTeam} <span className="text-white">vs</span> {match.awayTeam}
          </div>
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-white">
            <span className="truncate">{match.league}</span>
            {isPremium && (
              <Badge className="bg-amber-400/15 text-amber-300 ring-1 ring-amber-400/30">
                Premium
              </Badge>
            )}
          </div>
        </div>
        {fav && (
          <Badge className="bg-accent/15 text-accent ring-1 ring-accent/30">
            Favourite: {fav === 'home' ? match.homeTeam : fav === 'away' ? match.awayTeam : 'Draw'}
          </Badge>
        )}
      </div>

      <div className={`grid min-w-0 gap-2 ${match.drawOdds != null ? 'grid-cols-3' : 'grid-cols-2'}`}>
        <OddsButton label="Home" teamName={match.homeTeam} odds={match.homeOdds} pct={homeP} active={fav === 'home'} american={detail?.american?.home} />
        {match.drawOdds != null && <OddsButton label="Draw" teamName="Draw" odds={match.drawOdds} pct={drawP} active={fav === 'draw'} american={detail?.american?.draw} />}
        <OddsButton label="Away" teamName={match.awayTeam} odds={match.awayOdds} pct={awayP} active={fav === 'away'} american={detail?.american?.away} />
      </div>

      {/* The prices above each carry the bookmaker's margin. This row divides
          it back out, so the three chances are comparable with each other and
          with another book — arithmetic on published prices, never a forecast. */}
      {vig && (
        <div
          className="mt-2 rounded-lg border border-white/5 bg-white/5 px-2.5 py-2"
          title="These are the same prices with the bookmaker's margin removed — a renormalisation of what this book published, not a prediction."
        >
          <div className="flex flex-wrap items-baseline justify-between gap-x-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-accent">Fair chance · no vig</span>
            <span className="text-[10px] font-semibold tabular-nums text-white/60">
              Book margin {vig.overround.toFixed(1)}%
            </span>
          </div>
          <div className={`mt-1 grid gap-2 text-center ${match.drawOdds != null ? 'grid-cols-3' : 'grid-cols-2'}`}>
            <FairCell label="1" name="Home" value={vig.implied.home} />
            {match.drawOdds != null && <FairCell label="X" name="Draw" value={vig.implied.draw} />}
            <FairCell label="2" name="Away" value={vig.implied.away} />
          </div>
        </div>
      )}

      {/* Spread and totals only exist when the feed carries point markets;
          the three-way grid above renders regardless. */}
      {detail && (detail.spread || detail.total) && (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {detail.spread && (
            <MarketStrip
              label="Spread"
              home={`${detail.spread.line != null ? formatPoint(detail.spread.line) : ''}`}
              homeOdds={detail.spread.homeOdds}
              away={`${detail.spread.line != null ? formatPoint(-detail.spread.line) : ''}`}
              awayOdds={detail.spread.awayOdds}
              homeName={match.homeTeam}
              awayName={match.awayTeam}
            />
          )}
          {detail.total && (
            <MarketStrip
              label="Total"
              home={detail.total.line != null ? `O ${formatLine(detail.total.line)}` : 'Over'}
              homeOdds={detail.total.overOdds}
              away={detail.total.line != null ? `U ${formatLine(detail.total.line)}` : 'Under'}
              awayOdds={detail.total.underOdds}
              homeName="Over"
              awayName="Under"
              fair={totalVig ? { home: totalVig.implied.home, away: totalVig.implied.away } : null}
              note={totalNote}
            />
          )}
        </div>
      )}
    </div>
  );
}

// Market line labels live in one place: the match-list rows render the same
// spread/over-under markets, and the two must never disagree.

function MarketStrip({
  label,
  home,
  homeOdds,
  away,
  awayOdds,
  homeName,
  awayName,
  fair,
  note,
}: {
  label: string;
  home: string;
  homeOdds: number | null;
  away: string;
  awayOdds: number | null;
  homeName: string;
  awayName: string;
  /** No-vig chances for the two sides, when both are priced. */
  fair?: { home: number | null; away: number | null } | null;
  /** Line/price movement the feed published, e.g. "Line opened 3.5 → now 2.5". */
  note?: string | null;
}) {
  return (
    <div className="rounded-lg border border-white/5 bg-white/5 p-2.5">
      <div className="text-[10px] font-bold uppercase tracking-wider text-white/60">{label}</div>
      <div className="mt-1.5 grid grid-cols-2 gap-2">
        <div className="text-center">
          <div className="truncate text-[10px] text-white/70" title={homeName}>{home || homeName}</div>
          <div className="text-sm font-black tabular-nums text-white">{formatOdds(homeOdds)}</div>
          {fair?.home != null && (
            <div className="text-[10px] font-semibold tabular-nums text-white/60">{fair.home.toFixed(1)}% fair</div>
          )}
        </div>
        <div className="text-center">
          <div className="truncate text-[10px] text-white/70" title={awayName}>{away || awayName}</div>
          <div className="text-sm font-black tabular-nums text-white">{formatOdds(awayOdds)}</div>
          {fair?.away != null && (
            <div className="text-[10px] font-semibold tabular-nums text-white/60">{fair.away.toFixed(1)}% fair</div>
          )}
        </div>
      </div>
      {note && <p className="mt-1.5 text-center text-[10px] leading-snug text-white/50">{note}</p>}
    </div>
  );
}

/** One no-vig chance. The label is the market's own shorthand, not a pick. */
function FairCell({ label, name, value }: { label: string; name: string; value: number | null }) {
  return (
    <div className="min-w-0" title={`${name} — price with the margin removed`}>
      <div className="text-[10px] font-bold uppercase tracking-wider text-white/60">{label}</div>
      <div className="text-sm font-black tabular-nums text-white">{value != null ? `${value.toFixed(1)}%` : '—'}</div>
    </div>
  );
}

function OddsButton({
  label,
  teamName,
  odds,
  pct,
  active,
  american,
}: {
  label: string;
  teamName: string;
  odds: number | null;
  pct: number | null;
  active: boolean;
  /** American-format price shown under the decimal one, when the feed has it. */
  american?: string | null;
}) {
  return (
    <div
      className={`min-w-0 rounded-lg border p-2 text-center transition sm:p-3 ${
        active
          ? 'border-accent/40 bg-accent/10'
          : 'border-white/5 bg-white/5'
      }`}
    >
      <div className="truncate text-[11px] font-semibold uppercase tracking-wider text-white">
        {label}
      </div>
      <div className="mt-0.5 truncate text-[11px] text-white" title={teamName}>
        {label === 'Draw' ? 'X' : teamName}
      </div>
      <div className="mt-1 text-xl font-black text-white tabular-nums">{formatOdds(odds)}</div>
      {american && <div className="text-[10px] font-semibold tabular-nums text-white/60">{american}</div>}
      {pct != null && <div className="text-[10px] font-semibold uppercase tracking-wider text-white">{pct}%</div>}
    </div>
  );
}
