import React, { useState, useEffect, useMemo } from 'react';
import { Filter, ArrowUpDown, Radio, Star } from 'lucide-react';
import { LiveMatch, Sport } from '@/app/data/sportsData';
import LiveScoreCard from './LiveScoreCard';
import { useFavoriteTeams } from '@/app/hooks/useFavoriteTeams';
import { matchInvolvesFavorite, nextFavoritesForMatch } from '@/app/services/matchAlerts';

/** Phones see this many compact rows before the list caps to a "Show all". */
const MOBILE_VISIBLE_COUNT = 6;

interface LiveScoresProps {
  matches: LiveMatch[];
  activeSport: Sport;
  searchQuery: string;
  onMatchClick: (match: LiveMatch) => void;
  /**
   * Where these matches came from (`useScoreSimulator().source`). Shown as a
   * badge whenever the feed is *not* the primary live API, so a rate-limited
   * primary that fell back to the stream listing — or to demo data — is visible
   * rather than silently passed off as live scores.
   */
  source?: string;
  /** The reason the current source was reached, when it is not the primary API. */
  sourceError?: string | null;
}

/** Badge copy for each non-primary source. `api-live` shows nothing. */
const SOURCE_NOTES: Record<string, { label: string; tone: string }> = {
  loading: {
    label: 'Checking live scores…',
    tone: 'border-border bg-surface text-text-secondary',
  },
  'espn-live': {
    label: 'Live via ESPN',
    tone: 'border-accent/30 bg-accent/10 text-accent',
  },
  'espn-day': {
    label: 'Viewing one day — auto-refresh off, use the day bar to step or go live',
    tone: 'border-white/10 bg-white/5 text-text-secondary',
  },
  'live-streams': {
    label: 'Live scores unavailable — showing matches from the live stream listing',
    tone: 'border-accent/30 bg-accent/10 text-accent',
  },
  'allsports-api': {
    label: 'Live via backup provider',
    tone: 'border-accent/30 bg-accent/10 text-accent',
  },
  cache: {
    label: 'Cached data — live feed unreachable',
    tone: 'border-white/10 bg-white/5 text-text-secondary',
  },
  'fallback-demo': {
    label: 'Demo data — no live source available',
    tone: 'border-yellow-500/30 bg-yellow-500/10 text-yellow-400',
  },
};

type SortOption = 'default' | 'league' | 'status';
type StatusFilter = 'all' | 'live' | 'halftime' | 'final' | 'scheduled';

/**
 * 18px team badge for the compact rows. The provider logo rides on top of a
 * colored initials chip (team color + abbreviation), so rows missing a crest
 * — or linking to a dead one — still read like the cards: an onError on the
 * img just reveals the chip underneath, no swap logic needed.
 */
const MiniLogo: React.FC<{
  src?: string;
  color?: string;
  fallback: string;
}> = ({ src, color, fallback }) => (
  <span
    className="relative flex h-[18px] w-[18px] shrink-0 items-center justify-center overflow-hidden rounded-full"
    style={{ backgroundColor: color || '#64748B' }}
    aria-hidden="true"
  >
    <span className="text-[7px] font-black text-white">{fallback.slice(0, 3).toUpperCase()}</span>
    {src && (
      <img
        loading="lazy"
        decoding="async"
        src={src}
        alt=""
        className="absolute inset-0 h-full w-full rounded-full bg-white/95 object-contain p-px"
        onError={(e) => {
          e.currentTarget.style.display = 'none';
        }}
      />
    )}
  </span>
);

/**
 * One-line board row for phone widths, where a grid of full cards turns a
 * busy slate into endless scrolling. Status rides on the left, the teams and
 * any provider context (note) in the middle, favoriting stays reachable —
 * tapping anywhere else opens the same match modal the cards do.
 */
const CompactScoreRow: React.FC<{
  match: LiveMatch;
  isFavorite: boolean;
  onToggleFavorite: (match: LiveMatch) => void;
  onClick: (match: LiveMatch) => void;
}> = ({ match, isFavorite, onToggleFavorite, onClick }) => {
  const showScore = match.status !== 'scheduled';
  const statusLabel =
    match.status === 'live'
      ? match.minute ?? match.time
      : match.status === 'halftime'
        ? 'HT'
        : match.status === 'final'
          ? 'FT'
          : match.time;
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onClick(match)}
      onKeyDown={(e) => {
        // A keypress on the nested Favorite button must not open the match.
        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onClick(match);
        }
      }}
      className="flex items-center gap-2.5 rounded-lg border border-border bg-surface px-3 py-2.5 text-left active:bg-surface-raised"
    >
      <span
        className={`w-14 shrink-0 text-[11px] font-bold tabular-nums ${
          match.status === 'live' ? 'text-accent-success' : 'text-text-tertiary'
        }`}
      >
        {statusLabel || '—'}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-[13px] font-semibold text-foreground">
          <MiniLogo src={match.homeLogo} color={match.homeColor} fallback={match.homeAbbr} />
          <span className="min-w-0 truncate">{match.homeTeam}</span>
          {showScore ? (
            <span className="shrink-0 tabular-nums text-accent">
              {match.homeScore}-{match.awayScore}
            </span>
          ) : (
            <span className="shrink-0 text-text-tertiary">v</span>
          )}
          <span className="min-w-0 truncate text-right">{match.awayTeam}</span>
          <MiniLogo src={match.awayLogo} color={match.awayColor} fallback={match.awayAbbr} />
        </span>
        <span className="mt-0.5 block truncate text-[10px] uppercase tracking-wide text-text-tertiary">
          {match.league}
          {match.note ? ` · ${match.note}` : ''}
        </span>
      </span>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleFavorite(match);
        }}
        aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
        className="shrink-0 rounded-md p-1.5 active:bg-white/10"
      >
        <Star
          className={`h-4 w-4 ${
            isFavorite ? 'fill-yellow-400 text-yellow-400' : 'text-text-tertiary'
          }`}
        />
      </button>
    </div>
  );
};

const LiveScores: React.FC<LiveScoresProps> = ({ matches, activeSport, searchQuery, onMatchClick, source, sourceError }) => {
  const [sortBy, setSortBy] = useState<SortOption>('default');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false);
  // The phone list caps itself by default; any filter/sort change collapses
  // it again so the top of the new result set is what you land on.
  const [mobileShowAll, setMobileShowAll] = useState(false);
  useEffect(() => {
    setMobileShowAll(false);
  }, [activeSport, searchQuery, statusFilter, showFavoritesOnly, sortBy]);
  const { favorites, replaceFavorites } = useFavoriteTeams();

  const isFavoriteMatch = (match: LiveMatch) => matchInvolvesFavorite(match, favorites);

  /** Starring a card follows/unfollows both teams of the match. */
  const toggleFavorite = (match: LiveMatch) => {
    replaceFavorites(nextFavoritesForMatch(favorites, match));
  };

  const sourceNote = source && source !== 'api-live' ? SOURCE_NOTES[source] : undefined;

  const filteredMatches = useMemo(() => {
    let result = [...matches];

    // Sport filter
    if (activeSport !== 'all') {
      result = result.filter((m) => m.sport === activeSport);
    }

    // Search filter
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      result = result.filter(
        (m) =>
          m.homeTeam.toLowerCase().includes(q) ||
          m.awayTeam.toLowerCase().includes(q) ||
          m.league.toLowerCase().includes(q) ||
          m.sport.toLowerCase().includes(q)
      );
    }

    // Status filter
    if (statusFilter !== 'all') {
      result = result.filter((m) => m.status === statusFilter);
    }

    // Favorites filter — matches involving any followed team
    if (showFavoritesOnly) {
      result = result.filter((m) => matchInvolvesFavorite(m, favorites));
    }

    // Sort
    if (sortBy === 'league') {
      result.sort((a, b) => a.league.localeCompare(b.league));
    } else if (sortBy === 'status') {
      const order = { live: 0, halftime: 1, scheduled: 2, final: 3 };
      result.sort((a, b) => order[a.status] - order[b.status]);
    } else {
      // Default: followed teams' matches first (stable sort keeps rest in order)
      result.sort((a, b) => Number(matchInvolvesFavorite(b, favorites)) - Number(matchInvolvesFavorite(a, favorites)));
    }

    return result;
  }, [matches, activeSport, searchQuery, statusFilter, showFavoritesOnly, sortBy, favorites]);

  return (
    <section id="live-scores" className="py-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        {/* Section header */}
        <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="section-title flex items-center gap-3 text-2xl text-foreground">
              <span className="h-8 w-1.5 rounded-full bg-accent" />
              Live Scores
            </h2>
            <p className="mt-1 text-sm text-text-secondary">
              {source === 'loading' && filteredMatches.length === 0 ? 'Loading match feed…' : `${filteredMatches.length} matches found`}
            </p>
            {sourceNote && (
              <p
                role="status"
                className={`mt-2 inline-flex items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-semibold ${sourceNote.tone}`}
              >
                <Radio className="h-3 w-3 shrink-0" />
                {sourceNote.label}
              </p>
            )}
            {source === 'fallback-demo' && sourceError && (
              <p className="mt-1 text-xs text-text-tertiary">{sourceError}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Status filters */}
            {(['all', 'live', 'halftime', 'scheduled', 'final'] as StatusFilter[]).map((status) => (
              <button
                key={status}
                onClick={() => setStatusFilter(status)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all capitalize ${
                  statusFilter === status
                    ? 'bg-accent/20 text-accent border border-accent/30'
                    : 'bg-white/5 text-white border border-transparent hover:bg-white/10'
                }`}
              >
                {status === 'all' ? 'All' : status === 'halftime' ? 'Half Time' : status}
              </button>
            ))}

            <div className="w-px h-6 bg-white/10 mx-1" />

            {/* Favorites toggle */}
            <button
              onClick={() => setShowFavoritesOnly(!showFavoritesOnly)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all flex items-center gap-1.5 ${
                showFavoritesOnly
                  ? 'bg-yellow-500/20 text-yellow-400 border border-yellow-500/30'
                  : 'bg-white/5 text-white border border-transparent hover:bg-white/10'
              }`}
            >
              <Filter className="w-3 h-3" />
              Favorites
            </button>

            {/* Sort */}
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-surface text-white border border-white/10 focus:outline-none focus:border-accent/30 cursor-pointer"
              style={{ colorScheme: 'dark' }}
            >
              <option value="default">Default</option>
              <option value="league">By League</option>
              <option value="status">By Status</option>
            </select>

          </div>
        </div>

        {/* Board — full cards from `sm` up; on phones a dense row list that
            shows the first handful and expands on request. */}
        {source === 'loading' && filteredMatches.length === 0 ? (
          <div className="space-y-3" aria-label="Loading live scores" role="status">
            <div className="h-20 animate-pulse rounded-xl border border-border bg-surface" />
            <div className="h-20 animate-pulse rounded-xl border border-border bg-surface" />
          </div>
        ) : filteredMatches.length > 0 ? (
          <>
            <div className="flex flex-col gap-1.5 sm:hidden" data-testid="board-compact-list">
              {(mobileShowAll ? filteredMatches : filteredMatches.slice(0, MOBILE_VISIBLE_COUNT)).map(
                (match) => (
                  <CompactScoreRow
                    key={match.id}
                    match={match}
                    isFavorite={isFavoriteMatch(match)}
                    onToggleFavorite={toggleFavorite}
                    onClick={onMatchClick}
                  />
                )
              )}
              {filteredMatches.length > MOBILE_VISIBLE_COUNT && (
                <button
                  type="button"
                  onClick={() => setMobileShowAll((prev) => !prev)}
                  className="mt-1 rounded-lg border border-border bg-surface px-3 py-2.5 text-xs font-bold text-accent active:bg-surface-raised"
                >
                  {mobileShowAll
                    ? 'Show less'
                    : `Show all ${filteredMatches.length} matches`}
                </button>
              )}
            </div>
            <div
              className="hidden grid-cols-1 gap-4 sm:grid sm:grid-cols-2 lg:grid-cols-3"
              data-testid="board-cards"
            >
              {filteredMatches.map((match) => (
                <LiveScoreCard
                  key={match.id}
                  match={match}
                  isFavorite={isFavoriteMatch(match)}
                  onToggleFavorite={toggleFavorite}
                  onClick={onMatchClick}
                />
              ))}
            </div>
          </>
        ) : (
          <div className="text-center py-16">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-white/5 flex items-center justify-center mb-4">
              <ArrowUpDown className="w-8 h-8 text-white" />
            </div>
            <p className="text-gray-200 font-medium">No matches found</p>
            <p className="text-white text-sm mt-1">Try adjusting your filters or search query</p>
          </div>
        )}
      </div>
    </section>
  );
};

export default LiveScores;
