import React from 'react';
import { Star } from 'lucide-react';
import { LiveMatch } from '@/app/data/sportsData';
import { formatKickoffLabel } from '@/app/services/matchTime';

interface LiveScoreCardProps {
  match: LiveMatch;
  isFavorite: boolean;
  onToggleFavorite: (match: LiveMatch) => void;
  onClick: (match: LiveMatch) => void;
}

const LiveScoreCard: React.FC<LiveScoreCardProps> = ({ match, isFavorite, onToggleFavorite, onClick }) => {
  /** True once there is a score worth showing. */
  const hasScore = match.status !== 'scheduled';

  /**
   * The live minute rides in the badge, so an in-play match shows both its
   * state and how far along it is without hunting for the time row.
   */
  const statusBadge = () => {
    switch (match.status) {
      case 'live':
        return (
          <span className="flex items-center gap-1.5 px-2 py-0.5 bg-red-500/20 rounded-full">
            <span className="w-1.5 h-1.5 bg-red-500 rounded-full animate-pulse" />
            <span className="text-red-400 text-[10px] font-bold uppercase">
              Live{match.minute ? ` · ${match.minute}` : ''}
            </span>
          </span>
        );
      case 'halftime':
        return (
          <span className="px-2 py-0.5 bg-yellow-500/20 rounded-full text-yellow-400 text-[10px] font-bold uppercase">
            Half Time
          </span>
        );
      case 'final':
        return (
          <span className="px-2 py-0.5 bg-gray-500/20 rounded-full text-gray-400 text-[10px] font-bold uppercase">
            Final
          </span>
        );
      case 'scheduled':
        return (
          <span className="px-2 py-0.5 bg-accent/15 rounded-full text-accent text-[10px] font-bold uppercase">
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
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          {match.leagueLogo && (
            <img
              src={match.leagueLogo}
              alt={match.league}
              className="w-4 h-4 object-contain"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          )}
          {match.countryLogo && (
            <img
              src={match.countryLogo}
              alt="Country"
              className="w-4 h-4 object-contain"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          )}
          <span className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">{match.league}</span>
          <span className="text-gray-700">|</span>
          <span className="text-[10px] text-gray-500 capitalize">{match.sport}</span>
        </div>
        <div className="flex items-center gap-2">
          {statusBadge()}
          <button
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(match);
            }}
            className="p-1 rounded-lg hover:bg-white/10 transition-colors"
          >
            <Star
              className={`w-4 h-4 transition-colors ${
                isFavorite ? 'text-yellow-400 fill-yellow-400' : 'text-gray-600 hover:text-gray-400'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Teams and scores */}
      <div className="space-y-3">
        {/* Home team */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            {match.homeLogo ? (
              <div className="w-9 h-9 rounded-full flex items-center justify-center bg-surface-raised border border-border overflow-hidden flex-shrink-0">
                <img
                  src={match.homeLogo}
                  alt={match.homeTeam}
                  className="w-7 h-7 object-contain"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                    const parent = e.currentTarget.parentElement;
                    if (parent) {
                      parent.style.backgroundColor = match.homeColor;
                      parent.innerHTML = `<span class="text-white text-[10px] font-black">${match.homeAbbr}</span>`;
                    }
                  }}
                />
              </div>
            ) : (
              <div
                className="w-9 h-9 rounded-full flex items-center justify-center text-white text-[10px] font-bold flex-shrink-0"
                style={{ backgroundColor: match.homeColor }}
              >
                {match.homeAbbr}
              </div>
            )}
            <span className="text-white font-medium text-sm truncate">{match.homeTeam}</span>
          </div>
          <span className={`text-2xl font-black tabular-nums ml-2 flex-shrink-0 ${
            hasScore && match.homeScore > match.awayScore ? 'text-white' : 'text-gray-500'
          }`}>
            {hasScore ? match.homeScore : '–'}
          </span>
        </div>

        {/* Away team */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            {match.awayLogo ? (
              <div className="w-9 h-9 rounded-full flex items-center justify-center bg-surface-raised border border-border overflow-hidden flex-shrink-0">
                <img
                  src={match.awayLogo}
                  alt={match.awayTeam}
                  className="w-7 h-7 object-contain"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                    const parent = e.currentTarget.parentElement;
                    if (parent) {
                      parent.style.backgroundColor = match.awayColor;
                      parent.innerHTML = `<span class="text-white text-[10px] font-black">${match.awayAbbr}</span>`;
                    }
                  }}
                />
              </div>
            ) : (
              <div
                className="w-9 h-9 rounded-full flex items-center justify-center text-white text-[10px] font-bold flex-shrink-0"
                style={{ backgroundColor: match.awayColor }}
              >
                {match.awayAbbr}
              </div>
            )}
            <span className="text-white font-medium text-sm truncate">{match.awayTeam}</span>
          </div>
          <span className={`text-2xl font-black tabular-nums ml-2 flex-shrink-0 ${
            hasScore && match.awayScore > match.homeScore ? 'text-white' : 'text-gray-500'
          }`}>
            {hasScore ? match.awayScore : '–'}
          </span>
        </div>
      </div>

      {/* Time bar — date and kickoff on the left, the status clock on the right.
          Previously only `match.time` was rendered, with no date anywhere, so a
          fixture and a finished match were indistinguishable at a glance. */}
      <div className="mt-4 pt-3 border-t border-white/5 flex items-center justify-between gap-2">
        <span className="truncate text-xs text-gray-500">
          {formatKickoffLabel(match.kickoffAt) ?? 'Kickoff TBD'}
        </span>
        <span className="flex flex-shrink-0 items-center gap-2">
          <span className="text-accent text-xs font-mono font-semibold">{match.time}</span>
          <span className="text-gray-600 text-xs group-hover:text-accent transition-colors">Details →</span>
        </span>
      </div>

    </div>
  );
};

export default LiveScoreCard;
