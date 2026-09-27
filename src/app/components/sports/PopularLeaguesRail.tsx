import React, { useMemo } from 'react';
import { Link } from 'react-router';
import { POPULAR_LEAGUES } from '@/app/data/popularLeagues';
import type { LiveMatch, Sport } from '@/app/data/sportsData';

interface PopularLeaguesRailProps {
  /** The current board feed — counts rows per league, like QuickLinks. */
  matches: LiveMatch[];
  /** The active sport filter; matching leagues light up. */
  activeSport?: Sport;
}

/**
 * The dashboard's left rail: a sticky Popular Leagues nav. Each row is a
 * shortcut to that league's scores page — the same destinations as Match
 * Center's QuickLinks cards — plus a quiet count of rows on the current
 * board so the nav feels alive. Leagues of the selected sport highlight.
 */
export function PopularLeaguesRail({ matches, activeSport = 'all' }: PopularLeaguesRailProps) {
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
    <nav
      aria-label="Popular leagues"
      className="rounded-xl border border-border bg-card p-4 lg:sticky lg:top-20"
    >
      <h3 className="mb-3 text-xs font-bold uppercase tracking-widest text-text-tertiary">
        Popular Leagues
      </h3>
      <ul className="space-y-1">
        {POPULAR_LEAGUES.map((league) => {
          const count = league.slugs.reduce((n, slug) => n + (counts.get(slug) ?? 0), 0);
          const highlighted = activeSport !== 'all' && league.sport === activeSport;
          return (
            <li key={league.name}>
              <Link
                to={league.href}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent ${
                  highlighted
                    ? 'bg-accent/10 text-accent'
                    : 'text-text-secondary hover:bg-surface hover:text-foreground'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="grid h-5 w-5 shrink-0 place-items-center rounded-md text-[6px] font-black text-white"
                  style={{ backgroundColor: league.color }}
                >
                  {league.name.length > 4 ? league.name.slice(0, 3) : league.name}
                </span>
                <span className="min-w-0 truncate">{league.name}</span>
                <span
                  aria-hidden="true"
                  className={`ml-auto shrink-0 text-[10px] font-semibold tabular-nums ${
                    count > 0 ? 'text-foreground' : 'text-text-tertiary'
                  }`}
                >
                  {count}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export default PopularLeaguesRail;
