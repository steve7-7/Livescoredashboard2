// Match Centre lineups tab: formations, starting XIs and substitutes.
//
// Loads lazily on tab open (provider quota is precious). ESPN-feed matches
// skip the fetch entirely — the provider doesn't know ESPN event ids.

import { useEffect, useState } from 'react';
import { ClipboardList, Loader2, Shirt } from 'lucide-react';
import type { LiveMatch } from '@/app/data/sportsData';
import {
  fetchMatchLineups,
  type MatchLineups,
  type TeamLineup,
} from '@/app/services/matchLineups';

type LineupState = 'loading' | 'ready' | 'unavailable';

function SideColumn({ side, align }: { side: TeamLineup; align: 'left' | 'right' }) {
  const right = align === 'right';
  return (
    <div className={right ? 'text-right' : ''}>
      <p className="mb-1 truncate text-sm font-bold text-foreground">{side.teamName}</p>
      {side.formation && (
        <p className="mb-3 inline-block rounded-md bg-accent/10 px-2 py-0.5 font-mono text-xs font-bold text-accent">
          {side.formation}
        </p>
      )}
      <h4 className="mb-1 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
        Starting XI
      </h4>
      <ol className="space-y-1">
        {side.starters.map((p, i) => (
          <li
            key={`${p.name}-${i}`}
            className={`flex items-center gap-2 text-sm ${right ? 'flex-row-reverse' : ''}`}
          >
            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 font-mono text-[11px] font-bold text-foreground">
              {p.number ?? i + 1}
            </span>
            <span className="min-w-0">
              <span className="block truncate font-medium text-foreground">{p.name}</span>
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
                className={`flex items-center gap-2 text-sm text-text-secondary ${right ? 'flex-row-reverse' : ''}`}
              >
                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/5 font-mono text-[10px] font-semibold text-muted-foreground">
                  {p.number ?? '–'}
                </span>
                <span className="truncate">{p.name}</span>
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}

export function MatchLineupsPanel({ match, disabled = false }: { match: LiveMatch; disabled?: boolean }) {
  const [state, setState] = useState<LineupState>('loading');
  const [lineups, setLineups] = useState<MatchLineups | null>(null);

  useEffect(() => {
    // ESPN-feed matches carry ESPN event ids the provider can't resolve.
    if (disabled || match.espnEventId != null) {
      setState('unavailable');
      setLineups(null);
      return;
    }
    let cancelled = false;
    setState('loading');
    void fetchMatchLineups(match.id, { homeName: match.homeTeam, awayName: match.awayTeam }).then(
      (data) => {
        if (cancelled) return;
        setLineups(data);
        setState(data ? 'ready' : 'unavailable');
      },
    );
    return () => {
      cancelled = true;
    };
  }, [match.id, match.homeTeam, match.awayTeam, match.espnEventId, disabled]);

  if (state === 'loading') {
    return (
      <div className="rounded-xl border border-border bg-card p-6">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin text-accent" />
          Loading lineups…
        </div>
      </div>
    );
  }

  if (state === 'unavailable' || !lineups) {
    return (
      <div className="rounded-xl border border-border bg-card p-6 text-center">
        <Shirt className="mx-auto h-8 w-8 text-muted-foreground" />
        <p className="mt-2 text-sm font-semibold text-foreground">
          {match.status === 'scheduled' ? 'Lineups not published yet' : 'Lineups unavailable'}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          {match.espnEventId != null
            ? 'Starting lineups are only available for matches from the live stats feed.'
            : match.status === 'scheduled'
              ? 'Starting XIs usually appear about an hour before kickoff — check back closer to the match.'
              : 'The stats feed has no lineup data for this match.'}
        </p>
      </div>
    );
  }

  return (
    <section aria-label="Lineups" className="rounded-xl border border-border bg-card p-5">
      <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold text-foreground">
        <ClipboardList className="h-4 w-4 text-accent" /> Lineups
      </h3>
      <div className="grid gap-6 sm:grid-cols-2">
        <SideColumn side={lineups.home} align="left" />
        <SideColumn side={lineups.away} align="right" />
      </div>
    </section>
  );
}
