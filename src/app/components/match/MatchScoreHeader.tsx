// Competition, score, status and provider-backed match context. Keep the
// scoreboard side-by-side even on phones; only stack the optional details.

import { CalendarClock, Cloud, MapPin, Tv2, User, Info } from 'lucide-react';
import { Crest } from '@/app/components/ui/Crest';
import type { LiveMatch } from '@/app/data/sportsData';
import type { EspnSummary } from '@/app/services/espnSummary';
import type { MatchDetailExtra } from '@/app/services/matchDetail';

interface Props {
  match: LiveMatch;
  summary: EspnSummary | null;
  detail: MatchDetailExtra | null;
}

function kickoffDate(kickoffAt?: string): Date | null {
  if (!kickoffAt) return null;
  const date = new Date(kickoffAt);
  return Number.isNaN(date.getTime()) ? null : date;
}

function StatusChip({ match, summary }: { match: LiveMatch; summary: EspnSummary | null }) {
  if (match.status === 'live' || match.status === 'halftime') {
    const minute = match.minute ? `${match.minute.replace(/'+$/, '')}'` : null;
    const clock = summary?.clock || minute || (match.time && match.time !== 'LIVE' ? match.time : null);
    return (
      <span className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-red-500/15 px-3 py-1 text-xs font-bold text-red-400">
        <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-red-400" />
        {match.status === 'halftime' ? 'HT' : 'LIVE'}
        {match.status === 'live' && clock && clock !== 'LIVE' && (
          <span className="min-w-0 truncate font-mono text-red-300">· {clock}</span>
        )}
      </span>
    );
  }
  if (match.status === 'final') {
    return <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-foreground">{summary?.statusDetail || 'FT'}</span>;
  }
  const kickoff = kickoffDate(match.kickoffAt);
  return (
    <span className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-accent/15 px-3 py-1 text-xs font-bold text-accent">
      <CalendarClock aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
      {kickoff ? (
        <time dateTime={match.kickoffAt} className="min-w-0 truncate" title="Kickoff in your local time">
          {kickoff.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} ·{' '}
          {kickoff.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })} local
        </time>
      ) : <span className="min-w-0 truncate">{match.time || 'Scheduled'}</span>}
    </span>
  );
}

function ScoreBlock({ match, summary }: { match: LiveMatch; summary: EspnSummary | null }) {
  if (match.status === 'scheduled') {
    const kickoff = kickoffDate(match.kickoffAt);
    // Fixtures may carry "Sep 24 at 8:00 PM" instead of an ISO instant. Keep
    // just the time between the teams; the date is shown underneath.
    const timeLabel = kickoff
      ? kickoff.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
      : (match.time?.split(/\s+at\s+/i).pop() || 'vs');
    return (
      <div className="min-w-0 max-w-28 px-1 text-center sm:max-w-none" aria-label={`Kickoff: ${match.time || 'scheduled'}`}>
        <p className="break-words font-mono text-lg font-black leading-tight text-foreground sm:text-3xl">{timeLabel}</p>
        <p className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {kickoff?.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) ?? match.scheduleDate ?? 'Scheduled'}
        </p>
      </div>
    );
  }
  const home = summary?.home.score ?? match.homeScore;
  const away = summary?.away.score ?? match.awayScore;
  return (
    <div className="min-w-0 px-1 text-center" aria-label={`Score: ${match.homeTeam} ${home}, ${match.awayTeam} ${away}`}>
      <p className="whitespace-nowrap font-mono text-[clamp(1.125rem,5vw,3rem)] font-black leading-tight tabular-nums text-foreground">
        {home} <span className="text-muted-foreground">-</span> {away}
      </p>
    </div>
  );
}

export function MatchScoreHeader({ match, summary, detail }: Props) {
  // Score, clock and status must describe the same published summary when the
  // scoreboard feed lags behind a scheduled → live → final transition.
  const status = summary?.statusState === 'post' ? 'final'
    : summary?.statusState === 'pre' ? 'scheduled'
      : summary?.statusState === 'in' && match.status !== 'halftime' ? 'live' : match.status;
  const displayMatch = { ...match, status };
  const venue = detail?.venue ?? summary?.venue ?? match.venue;
  const city = detail?.city ?? summary?.city;
  const location = [venue, city && !venue?.toLowerCase().includes(city.toLowerCase()) ? city : null].filter(Boolean).join(', ');
  const metaItems: Array<{ icon: React.ReactNode; label: string; value: string }> = [];
  if (location) metaItems.push({ icon: <MapPin className="h-4 w-4 text-accent" />, label: 'Venue', value: location });
  if (detail?.referee) metaItems.push({ icon: <User className="h-4 w-4 text-accent" />, label: 'Referee', value: detail.referee });
  const broadcast = summary?.broadcast || match.broadcast;
  if (broadcast) metaItems.push({ icon: <Tv2 className="h-4 w-4 text-accent" />, label: 'Broadcast', value: broadcast });
  if (detail?.forecast && (detail.forecast.temperature || detail.forecast.status)) {
    metaItems.push({
      icon: <Cloud className="h-4 w-4 text-accent" />,
      label: 'Weather',
      value: [detail.forecast.temperature, detail.forecast.status].filter(Boolean).join(', '),
    });
  }
  if (match.note) metaItems.push({ icon: <Info className="h-4 w-4 text-accent" />, label: 'Event info', value: match.note });

  const probs = detail?.probabilities;
  const draw = probs?.draw ?? 0;
  const total = probs ? probs.home + draw + probs.away : 0;
  const hasProbability = Boolean(probs && [probs.home, draw, probs.away].every((n) => Number.isFinite(n) && n >= 0) && total > 0);
  const homePct = probs && hasProbability ? Math.round(probs.home / total * 100) : 0;
  const drawPct = probs && hasProbability && probs.draw != null ? Math.round(draw / total * 100) : 0;
  const awayPct = 100 - homePct - drawPct;

  return (
    <header className="min-w-0 overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2.5 sm:px-5">
        <p className="min-w-0 flex-1 break-words text-xs font-bold uppercase tracking-wider text-muted-foreground">
          {summary?.leagueName ?? match.league}
        </p>
        <StatusChip match={displayMatch} summary={summary} />
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-1.5 px-3 py-5 min-[360px]:gap-3 sm:items-center sm:px-6 sm:py-8">
        <div className="min-w-0 text-center">
          <Crest src={summary?.home.logo ?? match.homeLogo} alt={match.homeTeam} fallback={match.homeAbbr} size={48} className="mx-auto mb-2" />
          <p className="break-words text-sm font-bold leading-tight text-foreground min-[360px]:text-base sm:text-lg">{match.homeTeam}</p>
          {match.homeRecord && <p className="mt-1 break-words text-xs text-text-secondary">{match.homeRecord}</p>}
          <p className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Home</p>
        </div>
        <div className="self-center"><ScoreBlock match={displayMatch} summary={summary} /></div>
        <div className="min-w-0 text-center">
          <Crest src={summary?.away.logo ?? match.awayLogo} alt={match.awayTeam} fallback={match.awayAbbr} size={48} className="mx-auto mb-2" />
          <p className="break-words text-sm font-bold leading-tight text-foreground min-[360px]:text-base sm:text-lg">{match.awayTeam}</p>
          {match.awayRecord && <p className="mt-1 break-words text-xs text-text-secondary">{match.awayRecord}</p>}
          <p className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Away</p>
        </div>
      </div>

      {(metaItems.length > 0 || hasProbability) && (
        <dl className="grid min-w-0 gap-x-6 gap-y-3 border-t border-border px-3 py-3 text-sm sm:grid-cols-2 sm:px-5">
          {metaItems.map((item) => (
            <div key={item.label} className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-2">
              <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">{item.icon}{item.label}</dt>
              <dd className="min-w-0 break-words text-xs font-semibold leading-5 text-foreground">{item.value}</dd>
            </div>
          ))}
          {hasProbability && probs && (
            <div className="min-w-0 sm:col-span-2">
              <dt className="mb-2 text-xs text-muted-foreground">
                Provider win probability{probs.model ? ` · ${probs.model}` : ''} · estimates, not results
              </dt>
              <dd>
                <div className="flex h-2 overflow-hidden rounded-full bg-white/5" role="img"
                  aria-label={`Provider win probability: home ${homePct} percent${probs.draw != null ? `, draw ${drawPct} percent` : ''}, away ${awayPct} percent`}>
                  <div className="h-full bg-emerald-400" style={{ width: `${probs.home / total * 100}%` }} />
                  {probs.draw != null && <div className="h-full bg-slate-400" style={{ width: `${draw / total * 100}%` }} />}
                  <div className="h-full bg-sky-400" style={{ width: `${probs.away / total * 100}%` }} />
                </div>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-semibold text-foreground">
                  <span>Home {homePct}%</span>
                  {probs.draw != null && <span>Draw {drawPct}%</span>}
                  <span>Away {awayPct}%</span>
                </div>
              </dd>
            </div>
          )}
        </dl>
      )}
    </header>
  );
}
