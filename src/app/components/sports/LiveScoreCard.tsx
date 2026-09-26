import React from 'react';
import { useNavigate } from 'react-router';
import { Play, Star } from 'lucide-react';
import { LiveMatch } from '@/app/data/sportsData';
import { formatKickoffLabel } from '@/app/services/matchTime';
import { Crest } from '@/app/components/ui/Crest';

interface LiveScoreCardProps {
  match: LiveMatch;
  isFavorite: boolean;
  onToggleFavorite: (match: LiveMatch) => void;
  onClick: (match: LiveMatch) => void;
}

const LIVE_SPORTS_WITH_STREAMS = new Set(['soccer', 'football']);

const LiveScoreCard: React.FC<LiveScoreCardProps> = ({ match, isFavorite, onToggleFavorite, onClick }) => {
  const navigate = useNavigate();
  /** True once there is a score worth showing. */
  const hasScore = match.status !== 'scheduled';
  /** Only surface a Watch link for in-play football. Other sports and
   *  scheduled/finished matches don't have a corresponding stream card. */
  const canWatch =
    LIVE_SPORTS_WITH_STREAMS.has(match.sport) &&
    (match.status === 'live' || match.status === 'halftime');

  /**
   * The live minute rides in the badge, so an in-play match shows both its
   * state and how far along it is without hunting for the time row.
   */
  const statusBadge = () => {
    switch (match.status) {
      case 'live':
        return (
          <span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-red-500/20 px-2 py-0.5">
            <span className="w-1.5 h-1.5 bg-red-500 rounded-full animate-pulse" />
            <span className="text-red-300 text-[10px] font-bold uppercase">
              Live{match.minute ? ` · ${match.minute}` : ''}
            </span>
          </span>
        );
      case 'halftime':
        return (
          <span className="shrink-0 whitespace-nowrap rounded-full bg-yellow-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-yellow-300">
            Half Time
          </span>
        );
      case 'final':
        return (
          <span className="shrink-0 whitespace-nowrap rounded-full bg-gray-400/15 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
            Final
          </span>
        );
      case 'scheduled':
        return (
          <span className="shrink-0 whitespace-nowrap rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-bold uppercase text-accent">
            Upcoming
          </span>
        );
    }
  };

  return (
    <div
      className="group relative cursor-pointer rounded-xl border border-border bg-surface p-5 transition-all hover:border-accent/30 hover:bg-surface-raised"
      onClick={() => onClick(match)}
    >
      {/* Top row */}
      <div className="mb-4 flex min-w-0 items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden sm:gap-2">
          {match.leagueLogo && (
            <img loading="lazy" decoding="async"
              src={match.leagueLogo}
              alt={match.league}
              className="h-4 w-4 shrink-0 object-contain"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          )}
          {match.countryLogo && (
            <img loading="lazy" decoding="async"
              src={match.countryLogo}
              alt="Country"
              className="h-4 w-4 shrink-0 object-contain"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          )}
          <span title={match.league} className="min-w-0 truncate text-[10px] font-bold uppercase tracking-wider text-white">{match.league}</span>
          <span className="shrink-0 text-white" aria-hidden="true">|</span>
          <span title={match.sport} className="shrink-0 truncate text-[10px] capitalize text-white">{match.sport}</span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {statusBadge()}
          <button
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(match);
            }}
            aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
            className="p-1 rounded-lg hover:bg-white/10 transition-colors"
          >
            <Star
              className={`w-4 h-4 transition-colors ${
                isFavorite ? 'text-yellow-400 fill-yellow-400' : 'text-white hover:text-gray-200'
              }`}
            />
          </button>
        </div>
      </div>

      {/* One-line context the provider carries — MMA weight class, F1
          session broadcast. Rendered only when the row actually has one. */}
      {match.note && (
        <p className="-mt-2 mb-3 truncate text-[11px] font-medium uppercase tracking-wide text-white/55">
          {match.note}
        </p>
      )}

      {/* Teams and scores */}
      <div className="space-y-3">
        {/* Home team */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <Crest src={match.homeLogo} alt={match.homeTeam} fallback={match.homeAbbr} bgColor={match.homeColor} size={36} />
            <span className="text-white font-medium text-sm truncate">{match.homeTeam}</span>
          </div>
          <span className={`text-2xl font-black tabular-nums ml-2 flex-shrink-0 ${
            hasScore && match.homeScore > match.awayScore ? 'text-white' : 'text-white'
          }`}>
            {hasScore ? match.homeScore : '–'}
          </span>
        </div>

        {/* Away team */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <Crest src={match.awayLogo} alt={match.awayTeam} fallback={match.awayAbbr} bgColor={match.awayColor} size={36} />
            <span className="text-white font-medium text-sm truncate">{match.awayTeam}</span>
          </div>
          <span className={`text-2xl font-black tabular-nums ml-2 flex-shrink-0 ${
            hasScore && match.awayScore > match.homeScore ? 'text-white' : 'text-white'
          }`}>
            {hasScore ? match.awayScore : '–'}
          </span>
        </div>
      </div>

      {/* Time bar — date and kickoff on the left, actions on the right.
          Watch jumps to /streams carrying the fixture so the streams page can
          try to auto-open the same match; Details opens the match centre. */}
      <div className="mt-4 border-t border-white/5 pt-3">
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 flex-1 truncate text-xs text-white">
            {formatKickoffLabel(match.kickoffAt) ?? 'Kickoff TBD'}
          </span>
          <span className="flex shrink-0 items-center gap-2">
            <span className="text-xs font-mono font-semibold text-accent">{match.time}</span>
          </span>
        </div>
        <div className="mt-2 flex items-center justify-end gap-2">
          {canWatch && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                // Carry the fixture over to the streams page. The streams
                // feed comes from a different provider whose IDs don't line
                // up with the scores feed, so we key on home/away/league.
                try {
                  sessionStorage.setItem(
                    'streams:open-fixture',
                    JSON.stringify({
                      homeTeam: match.homeTeam,
                      awayTeam: match.awayTeam,
                      league: match.league,
                    }),
                  );
                } catch {
                  /* storage may be unavailable — ignore, streams page will just list */
                }
                navigate('/streams');
              }}
              className="inline-flex items-center gap-1 rounded-md bg-emerald-500/20 px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-emerald-300 ring-1 ring-emerald-500/40 transition hover:bg-emerald-500/30 hover:text-emerald-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
            >
              <Play className="h-3 w-3 fill-current" />
              Watch
            </button>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClick(match);
            }}
            className="text-xs text-white transition-colors hover:text-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded px-1"
          >
            Details →
          </button>
        </div>
      </div>

    </div>
  );
};

export default LiveScoreCard;
