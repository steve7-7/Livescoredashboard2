import React from 'react';
import { Star, ChevronRight } from 'lucide-react';
import { LiveMatch, UpcomingMatch, upcomingMatches } from '@/app/data/sportsData';
import { useFavoriteTeams } from '@/app/hooks/useFavoriteTeams';
import { matchInvolvesFavorite, nextFavoritesForMatch } from '@/app/services/matchAlerts';
import LiveScoreCard from './LiveScoreCard';
import { SectionHeading } from '../ui/SectionHeading';

interface MyMatchesProps {
  matches: LiveMatch[];
  onMatchClick: (match: LiveMatch) => void;
}

/**
 * Personalized dashboard section: live + upcoming matches for followed teams.
 * Renders nothing until the user follows at least one team.
 */
const MyMatches: React.FC<MyMatchesProps> = ({ matches, onMatchClick }) => {
  const { favorites, replaceFavorites } = useFavoriteTeams();

  if (favorites.length === 0) return null;

  const myLive = matches.filter((m) => matchInvolvesFavorite(m, favorites));
  const myUpcoming = upcomingMatches.filter((m) => matchInvolvesFavorite(m, favorites)).slice(0, 4);

  /** Starring a card follows/unfollows both teams of the match. */
  const toggleMatchTeams = (match: LiveMatch) => {
    replaceFavorites(nextFavoritesForMatch(favorites, match));
  };

  return (
    <section className="py-8" aria-label="My teams">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <SectionHeading
          title="My Teams"
          subtitle={`Following ${favorites.length} ${favorites.length === 1 ? 'team' : 'teams'}`}
          icon={<Star className="h-5 w-5 text-yellow-400" />}
        />

        {myLive.length === 0 && myUpcoming.length === 0 && (
          <div className="rounded-xl border border-border bg-surface p-6 text-center">
            <p className="text-sm text-text-secondary">
              {favorites.length === 0
                ? 'Tap ★ on any match card to follow a team — their games get pinned here and goal alerts start firing.'
                : 'None of your teams are playing right now. Follow more teams to build your feed.'}
            </p>
          </div>
        )}

        {myLive.length > 0 && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {myLive.map((match) => (
              <LiveScoreCard
                key={match.id}
                match={match}
                isFavorite={matchInvolvesFavorite(match, favorites)}
                onToggleFavorite={toggleMatchTeams}
                onClick={onMatchClick}
              />
            ))}
          </div>
        )}

        {myUpcoming.length > 0 && (
          <ul className="mt-4 divide-y divide-white/5 overflow-hidden rounded-xl border border-border bg-surface">
            {myUpcoming.map((match: UpcomingMatch) => (
              <li key={match.id} className="flex items-center gap-3 px-4 py-3">
                <span className="text-xs font-semibold uppercase tracking-wider text-text-tertiary">
                  {match.date}
                </span>
                <span className="truncate text-sm text-foreground">
                  {match.homeTeam} <span className="text-text-tertiary">vs</span> {match.awayTeam}
                </span>
                <span className="ml-auto text-xs text-text-tertiary">{match.time}</span>
                <ChevronRight className="h-4 w-4 text-text-tertiary" />
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
};

export default MyMatches;
