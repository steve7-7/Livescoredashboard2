// Match Centre score header: competition, status, teams, score and the
// match-info strip (venue, referee, weather, broadcast, win probabilities).

import { CalendarClock, Cloud, MapPin, Tv2, User } from 'lucide-react';
import type { LiveMatch } from '@/app/data/sportsData';
import type { EspnSummary } from '@/app/services/espnSummary';
import type { MatchDetailExtra } from '@/app/services/matchDetail';

interface Props {
  match: LiveMatch;
  summary: EspnSummary | null;
  detail: MatchDetailExtra | null;
}

function formatKickoff(kickoffAt?: string): string | null {
  if (!kickoffAt) return null;
  const d = new Date(kickoffAt);
  if (Number.isNaN(d.getTime())) return null;
  const date = d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  const time = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  return `${date} · ${time}`;
}

function StatusChip({ match, summary }: { match: LiveMatch; summary: EspnSummary | null }) {
  if (match.status === 'live' || match.status === 'halftime') {
    const label = match.status === 'halftime' ? 'HT' : (match.minute ? `${match.minute}'` : 'LIVE');
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500/15 px-3 py-1 text-xs font-bold text-red-400">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-400" />
        {label}
        {summary?.clock && match.status === 'live' && (
          <span className="font-mono font-semibold text-red-300">· {summary.clock}</span>
        )}
      </span>
    );
  }
  if (match.status === 'final') {
    return (
      <span className="inline-flex items-center rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-foreground">
        {summary?.statusDetail || 'FT'}
      </span>
    );
  }
  const kickoff = formatKickoff(match.kickoffAt);
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-accent/15 px-3 py-1 text-xs font-bold text-accent">
      <CalendarClock className="h-3.5 w-3.5" />
      {kickoff ?? match.time ?? 'Scheduled'}
    </span>
  );
}

function ScoreBlock({ match, summary }: { match: LiveMatch; summary: EspnSummary | null }) {
  const scheduled = match.status === 'scheduled';
  // Prefer the live ESPN scoreline when in play — it ticks with the poll.
  const home = summary ? summary.home.score : match.homeScore;
  const away = summary ? summary.away.score : match.awayScore;
  if (scheduled) {
    const kickoff = match.kickoffAt ? new Date(match.kickoffAt) : null;
    const timeLabel =
      kickoff && !Number.isNaN(kickoff.getTime())
        ? kickoff.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
        : (match.time ?? 'vs');
    return (
      <div className="px-2 text-center">
        <p className="font-mono text-2xl font-black text-foreground sm:text-3xl">{timeLabel}</p>
        <p className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {formatKickoff(match.kickoffAt)?.split('·')[0] ?? 'Scheduled'}
        </p>
      </div>
    );
  }
  return (
    <div className="px-2 text-center" aria-label={`Score: ${match.homeTeam} ${home}, ${match.awayTeam} ${away}`}>
      <p className="whitespace-nowrap font-mono text-4xl font-black tabular-nums text-foreground sm:text-5xl">
        {home} <span className="text-muted-foreground">-</span> {away}
      </p>
      {summary?.statusDetail && match.status === 'final' && (
        <p className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {summary.statusDetail}
        </p>
      )}
    </div>
  );
}

export function MatchScoreHeader({ match, summary, detail }: Props) {
  // Keep status, scores and clock on the same published summary, including
  // scheduled → live → final transitions between feed refreshes.
  match = summary?.statusState ? { ...match, status:
    summary.statusState === 'post' ? 'final' : summary.statusState === 'pre' ? 'scheduled' : 'live',
  } : match;
  const venue = detail?.venue ?? summary?.venue;
  const city = detail?.city ?? summary?.city;
  const metaItems: Array<{ icon: React.ReactNode; label: string; value: string }> = [];
  if (venue || city) {
    metaItems.push({
      icon: <MapPin className="h-3.5 w-3.5 text-accent" />,
      label: 'Venue',
      value: [venue, city].filter(Boolean).join(', '),
    });
  }
  if (detail?.referee) {
    metaItems.push({ icon: <User className="h-3.5 w-3.5 text-accent" />, label: 'Referee', value: detail.referee });
  }
  if (summary?.broadcast) {
    metaItems.push({ icon: <Tv2 className="h-3.5 w-3.5 text-accent" />, label: 'Broadcast', value: summary.broadcast });
  }
  if (detail?.forecast && (detail.forecast.temperature || detail.forecast.status)) {
    metaItems.push({
      icon: <Cloud className="h-3.5 w-3.5 text-accent" />,
      label: 'Weather',
      value: [detail.forecast.temperature, detail.forecast.status].filter(Boolean).join(', '),
    });
  }

  const probs = detail?.probabilities;
  const probTotal = probs ? probs.home + (probs.draw ?? 0) + probs.away : 0;

  return (
    <header className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5 sm:px-5">
        <p className="truncate text-xs font-bold uppercase tracking-wider text-muted-foreground">
          {summary?.leagueName ?? match.league}
        </p>
        <StatusChip match={match} summary={summary} />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 px-4 py-6 sm:px-6">
        <div className="min-w-0 text-center">
          {summary?.home.logo && (
            <img decoding="async" src={summary.home.logo} alt="" className="mx-auto mb-2 h-12 w-12 object-contain sm:h-14 sm:w-14" loading="lazy" />
          )}
          <p className="break-words text-base font-bold text-foreground sm:text-lg">
            {match.homeTeam}
          </p>
          <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Home</p>
        </div>
        <ScoreBlock match={match} summary={summary} />
        <div className="min-w-0 text-center">
          {summary?.away.logo && (
            <img decoding="async" src={summary.away.logo} alt="" className="mx-auto mb-2 h-12 w-12 object-contain sm:h-14 sm:w-14" loading="lazy" />
          )}
          <p className="break-words text-base font-bold text-foreground sm:text-lg">
            {match.awayTeam}
          </p>
          <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Away</p>
        </div>
      </div>

      {(metaItems.length > 0 || probs) && (
        <dl className="grid gap-x-6 gap-y-2 border-t border-border px-4 py-3 text-sm sm:grid-cols-2 sm:px-5">
          {metaItems.map((item) => (
            <div key={item.label} className="flex items-center gap-2">
              {item.icon}
              <dt className="shrink-0 text-xs text-muted-foreground">{item.label}</dt>
              <dd className="truncate text-xs font-semibold text-foreground">{item.value}</dd>
            </div>
          ))}
          {probs && probTotal > 0 && (
            <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
              <span className="shrink-0 text-xs text-muted-foreground">Win probability</span>
              <div
                className="flex h-2 flex-1 overflow-hidden rounded-full bg-white/5"
                role="img"
                aria-label={`Win probability: home ${Math.round((probs.home / probTotal) * 100)} percent, draw ${Math.round(((probs.draw ?? 0) / probTotal) * 100)} percent, away ${Math.round((probs.away / probTotal) * 100)} percent`}
              >
                <div className="h-full bg-emerald-400" style={{ width: `${(probs.home / probTotal) * 100}%` }} />
                {(probs.draw ?? 0) > 0 && (
                  <div className="h-full bg-slate-400" style={{ width: `${((probs.draw ?? 0) / probTotal) * 100}%` }} />
                )}
                <div className="h-full bg-sky-400" style={{ width: `${(probs.away / probTotal) * 100}%` }} />
              </div>
              <span className="shrink-0 font-mono text-[11px] font-semibold text-foreground">
                {Math.round((probs.home / probTotal) * 100)} / {Math.round(((probs.draw ?? 0) / probTotal) * 100)} / {Math.round((probs.away / probTotal) * 100)}
              </span>
            </div>
          )}
        </dl>
      )}
    </header>
  );
}
