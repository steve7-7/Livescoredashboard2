import React from 'react';
import { Link } from 'react-router';
import { POPULAR_LEAGUES } from '@/app/data/popularLeagues';

/**
 * The dashboard's left rail: a sticky Popular Leagues nav. Each row is a
 * shortcut to that league's scores page — the same destinations as Match
 * Center's QuickLinks cards, in the app's own design language.
 */
export function PopularLeaguesRail() {
  return (
    <nav
      aria-label="Popular leagues"
      className="rounded-xl border border-border bg-card p-4 lg:sticky lg:top-20"
    >
      <h3 className="mb-3 text-xs font-bold uppercase tracking-widest text-text-tertiary">
        Popular Leagues
      </h3>
      <ul className="space-y-1">
        {POPULAR_LEAGUES.map((league) => (
          <li key={league.name}>
            <Link
              to={league.href}
              className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-text-secondary transition-colors hover:bg-surface hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
            >
              <span
                aria-hidden="true"
                className="grid h-5 w-5 shrink-0 place-items-center rounded-md text-[6px] font-black text-white"
                style={{ backgroundColor: league.color }}
              >
                {league.name.length > 4 ? league.name.slice(0, 3) : league.name}
              </span>
              <span className="min-w-0 truncate">{league.name}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export default PopularLeaguesRail;
