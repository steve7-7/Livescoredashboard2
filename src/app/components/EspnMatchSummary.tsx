import { AlertCircle, BarChart3, Loader2, MessageSquareText, RefreshCw, Timer, Tv2, Trophy, Target } from 'lucide-react';
import { EspnTimelineEvent } from '@/app/services/espnSummary';
import { useEspnSummary, type UseEspnSummaryResult, type EspnMatchLike } from '@/app/hooks/useEspnSummary';

interface Props {
  match: EspnMatchLike;
  /** If true, the caller is still loading match data; we wait. */
  disabled?: boolean;
  /** Resolve scheduled fixtures too (pre-match venue/odds). @see useEspnSummaryOptions. */
  resolveScheduled?: boolean;
}

const TIMELINE_ICON: Record<EspnTimelineEvent['kind'], string> = {
  goal: '⚽',
  yellow: '🟨',
  red: '🟥',
  substitution: '🔄',
  other: '•',
};

const TIMELINE_CLASS: Record<EspnTimelineEvent['kind'], string> = {
  goal: 'border-l-green-400 bg-green-500/5',
  yellow: 'border-l-yellow-400 bg-yellow-500/5',
  red: 'border-l-red-500 bg-red-500/5',
  substitution: 'border-l-blue-400 bg-blue-500/5',
  other: 'border-l-white/20',
};

function StatRow({ label, home, away, homeColor, awayColor }: { label: string; home: number | string | null; away: number | string | null; homeColor?: string; awayColor?: string }) {
  const hNum = typeof home === 'number' ? home : parseInt(String(home), 10);
  const aNum = typeof away === 'number' ? away : parseInt(String(away), 10);
  const total = (hNum || 0) + (aNum || 0);
  const hPct = total > 0 ? Math.round(((hNum || 0) / total) * 100) : 50;
  const aPct = 100 - hPct;
  return (
    <div className="py-2">
      <div className="mb-1 flex items-center justify-between text-xs">
        <span className="font-mono font-semibold text-foreground">{home ?? '—'}{home != null && label === 'Possession' ? '%' : ''}</span>
        <span className="font-semibold uppercase tracking-wider text-muted-foreground">{label}</span>
        <span className="font-mono font-semibold text-foreground">{away ?? '—'}{away != null && label === 'Possession' ? '%' : ''}</span>
      </div>
      {home != null && away != null && total > 0 && <div className="flex h-1.5 overflow-hidden rounded-full bg-white/5">
        <div className="h-full" style={{ width: `${hPct}%`, backgroundColor: homeColor || 'var(--accent, #f59e0b)' }} />
        <div className="h-full" style={{ width: `${aPct}%`, backgroundColor: awayColor || '#60a5fa' }} />
      </div>}
    </div>
  );
}

function SimpleRow({ label, home, away }: { label: string; home: number | string; away: number | string }) {
  return (
    <div className="flex items-center justify-between py-1.5 text-sm">
      <span className="font-mono text-foreground">{home ?? '—'}</span>
      <span className="text-xs uppercase tracking-wider text-muted-foreground">{label}</span>
      <span className="font-mono text-foreground">{away ?? '—'}</span>
    </div>
  );
}

export function EspnMatchSummary({ match, disabled, resolveScheduled }: Props) {
  const result = useEspnSummary(match, { disabled, resolveScheduled });
  return <EspnMatchSummaryContent match={match} disabled={disabled} result={result} />;
}

export function EspnMatchSummaryContent({ match, disabled, result }: Props & { result: UseEspnSummaryResult }) {
  const { state, summary, error, refresh } = result;

  if (state === 'idle' || disabled) return null;

  if (state === 'loading') {
    return (
      <div className="mt-6 rounded-xl border border-border bg-card p-6">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin text-accent" />
          Loading match information from ESPN…
        </div>
      </div>
    );
  }

  if (state === 'unavailable' || !summary) {
    // Don't render an error panel for upcoming matches — there simply is nothing to show yet.
    if (match.status === 'upcoming' || match.status === 'scheduled') return null;
    return (
      <div className="mt-6 flex items-start gap-3 rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
        <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-accent" />
        <div>
          <p className="text-foreground">ESPN commentary unavailable</p>
          <p className="text-xs">{error ?? 'No live summary found for this match.'}</p>
        </div>
      </div>
    );
  }

  const { home, away, timeline, commentary, hasSoccerStats, scorers, odds, broadcast, venue, city } = summary;

  return (
    <div className="mt-6 space-y-6">
      {/* Header strip */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card px-3 py-3 text-xs sm:justify-between sm:px-4">
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-muted-foreground">
          <MessageSquareText className="h-4 w-4 shrink-0 text-accent" />
          <span>Match information from ESPN</span>
          {summary.statusState === 'in' && summary.clock && (
            <span className="inline-flex items-center gap-1 rounded-full bg-red-500/10 px-2 py-0.5 font-semibold text-red-400">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-400" /> {summary.clock}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          className="inline-flex min-h-11 items-center gap-1 rounded-md border border-border bg-surface px-3 font-semibold text-foreground transition-colors hover:bg-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
        >
          <RefreshCw className="h-3 w-3" /> Refresh
        </button>
      </div>

      {/* Match meta row: scorers, venue, broadcast, top scorers */}
      <div className="grid gap-4 md:grid-cols-3">
        <section className="rounded-xl border border-border bg-card p-4">
          <h4 className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
            <Target className="h-3.5 w-3.5 text-accent" /> Scorers
          </h4>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <p className="mb-1 break-words text-xs font-semibold" style={{ color: match.homeColor }}>
                {home.abbreviation ?? home.name}
              </p>
              {scorers.home.length === 0 ? (
                <p className="text-xs text-muted-foreground">—</p>
              ) : (
                <ul className="min-w-0 space-y-0.5 break-words">
                  {scorers.home.map((s, i) => (
                    <li key={i} className="text-foreground">
                      <span className="font-mono text-xs text-muted-foreground">{s.clock}</span>{' '}
                      {s.name}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <p className="mb-1 break-words text-right text-xs font-semibold" style={{ color: match.awayColor }}>
                {away.abbreviation ?? away.name}
              </p>
              {scorers.away.length === 0 ? (
                <p className="text-xs text-muted-foreground text-right">—</p>
              ) : (
                <ul className="min-w-0 space-y-0.5 break-words text-right">
                  {scorers.away.map((s, i) => (
                    <li key={i} className="text-foreground">
                      {s.name}{' '}
                      <span className="font-mono text-xs text-muted-foreground">{s.clock}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-border bg-card p-4">
          <h4 className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
            <Tv2 className="h-3.5 w-3.5 text-accent" /> Match info
          </h4>
          <dl className="space-y-2 text-sm">
            {(venue || city) && (
              <div className="flex justify-between gap-3">
                <dt className="text-xs text-muted-foreground">Venue</dt>
                <dd className="min-w-0 break-words text-right text-foreground">
                  {venue}
                  {venue && city ? ',' : ''} {city}
                </dd>
              </div>
            )}
            {broadcast && (
              <div className="flex justify-between gap-3">
                <dt className="text-xs text-muted-foreground">Broadcast</dt>
                <dd className="min-w-0 break-words text-right font-mono text-xs text-foreground">{broadcast}</dd>
              </div>
            )}
            {!venue && !city && !broadcast && (
              <p className="text-xs text-muted-foreground">No venue or broadcast info published yet.</p>
            )}
          </dl>
        </section>

        <section className="rounded-xl border border-border bg-card p-4">
          <h4 className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
            <Trophy className="h-3.5 w-3.5 text-accent" /> Top scorers (season)
          </h4>
          <div className="grid min-w-0 grid-cols-2 gap-3 text-sm">
            {[
              { t: home, color: match.homeColor },
              { t: away, color: match.awayColor },
            ].map(({ t, color }, i) => (
              <div key={i} className={`min-w-0 ${i === 1 ? 'text-right' : ''}`}>
                <p className="mb-1 break-words text-xs font-semibold" style={{ color }}>
                  {t.abbreviation ?? t.name}
                </p>
                {t.topScorer ? (
                  <p className="break-words text-foreground">
                    {t.topScorer.name}
                    <span className="ml-1 font-mono text-xs text-muted-foreground">
                      {t.topScorer.goals}
                    </span>
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">—</p>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* ESPN odds (when published) */}
      {odds && (odds.home || odds.draw || odds.away) && (
        <section aria-labelledby="espn-odds-heading" className="rounded-xl border border-border bg-card p-5">
          <div className="mb-3">
            <h3 id="espn-odds-heading" className="flex min-w-0 flex-wrap items-center gap-2 break-words text-sm font-semibold text-foreground">
              <span className="inline-flex h-5 shrink-0 items-center rounded bg-red-500/20 px-1.5 text-[10px] font-black text-red-300">
                BET
              </span>
              <span className="min-w-0 break-words">{odds.provider} odds</span>
              {odds.details && <span className="min-w-0 break-words text-xs text-muted-foreground">· {odds.details}</span>}
            </h3>
          </div>
          <div className={`grid gap-2 sm:gap-3 ${odds.draw != null ? 'grid-cols-3' : 'grid-cols-2'}`}>
            {[
              { label: home.abbreviation ?? 'Home', value: odds.home },
              ...(odds.draw != null ? [{ label: 'Draw', value: odds.draw }] : []),
              { label: away.abbreviation ?? 'Away', value: odds.away },
            ].map((o) => (
              <div
                key={o.label}
                className="min-w-0 rounded-lg border border-white/5 bg-surface p-2 text-center sm:p-3"
              >
                <p className="break-words text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{o.label}</p>
                <p className="mt-1 font-mono text-base font-bold text-foreground sm:text-lg">
                  {o.value != null && o.value > 0 ? o.value.toFixed(2) : '—'}
                </p>
              </div>
            ))}
          </div>
          {(odds.overUnder != null || odds.bttsYes != null) && (
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
              {odds.overUnder != null && (
                <>
                  <div className="rounded-md bg-surface px-2 py-1.5 text-center">
                    <span className="text-muted-foreground">O/U </span>
                    <span className="font-mono font-bold text-foreground">{odds.overUnder}</span>
                  </div>
                  {odds.overOdds && <div className="rounded-md bg-surface px-2 py-1.5 text-center"><span className="text-muted-foreground">Over </span><span className="font-mono font-bold text-foreground">{odds.overOdds.toFixed(2)}</span></div>}
                  {odds.underOdds && <div className="rounded-md bg-surface px-2 py-1.5 text-center"><span className="text-muted-foreground">Under </span><span className="font-mono font-bold text-foreground">{odds.underOdds?.toFixed(2)}</span></div>}
                </>
              )}
              {odds.bttsYes && (
                <div className="rounded-md bg-surface px-2 py-1.5 text-center">
                  <span className="text-muted-foreground">BTTS Y/N </span>
                  <span className="font-mono font-bold text-foreground">{odds.bttsYes.toFixed(2)}</span>
                  <span className="text-muted-foreground"> / </span>
                  <span className="font-mono font-bold text-foreground">{odds.bttsNo?.toFixed(2) ?? '—'}</span>
                </div>
              )}
            </div>
          )}
          <p className="mt-3 text-[10px] text-muted-foreground">
            18+ · Odds shown for reference. Please bet responsibly.
          </p>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        {/* Boxscore stats */}
        {hasSoccerStats && home.stats && away.stats && (
          <section aria-labelledby="espn-stats-heading" className="rounded-xl border border-border bg-card p-5 lg:col-span-2">
            <h3 id="espn-stats-heading" className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground">
              <BarChart3 className="h-4 w-4 text-accent" /> Match stats
            </h3>
            <div className="mb-3 grid grid-cols-3 items-center gap-2 border-b border-border pb-2 text-xs font-semibold">
              <span className="text-center text-foreground">{home.abbreviation ?? home.name}</span>
              <span className="text-center text-muted-foreground">Team stats</span>
              <span className="text-center text-foreground">{away.abbreviation ?? away.name}</span>
            </div>
            <StatRow label="Possession" home={home.stats.possession} away={away.stats.possession} homeColor={match.homeColor} awayColor={match.awayColor} />
            <SimpleRow label="Shots" home={home.stats.shots} away={away.stats.shots} />
            <SimpleRow label="On target" home={home.stats.shotsOnTarget} away={away.stats.shotsOnTarget} />
            <SimpleRow label="Corners" home={home.stats.corners} away={away.stats.corners} />
            <SimpleRow label="Fouls" home={home.stats.fouls} away={away.stats.fouls} />
            <SimpleRow label="Yellow cards" home={home.stats.yellowCards} away={away.stats.yellowCards} />
            <SimpleRow label="Red cards" home={home.stats.redCards} away={away.stats.redCards} />
          </section>
        )}

        {/* Key events timeline */}
        <section aria-labelledby="espn-timeline-heading" className="rounded-xl border border-border bg-card p-5 lg:col-span-3">
          <h3 id="espn-timeline-heading" className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground">
            <Timer className="h-4 w-4 text-accent" /> Key events
          </h3>
          {timeline.length === 0 ? (
            <p className="text-sm text-muted-foreground">No key events reported yet.</p>
          ) : (
            <ol className="relative space-y-2">
              {timeline.map((ev) => (
                <li
                  key={ev.id}
                  className={`flex items-start gap-3 rounded-r-md border-l-2 py-2 pl-3 pr-2 text-sm ${TIMELINE_CLASS[ev.kind]}`}
                >
                  <span className="flex w-14 flex-shrink-0 items-center gap-1 font-mono text-xs font-semibold text-foreground">
                    {TIMELINE_ICON[ev.kind]} {ev.minute || '—'}
                  </span>
                  <span className="min-w-0 break-words text-foreground">{ev.text}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      {/* Commentary feed (last few items) */}
      {commentary.length > 0 && (
        <section aria-labelledby="espn-commentary-heading" className="rounded-xl border border-border bg-card p-5">
          <h3 id="espn-commentary-heading" className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground">
            <MessageSquareText className="h-4 w-4 text-accent" /> Live commentary
          </h3>
          <ul className="space-y-2 text-sm">
            {commentary.slice(0, 8).map((c) => (
              <li key={c.id} className="flex gap-3">
                <span className="w-14 flex-shrink-0 font-mono text-xs font-semibold text-muted-foreground">
                  {c.minute || '—'}
                </span>
                <span className="min-w-0 break-words text-text-secondary">{c.text}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export default EspnMatchSummary;
