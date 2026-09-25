// Match Centre lineups tab: formations, starting XIs and substitutes.
//
// Reads published ESPN starters from the shared summary; provider matches
// use the edge lineup endpoint. Only loads/refreshes while the tab is open.

import { useEffect, useState } from 'react';
import { ClipboardList, Loader2, Shirt, RefreshCw } from 'lucide-react';
import type { EspnSummary } from '@/app/services/espnSummary';
import type { EspnSummaryLoadState } from '@/app/hooks/useEspnSummary';
import type { LiveMatch } from '@/app/data/sportsData';
import {
  fetchMatchLineups,
  type MatchLineups,
  type TeamLineup,
} from '@/app/services/matchLineups';

type LineupState = 'loading' | 'ready' | 'unavailable';

function SideColumn({ side, align, soccer }: { side: TeamLineup; align: 'left' | 'right'; soccer: boolean }) {
  const right = align === 'right';
  return (
    <div className={`min-w-0 ${right ? 'sm:text-right' : ''}`}>
      <p className="mb-1 break-words text-sm font-bold text-foreground">{side.teamName}</p>
      {side.formation && (
        <p className="mb-3 inline-block rounded-md bg-accent/10 px-2 py-0.5 font-mono text-xs font-bold text-accent">
          {side.formation}
        </p>
      )}
      <h4 className="mb-1 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
        {soccer ? 'Starting XI' : 'Starters'}
      </h4>
      {side.starters.length === 0 && <p className="text-xs text-white">Starters not reported.</p>}
      <ol className="space-y-1">
        {side.starters.map((p, i) => (
          <li
            key={`${p.name}-${i}`}
            className={`flex items-center gap-2 text-sm ${right ? 'sm:flex-row-reverse' : ''}`}
          >
            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 font-mono text-[11px] font-bold text-foreground">
              {p.number ?? '—'}
            </span>
            <span className="min-w-0">
              <span className="block break-words font-medium text-foreground">{p.name}</span>
              {p.position && (
                <span className="block text-[11px] text-muted-foreground">{p.position}</span>
              )}
            </span>
          </li>
        ))}
      </ol>
      {side.substitutes.length > 0 && (
        <>
          <h4 className="mb-1 mt-4 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Substitutes
          </h4>
          <ol className="space-y-1">
            {side.substitutes.map((p, i) => (
              <li
                key={`${p.name}-${i}`}
                className={`flex items-center gap-2 text-sm text-text-secondary ${right ? 'sm:flex-row-reverse' : ''}`}
              >
                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/5 font-mono text-[10px] font-semibold text-muted-foreground">
                  {p.number ?? '–'}
                </span>
                <span className="min-w-0 break-words">{p.name}</span>
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}

interface Props {
  match: LiveMatch;
  disabled?: boolean;
  summary?: EspnSummary | null;
  summaryState?: EspnSummaryLoadState;
  onRefreshSummary?: () => Promise<void>;
}

export function MatchLineupsPanel({ match, disabled = false, summary, summaryState, onRefreshSummary }: Props) {
  const [state, setState] = useState<LineupState>('loading');
  const [providerLineups, setLineups] = useState<MatchLineups | null>(null);
  const [retry, setRetry] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const espn = match.espnEventId != null;
  const soccer = match.sport === 'soccer' || (match.sport === 'football' && !match.espnLeagueSlug?.startsWith('football/'));
  const liveStatus = summary?.statusState;
  const autoRefresh = liveStatus ? liveStatus !== 'post' : match.status !== 'final';
  const sharedLivePoll = (match.status === 'live' || match.status === 'halftime')
    && liveStatus === 'in' && summaryState === 'ready';

  useEffect(() => {
    if (disabled || espn || summary?.lineups) {
      setState('unavailable');
      setLineups(null);
      return;
    }
    let cancelled = false;
    let pending = false;
    const load = async (force = false) => {
      if (pending) return;
      pending = true;
      setState('loading');
      try {
        const data = await fetchMatchLineups(match.id, { homeName: match.homeTeam, awayName: match.awayTeam }, { force });
        if (!cancelled) { setLineups(data); setState(data ? 'ready' : 'unavailable'); }
      } catch {
        if (!cancelled) { setLineups(null); setState('unavailable'); }
      } finally { pending = false; }
    };
    setLineups(null);
    void load(retry > 0);
    const timer = autoRefresh ? setInterval(() => {
      if (document.visibilityState !== 'hidden') void load();
    }, 60_000) : undefined;
    return () => { cancelled = true; clearInterval(timer); };
  }, [match.id, match.homeTeam, match.awayTeam, espn, disabled, retry, autoRefresh, Boolean(summary?.lineups)]);

  // The shared summary owns ESPN data. Never send ESPN IDs to the other provider.
  useEffect(() => {
    if (disabled || !espn || !autoRefresh || sharedLivePoll || !onRefreshSummary) return;
    let pending = false;
    const timer = setInterval(async () => {
      if (pending || document.visibilityState === 'hidden') return;
      pending = true;
      try { await onRefreshSummary(); } catch { /* next refresh can recover */ }
      finally { pending = false; }
    }, 60_000);
    return () => clearInterval(timer);
  }, [disabled, espn, autoRefresh, sharedLivePoll, onRefreshSummary]);

  const lineups = disabled ? null : summary?.lineups ?? (espn ? null : providerLineups);
  const loading = !disabled && (espn ? summaryState === 'loading' : state === 'loading');
  const canRefresh = !disabled && (!espn || Boolean(onRefreshSummary));
  const refresh = async () => {
    if (espn || summary?.lineups) {
      setRefreshing(true);
      try { await onRefreshSummary?.(); } catch { /* retain the honest unavailable state */ }
      finally { setRefreshing(false); }
    } else setRetry(value => value + 1);
  };

  return <section aria-label="Lineups" className="rounded-xl border border-border bg-card p-4 sm:p-5">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground"><ClipboardList className="h-4 w-4 text-accent" /> Lineups</h3>
      {canRefresh && <button type="button" onClick={() => void refresh()} disabled={loading || refreshing}
        className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border px-3 text-sm text-white disabled:opacity-60">
        <RefreshCw className={`h-4 w-4 ${loading || refreshing ? 'animate-spin' : ''}`} /> Refresh lineups
      </button>}
    </div>
    {!lineups && loading ? <p role="status" className="text-sm text-white"><Loader2 className="mr-2 inline h-4 w-4 animate-spin" />Loading lineups…</p>
      : !lineups ? <div className="text-center">
        <Shirt className="mx-auto h-8 w-8 text-white" />
        <p className="mt-2 text-sm font-semibold text-foreground">Lineups unavailable</p>
        <p className="mt-1 text-xs text-white">{disabled ? 'Live lineups are unavailable for demo fixtures.'
          : 'No published lineup could be loaded. Coverage varies by competition; refresh closer to kickoff or try again later.'}</p>
      </div> : <>
        <div className="grid gap-6 sm:grid-cols-2">
          <SideColumn side={lineups.home} align="left" soccer={soccer} />
          <SideColumn side={lineups.away} align="right" soccer={soccer} />
        </div>
        <p className="mt-4 text-xs text-white">Published lineups · {summary?.lineups ? 'ESPN' : 'Stats provider'} · — means shirt number not reported</p>
      </>}
  </section>;
}
