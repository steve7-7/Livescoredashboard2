import { Star } from 'lucide-react';
import { Link } from 'react-router';
import type { LiveMatch, Sport } from '@/app/data/sportsData';
import { useFavoriteTeams } from '@/app/hooks/useFavoriteTeams';
import { matchInvolvesFavorite } from '@/app/services/matchAlerts';
import { formatKickoffLabel } from '@/app/services/matchTime';

const MAX_TEAMS = 4;

interface Props {
  matches: LiveMatch[];
  activeSport: Sport;
}

function timestamp(match: LiveMatch): number {
  const value = match.kickoffAt ? new Date(match.kickoffAt).getTime() : Number.NaN;
  return Number.isFinite(value) ? value : Number.NaN;
}

/** Next fixture and latest completed score for the user's followed teams. */
export function FavoriteTeamsSnapshotRail({ matches, activeSport }: Props) {
  const { favorites } = useFavoriteTeams();
  const scopedMatches = matches.filter((match) => activeSport === 'all' || match.sport === activeSport);

  return (
    <section aria-labelledby="favorite-teams-snapshot-heading" className="rounded-xl border border-border bg-card p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 id="favorite-teams-snapshot-heading" className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-text-tertiary">
          <Star className="h-3.5 w-3.5 text-yellow-400" aria-hidden="true" /> Favorite teams
        </h3>
        <Link to="/matches" className="shrink-0 text-xs font-bold text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
          All matches
        </Link>
      </div>

      {!favorites.length ? (
        <p className="text-xs leading-5 text-text-tertiary">Follow teams with the star on a match card to see their next fixture and latest result here.</p>
      ) : (
        <ul className="space-y-3">
          {favorites.slice(0, MAX_TEAMS).map((team) => {
            const teamMatches = scopedMatches.filter((match) => matchInvolvesFavorite(match, [team]));
            const upcoming = teamMatches
              .filter((match) => match.status === 'scheduled')
              .sort((a, b) => {
                const aTime = timestamp(a);
                const bTime = timestamp(b);
                if (Number.isNaN(aTime)) return Number.isNaN(bTime) ? 0 : 1;
                if (Number.isNaN(bTime)) return -1;
                return aTime - bTime;
              })[0];
            const latest = teamMatches
              .filter((match) => match.status === 'final')
              .sort((a, b) => {
                const aTime = timestamp(a);
                const bTime = timestamp(b);
                if (Number.isNaN(aTime)) return Number.isNaN(bTime) ? 0 : 1;
                if (Number.isNaN(bTime)) return -1;
                return bTime - aTime;
              })[0];

            return (
              <li key={team} className="border-b border-border/70 pb-3 last:border-0 last:pb-0">
                <p className="truncate text-xs font-bold text-foreground">{team}</p>
                {upcoming ? (
                  <p className="mt-1 text-[10px] leading-4 text-text-secondary">
                    <span className="font-semibold text-accent">Next:</span> {upcoming.homeTeam} vs {upcoming.awayTeam}
                    <span className="block text-text-tertiary">{formatKickoffLabel(upcoming.kickoffAt) ?? upcoming.time} · {upcoming.league}</span>
                  </p>
                ) : (
                  <p className="mt-1 text-[10px] leading-4 text-text-tertiary">No upcoming fixture in the current feed.</p>
                )}
                {latest ? (
                  <p className="mt-1 text-[10px] leading-4 text-text-secondary">
                    <span className="font-semibold">Last:</span> {latest.homeTeam} {latest.homeScore}–{latest.awayScore} {latest.awayTeam}
                    <span className="block text-text-tertiary">Final · {latest.league}</span>
                  </p>
                ) : (
                  <p className="mt-1 text-[10px] leading-4 text-text-tertiary">No latest result in the current feed.</p>
                )}
              </li>
            );
          })}
          {favorites.length > MAX_TEAMS && (
            <li className="text-[10px] text-text-tertiary">Showing {MAX_TEAMS} of {favorites.length} followed teams.</li>
          )}
        </ul>
      )}
    </section>
  );
}

export default FavoriteTeamsSnapshotRail;
