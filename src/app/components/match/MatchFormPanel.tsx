// Match Centre form tab: head-to-head record plus each side's last five.

import { History, Loader2, TrendingUp } from 'lucide-react';
import type { LiveMatch } from '@/app/data/sportsData';
import type { CentreSectionState } from '@/app/hooks/useMatchCentreData';
import type { HeadToHeadResult, TeamFormGame } from '@/app/services/espnSchedule';

interface Props {
  match: LiveMatch;
  formHome: TeamFormGame[];
  formAway: TeamFormGame[];
  formState: CentreSectionState;
  h2h: HeadToHeadResult | null;
}

const RESULT_CLASS: Record<TeamFormGame['result'], string> = {
  W: 'bg-emerald-500/15 text-emerald-400',
  D: 'bg-slate-500/15 text-white',
  L: 'bg-red-500/15 text-red-400',
};

function shortDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function FormCard({ team, games }: { team: string; games: TeamFormGame[] }) {
  const w = games.filter((g) => g.result === 'W').length;
  const d = games.filter((g) => g.result === 'D').length;
  const l = games.filter((g) => g.result === 'L').length;
  const gf = games.reduce((n, g) => n + g.goalsFor, 0);
  const ga = games.reduce((n, g) => n + g.goalsAgainst, 0);
  return (
    <section aria-label={`${team} recent form`} className="rounded-xl border border-border bg-card p-5">
      <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold text-foreground">
        <TrendingUp className="h-4 w-4 text-accent" />
        <span className="min-w-0 break-words">{team}</span>
      </h3>
      {games.length === 0 ? (
        <p className="mt-2 text-xs text-muted-foreground">No recent results found.</p>
      ) : (
        <>
          <p className="mb-3 text-xs text-muted-foreground">
            Last {games.length}: {w}W · {d}D · {l}L · {gf} scored, {ga} conceded
          </p>
          <ol className="space-y-2">
            {games.map((g) => (
              <li key={g.id} className="flex items-center gap-2.5 text-sm">
                <span
                  className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-black ${RESULT_CLASS[g.result]}`}
                  aria-label={g.result === 'W' ? 'Win' : g.result === 'D' ? 'Draw' : 'Loss'}
                >
                  {g.result}
                </span>
                <span className="w-4 shrink-0 text-center font-mono text-[11px] font-bold text-muted-foreground">
                  {g.homeAway}
                </span>
                <span className="min-w-0 flex-1 text-foreground">
                  <span className="block break-words">{g.opponent}</span>
                  <span className="block text-[11px] text-muted-foreground sm:hidden">{shortDate(g.date)}</span>
                </span>
                <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-foreground">
                  {g.goalsFor}-{g.goalsAgainst}
                </span>
                <span className="hidden w-16 shrink-0 text-right text-[11px] text-muted-foreground sm:block">
                  {shortDate(g.date)}
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}

export function MatchFormPanel({ match, formHome, formAway, formState, h2h }: Props) {
  if (formState === 'loading' || formState === 'idle') {
    return (
      <div className="rounded-xl border border-border bg-card p-6">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin text-accent" />
          Loading form and head-to-head…
        </div>
      </div>
    );
  }

  if (formState === 'unavailable') {
    return (
      <div className="rounded-xl border border-border bg-card p-6 text-center">
        <History className="mx-auto h-8 w-8 text-muted-foreground" />
        <p className="mt-2 text-sm font-semibold text-foreground">Form guide unavailable</p>
        <p className="mt-1 text-xs text-muted-foreground">
          ESPN has no schedule history for these teams in this competition.
        </p>
      </div>
    );
  }

  const meetings = h2h?.games ?? [];

  return (
    <div className="space-y-4">
      <section aria-label="Head to head" className="rounded-xl border border-border bg-card p-5">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground">
          <History className="h-4 w-4 text-accent" /> Head-to-head
        </h3>
        {meetings.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No previous meetings found between these sides.
          </p>
        ) : (
          <>
            <div className="mb-4 grid grid-cols-3 gap-2 text-center">
              <div className="min-w-0 rounded-lg bg-surface px-1 py-3 sm:px-3" aria-label={`${match.homeTeam} wins: ${h2h?.homeWins ?? 0}`}>
                <p className="font-mono text-2xl font-black text-foreground">{h2h?.homeWins ?? 0}</p>
                <p className="mt-0.5 break-words text-[11px] font-semibold leading-tight text-muted-foreground">{match.homeTeam} wins</p>
              </div>
              <div className="min-w-0 rounded-lg bg-surface px-1 py-3 sm:px-3">
                <p className="font-mono text-2xl font-black text-foreground">{h2h?.draws ?? 0}</p>
                <p className="mt-0.5 text-[11px] font-semibold text-muted-foreground">Draws</p>
              </div>
              <div className="min-w-0 rounded-lg bg-surface px-1 py-3 sm:px-3" aria-label={`${match.awayTeam} wins: ${h2h?.awayWins ?? 0}`}>
                <p className="font-mono text-2xl font-black text-foreground">{h2h?.awayWins ?? 0}</p>
                <p className="mt-0.5 break-words text-[11px] font-semibold leading-tight text-muted-foreground">{match.awayTeam} wins</p>
              </div>
            </div>
            <ol className="space-y-2">
              {meetings.map((g) => {
                const homeWon = (g.homeScore ?? 0) > (g.awayScore ?? 0);
                const awayWon = (g.awayScore ?? 0) > (g.homeScore ?? 0);
                return (
                  <li key={g.id} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-x-2 gap-y-1 rounded-lg bg-surface p-2.5 text-sm sm:grid-cols-[5rem_minmax(0,1fr)_auto_minmax(0,1fr)] sm:p-3">
                    <time dateTime={g.date} className="col-span-3 text-[11px] text-muted-foreground sm:col-span-1">
                      {shortDate(g.date) || 'Date unavailable'}
                    </time>
                    <span className={`min-w-0 break-words text-right ${homeWon ? 'font-bold text-foreground' : 'text-text-secondary'}`}>
                      {g.homeTeam}
                    </span>
                    <span className="shrink-0 rounded bg-white/5 px-2 py-0.5 font-mono text-xs font-black tabular-nums text-foreground">
                      {g.homeScore ?? '—'} - {g.awayScore ?? '—'}
                    </span>
                    <span className={`min-w-0 break-words ${awayWon ? 'font-bold text-foreground' : 'text-text-secondary'}`}>
                      {g.awayTeam}
                    </span>
                  </li>
                );
              })}
            </ol>
          </>
        )}
        <p className="mt-3 text-[10px] text-muted-foreground">Last {meetings.length || '–'} meetings · ESPN</p>
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <FormCard team={match.homeTeam} games={formHome} />
        <FormCard team={match.awayTeam} games={formAway} />
      </div>
    </div>
  );
}
