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
  type OddsResponse,
} from '@/app/services/matchOdds';

interface OddsPanelProps {
  /** If provided, filters the odds feed to this exact match. */
  matchId?: string | number;
  /** Home team name — soft fuzzy fallback if the upstream ignores matchId. */
  homeTeam?: string;
  awayTeam?: string;
  /** Title override */
  title?: string;
  /** Max odds cards to show (default: 1 when matchId set, else 5). */
  limit?: number;
}

const DEFAULT_BOOKMAKER = 'Stake.com';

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

export function OddsPanel({ matchId, homeTeam, awayTeam, title, limit }: OddsPanelProps) {
  const [resp, setResp] = useState<OddsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    const opts: OddsOptions = {
      limit: limit ?? (matchId ? 20 : 5),
      bookmakerName: DEFAULT_BOOKMAKER,
      bookmakerId: 1,
      oddsType: 'prematch',
      matchId,
    };
    const r = await fetchOdds(opts);
    setResp(r);
    if (!r.success) setError(r.error ?? 'Odds unavailable');
    setLoading(false);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId, homeTeam, awayTeam]);

  const visible: MatchOdds[] = (() => {
    if (!resp?.success) return [];
    if (matchId) {
      const exact = resp.matches.find((m) => String(m.id) === String(matchId));
      const fuzzy = !exact ? fuzzyFind(resp.matches, homeTeam, awayTeam) : exact;
      return fuzzy ? [fuzzy] : [];
    }
    return resp.matches.slice(0, limit ?? 5);
  })();

  return (
    <Card className="bg-slate-900/60 backdrop-blur-sm border-slate-800/50 shadow-xl">
      <div className="p-6 sm:p-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-1 w-6 rounded-full bg-accent" />
            <h3 className="text-xl sm:text-2xl font-black uppercase tracking-tight text-white">
              {title ?? 'Betting Odds'}
            </h3>
            {resp?.bookmaker && (
              <Badge className="bg-slate-800 text-slate-200 ring-1 ring-white/10">
                {resp.bookmaker}
              </Badge>
            )}
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={load}
            disabled={loading}
            className="border-border text-gray-200 hover:bg-surface-raised"
          >
            <RefreshCw className={`mr-2 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>

        {loading && (
          <div className="flex flex-col items-center justify-center py-12 gap-3 text-slate-400">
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
          <div className="flex flex-col items-center justify-center py-12 gap-3 text-slate-400">
            <TrendingUp className="h-8 w-8" />
            <p className="text-sm">No odds are posted for this match yet.</p>
          </div>
        )}

        {!loading && !error && visible.length > 0 && (
          <div className="space-y-4">
            {visible.map((m) => (
              <OddsRow key={`${m.id}-${m.homeTeam}-${m.awayTeam}`} match={m} />
            ))}
            <p className="pt-2 text-[11px] leading-relaxed text-gray-500">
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

  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm font-bold text-white">
            {match.homeTeam} <span className="text-gray-500">vs</span> {match.awayTeam}
          </div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
            {match.league}
          </div>
        </div>
        {fav && (
          <Badge className="bg-accent/15 text-accent ring-1 ring-accent/30">
            Favourite: {fav === 'home' ? match.homeTeam : fav === 'away' ? match.awayTeam : 'Draw'}
          </Badge>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2">
        <OddsButton label="Home" teamName={match.homeTeam} odds={match.homeOdds} pct={homeP} active={fav === 'home'} />
        <OddsButton label="Draw" teamName="Draw" odds={match.drawOdds} pct={drawP} active={fav === 'draw'} />
        <OddsButton label="Away" teamName={match.awayTeam} odds={match.awayOdds} pct={awayP} active={fav === 'away'} />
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
}: {
  label: string;
  teamName: string;
  odds: number | null;
  pct: number | null;
  active: boolean;
}) {
  return (
    <div
      className={`rounded-lg border p-3 text-center transition ${
        active
          ? 'border-accent/40 bg-accent/10'
          : 'border-white/5 bg-white/5'
      }`}
    >
      <div className="truncate text-[11px] font-semibold uppercase tracking-wider text-gray-400">
        {label}
      </div>
      <div className="mt-0.5 truncate text-[11px] text-gray-300" title={teamName}>
        {label === 'Draw' ? 'X' : teamName}
      </div>
      <div className="mt-1 text-xl font-black text-white tabular-nums">{formatOdds(odds)}</div>
      {pct != null && <div className="text-[10px] font-semibold uppercase tracking-wider text-gray-400">{pct}%</div>}
    </div>
  );
}
