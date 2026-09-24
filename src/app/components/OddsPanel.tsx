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
  type OddsOptions,
  type OddsProvider,
  type OddsResponse,
} from '@/app/services/matchOdds';
import { draftKingsEnabled, fuzzyFindOdds, type DraftKingsMatchOdds } from '@/app/services/draftKingsOdds';

interface OddsPanelProps {
  /** If provided, filters the odds feed to this exact match. */
  matchId?: string | number;
  /** Home team name — soft fuzzy fallback if the upstream ignores matchId. */
  homeTeam?: string;
  awayTeam?: string;
  /** App `Sport` value — narrows the DraftKings league slate to one request. */
  sport?: string;
  /** Title override */
  title?: string;
  /** Max odds cards to show (default: 1 when matchId set, else 5). */
  limit?: number;
}

const DEFAULT_BOOKMAKER = 'Stake.com';

/**
 * Providers offered in the switcher, in display order.
 *
 * DraftKings leads when it is enabled — that is the point of the integration —
 * but Stake.com stays one click away, which is also the escape hatch when the
 * unofficial DraftKings feed is geo-blocked or has been reshaped.
 */
function availableProviders(): OddsProvider[] {
  return draftKingsEnabled() ? ['draftkings', 'stake'] : ['stake'];
}

const PROVIDER_LABEL: Record<OddsProvider, string> = {
  draftkings: 'DraftKings',
  stake: DEFAULT_BOOKMAKER,
};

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
 * Locate this fixture in a provider's slate.
 *
 * DraftKings rows carry its own event ids, so an app `matchId` never matches
 * them — the join has to be by team name. `fuzzyFindOdds` runs first because it
 * handles DraftKings' abbreviated spellings ("WAS Wizards" ↔ "Washington
 * Wizards") and refuses to guess when two fixtures could match; the original
 * substring heuristic stays as the looser last resort.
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

/** Narrow a row to the DraftKings superset, which carries spread/total detail. */
function asDraftKings(match: MatchOdds): DraftKingsMatchOdds | null {
  const candidate = match as Partial<DraftKingsMatchOdds>;
  return candidate.dkEventId || candidate.spread || candidate.total ? (match as DraftKingsMatchOdds) : null;
}

export function OddsPanel({ matchId, homeTeam, awayTeam, sport, title, limit }: OddsPanelProps) {
  const providers = availableProviders();
  const [provider, setProvider] = useState<OddsProvider>(providers[0]);
  const [resp, setResp] = useState<OddsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fallbackNote, setFallbackNote] = useState<string | null>(null);

  const optionsFor = (next: OddsProvider): OddsOptions => {
    const opts: OddsOptions = {
      limit: limit ?? (matchId ? 20 : 5),
      oddsType: 'prematch',
      providers: [next],
    };
    if (next === 'stake') {
      // The Make-hosted feed understands the app's own match id; DraftKings does
      // not, so it is only sent where it can actually filter.
      opts.matchId = matchId;
      opts.bookmakerName = DEFAULT_BOOKMAKER;
      opts.bookmakerId = 1;
    } else {
      opts.sport = sport;
    }
    return opts;
  };

  const load = async (next: OddsProvider = provider) => {
    setLoading(true);
    setError(null);
    setFallbackNote(null);

    let result = await fetchOdds(optionsFor(next));
    let note: string | null = null;
    let combinedError: string | null = null;

    // A DraftKings outage should be as invisible here as it already is on the
    // sport pages, where the merged feed fills in from Stake.com. Without this,
    // an undeployed function or a geo-block shows the visitor an error instead
    // of the prices we do have.
    if (!result.success && providers.length > 1) {
      const backup = providers.find((option) => option !== next);
      if (backup) {
        const primaryError = result.error;
        const backupResult = await fetchOdds(optionsFor(backup));
        result = backupResult;
        if (backupResult.success) {
          note = `${PROVIDER_LABEL[next]} is unavailable${primaryError ? ` (${primaryError})` : ''} — showing ${PROVIDER_LABEL[backup]} prices instead.`;
        } else {
          // Both books failed: report both, since either alone would send the
          // reader debugging the wrong one.
          combinedError = [primaryError, backupResult.error].filter(Boolean).join('; ') || 'Odds unavailable';
        }
      }
    }

    setResp(result);
    setFallbackNote(note);
    setError(result.success ? null : combinedError ?? result.error ?? 'Odds unavailable');
    setLoading(false);
  };

  useEffect(() => {
    load(provider);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId, homeTeam, awayTeam, sport, provider]);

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
            {providers.length > 1 && (
              <div className="flex max-w-full flex-wrap rounded-lg border border-border bg-white/5 p-0.5" role="group" aria-label="Odds provider">
                {providers.map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setProvider(option)}
                    aria-pressed={provider === option}
                    className={`min-h-11 rounded-md px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent ${
                      provider === option
                        ? 'bg-accent/20 text-accent'
                        : 'text-white/60 hover:text-white'
                    }`}
                  >
                    {PROVIDER_LABEL[option]}
                  </button>
                ))}
              </div>
            )}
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

        {fallbackNote && !loading && (
          <p className="mb-4 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-[11px] leading-relaxed text-white/70">
            {fallbackNote}
          </p>
        )}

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
                {error}.{' '}
                {provider === 'draftkings' && providers.length > 1
                  ? 'DraftKings prices are region-restricted — try the other book.'
                  : 'Pre-match odds usually appear a few hours before kickoff.'}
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

function OddsRow({ match }: { match: MatchOdds }) {
  const fav = favouriteLabel(match);
  const homeP = impliedProbability(match.homeOdds);
  const drawP = impliedProbability(match.drawOdds);
  const awayP = impliedProbability(match.awayOdds);
  const dk = asDraftKings(match);

  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm font-bold text-white">
            {match.homeTeam} <span className="text-white">vs</span> {match.awayTeam}
          </div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-white">
            {match.league}
          </div>
        </div>
        {fav && (
          <Badge className="bg-accent/15 text-accent ring-1 ring-accent/30">
            Favourite: {fav === 'home' ? match.homeTeam : fav === 'away' ? match.awayTeam : 'Draw'}
          </Badge>
        )}
      </div>

      <div className={`grid min-w-0 gap-2 ${match.drawOdds != null ? 'grid-cols-3' : 'grid-cols-2'}`}>
        <OddsButton label="Home" teamName={match.homeTeam} odds={match.homeOdds} pct={homeP} active={fav === 'home'} american={dk?.american?.home} />
        {match.drawOdds != null && <OddsButton label="Draw" teamName="Draw" odds={match.drawOdds} pct={drawP} active={fav === 'draw'} american={dk?.american?.draw} />}
        <OddsButton label="Away" teamName={match.awayTeam} odds={match.awayOdds} pct={awayP} active={fav === 'away'} american={dk?.american?.away} />
      </div>

      {/* Spread and totals only exist on the DraftKings feed; the three-way grid
          above is unchanged for every other provider. */}
      {dk && (dk.spread || dk.total) && (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {dk.spread && (
            <MarketStrip
              label="Spread"
              home={`${dk.spread.line != null ? formatPoint(dk.spread.line) : ''}`}
              homeOdds={dk.spread.homeOdds}
              away={`${dk.spread.line != null ? formatPoint(-dk.spread.line) : ''}`}
              awayOdds={dk.spread.awayOdds}
              homeName={match.homeTeam}
              awayName={match.awayTeam}
            />
          )}
          {dk.total && (
            <MarketStrip
              label="Total"
              home={dk.total.line != null ? `O ${formatLine(dk.total.line)}` : 'Over'}
              homeOdds={dk.total.overOdds}
              away={dk.total.line != null ? `U ${formatLine(dk.total.line)}` : 'Under'}
              awayOdds={dk.total.underOdds}
              homeName="Over"
              awayName="Under"
            />
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Handicap label: signed, because the sign *is* the information (`-3.5` is the
 * favourite, `+3.5` the dog). Drops a trailing `.0`.
 */
function formatPoint(line: number): string {
  const value = Math.abs(line) % 1 === 0 ? Math.abs(line).toFixed(0) : Math.abs(line).toFixed(1);
  if (line > 0) return `+${value}`;
  if (line < 0) return `-${value}`;
  return value;
}

/**
 * Totals label: unsigned. An over/under line is a magnitude, not a handicap, so
 * "O +44.5" would read as if 44.5 were something a side had to overcome.
 */
function formatLine(line: number): string {
  const magnitude = Math.abs(line);
  return magnitude % 1 === 0 ? magnitude.toFixed(0) : magnitude.toFixed(1);
}

function MarketStrip({
  label,
  home,
  homeOdds,
  away,
  awayOdds,
  homeName,
  awayName,
}: {
  label: string;
  home: string;
  homeOdds: number | null;
  away: string;
  awayOdds: number | null;
  homeName: string;
  awayName: string;
}) {
  return (
    <div className="rounded-lg border border-white/5 bg-white/5 p-2.5">
      <div className="text-[10px] font-bold uppercase tracking-wider text-white/60">{label}</div>
      <div className="mt-1.5 grid grid-cols-2 gap-2">
        <div className="text-center">
          <div className="truncate text-[10px] text-white/70" title={homeName}>{home || homeName}</div>
          <div className="text-sm font-black tabular-nums text-white">{formatOdds(homeOdds)}</div>
        </div>
        <div className="text-center">
          <div className="truncate text-[10px] text-white/70" title={awayName}>{away || awayName}</div>
          <div className="text-sm font-black tabular-nums text-white">{formatOdds(awayOdds)}</div>
        </div>
      </div>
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
