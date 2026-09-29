import { useMemo } from 'react';
import { Link } from 'react-router';
import { ArrowRight, CalendarClock } from 'lucide-react';
import type { LiveMatch, Sport } from '@/app/data/sportsData';
import { formatKickoffLabel } from '@/app/services/matchTime';

const MAX_FIXTURES = 4;

interface Props {
  matches: LiveMatch[];
  activeSport: Sport;
  source?: string;
}

function kickoffTimestamp(match: LiveMatch): number {
  if (!match.kickoffAt) return Number.POSITIVE_INFINITY;
  const timestamp = new Date(match.kickoffAt).getTime();
  return Number.isFinite(timestamp) ? timestamp : Number.POSITIVE_INFINITY;
}

/** Next scheduled events from the same feed as the dashboard score cards. */
export function UpcomingKickoffsRail({ matches, activeSport, source }: Props) {
  const fixtures = useMemo(() => matches
    .filter((match) => match.status === 'scheduled' && (activeSport === 'all' || match.sport === activeSport))
    .sort((a, b) => kickoffTimestamp(a) - kickoffTimestamp(b))
    .slice(0, MAX_FIXTURES), [matches, activeSport]);
  const sourceNote = source === 'fallback-demo' ? 'Demo schedule' : source === 'cache' ? 'Cached schedule' : null;

  return (
    <section aria-labelledby="upcoming-kickoffs-heading" className="rounded-xl border border-border bg-card p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 id="upcoming-kickoffs-heading" className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-text-tertiary">
          <CalendarClock className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
          Upcoming kickoffs
        </h3>
        {sourceNote && <span className="shrink-0 text-[10px] font-semibold text-yellow-300">{sourceNote}</span>}
      </div>

      {fixtures.length ? (
        <ul className="space-y-3">
          {fixtures.map((match) => (
            <li key={`${match.sport}:${match.league}:${match.id}`} className="min-w-0 border-b border-border/70 pb-3 last:border-0 last:pb-0">
              <p className="truncate text-xs font-semibold text-foreground" title={`${match.homeTeam} vs ${match.awayTeam}`}>
                {match.homeTeam} <span className="font-normal text-text-tertiary">vs</span> {match.awayTeam}
              </p>
              <p className="mt-1 truncate text-[10px] text-text-secondary" title={match.league}>{match.league}</p>
              <p className="mt-1 flex items-center gap-1.5 text-[10px] font-semibold tabular-nums text-accent">
                <CalendarClock className="h-3 w-3 shrink-0" aria-hidden="true" />
                <time dateTime={match.kickoffAt}>
                  {formatKickoffLabel(match.kickoffAt) ?? match.time ?? 'Kickoff time TBD'}
                </time>
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs leading-5 text-text-tertiary">No upcoming fixtures in the current score feed.</p>
      )}

      <Link to="/matches" className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
        All matches <ArrowRight className="h-3 w-3" aria-hidden="true" />
      </Link>
    </section>
  );
}

export default UpcomingKickoffsRail;
