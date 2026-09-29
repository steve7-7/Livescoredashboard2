import React, { useMemo } from 'react';
import { Link } from 'react-router';
import { LeagueLogo, feedLeagueLogo } from './LeagueLogo';
import { POPULAR_LEAGUES } from '@/app/data/popularLeagues';
import type { LiveMatch } from '@/app/data/sportsData';
import { useSportFilter } from '@/app/hooks/useSportFilter';

interface PopularLeagueCardsProps {
  /** The current board feed — counts rows per league, like the old rail. */
  matches: LiveMatch[];
}

/**
 * The dashboard's Popular Leagues, sitting directly under the "Live matches"
 * header as a row of cards. The cards share the match panels' chrome
 * (rounded card, border, muted header area) and carry exactly the rail's
 * data: the league mark, its scores-page link, a live count of rows on the
 * current board, and the selected-sport highlight. On phones the row
 * scrolls sideways; from lg up it settles into a six-column grid.
 */
export function PopularLeagueCards({ matches }: PopularLeagueCardsProps) {
  // The active sport filter drives the highlight, same as the rail did.
  const { sport: activeSport } = useSportFilter();

  // One pass over the feed, per-league tally keyed by ESPN board slug.
  const counts = useMemo(() => {
    const bySlug = new Map<string, number>();
    for (const match of matches) {
      if (match.espnLeagueSlug) {
        bySlug.set(match.espnLeagueSlug, (bySlug.get(match.espnLeagueSlug) ?? 0) + 1);
      }
    }
    return bySlug;
  }, [matches]);

  return (
    <nav aria-label="Popular leagues" className="mb-5">
      <h3 className="mb-2 text-xs font-bold uppercase tracking-widest text-text-tertiary">
        Popular Leagues
      </h3>
      <div
        role="region"
        aria-label="Popular league shortcuts"
        tabIndex={0}
        data-testid="popular-league-cards"
        className="-mx-4 flex snap-x gap-3 overflow-x-auto overscroll-x-contain px-4 pb-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent sm:-mx-6 sm:px-6 lg:mx-0 lg:grid lg:grid-cols-6 lg:overflow-visible lg:px-0"
      >
        {POPULAR_LEAGUES.map((league) => {
          const count = league.slugs.reduce((n, slug) => n + (counts.get(slug) ?? 0), 0);
          const highlighted = activeSport !== 'all' && league.sport === activeSport;
          return (
            <Link
              key={league.name}
              to={league.href}
              aria-label={`${league.name} — ${count} ${count === 1 ? 'match' : 'matches'} on the board`}
              className={`group flex w-36 shrink-0 snap-start flex-col items-center gap-2 rounded-xl border p-4 text-center transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent lg:w-auto lg:shrink ${
                highlighted
                  ? 'border-accent/40 bg-accent/10'
                  : 'border-border bg-card hover:border-accent/30 hover:bg-surface-raised'
              }`}
            >
              <LeagueLogo league={league} feedLogo={feedLeagueLogo(league, matches)} size={48} />
              <span className={`w-full truncate text-xs font-semibold ${highlighted ? 'text-accent' : 'text-foreground'}`}>
                {league.name}
              </span>
              <span
                className={`text-[10px] font-semibold tabular-nums ${count > 0 ? 'text-text-secondary' : 'text-text-tertiary'}`}
              >
                {count} {count === 1 ? 'match' : 'matches'}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

export default PopularLeagueCards;
