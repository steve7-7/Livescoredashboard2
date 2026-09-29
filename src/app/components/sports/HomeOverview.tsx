import React from 'react';
import { Link } from 'react-router';
import { ArrowRight, Radio } from 'lucide-react';
import type { LiveMatch } from '@/app/data/sportsData';
import { matchInvolvesFavorite, nextFavoritesForMatch } from '@/app/services/matchAlerts';
import { useFavoriteTeams } from '@/app/hooks/useFavoriteTeams';
import { CompactScoreRow } from './CompactScoreRow';
import { PopularLeagueCards } from './PopularLeagueCards';

interface HomeOverviewProps {
  matches: LiveMatch[];
  source: string;
  onMatchClick: (match: LiveMatch) => void;
}

const isInPlay = (match: LiveMatch) => match.status === 'live' || match.status === 'halftime';

/** Soonest kickoff first; matches with no kickoff sort last. */
function byKickoffAsc(a: LiveMatch, b: LiveMatch): number {
  const aTime = a.kickoffAt ? new Date(a.kickoffAt).getTime() : Number.POSITIVE_INFINITY;
  const bTime = b.kickoffAt ? new Date(b.kickoffAt).getTime() : Number.POSITIVE_INFINITY;
  return aTime - bTime;
}

/** Most recently kicked off first. */
function byKickoffDesc(a: LiveMatch, b: LiveMatch): number {
  const aTime = a.kickoffAt ? new Date(a.kickoffAt).getTime() : 0;
  const bTime = b.kickoffAt ? new Date(b.kickoffAt).getTime() : 0;
  return bTime - aTime;
}

/** Rows shown per panel in the top snapshot; the full board is below. */
const SNAPSHOT_ROWS = 3;

/**
 * The homepage's match snapshot: Live | Upcoming | Finished panels of the
 * shared match row cards. Top headlines moved to the dashboard's right rail
 * (TopHeadlinesRail). The section id `match-snapshot` is what the hero's
 * "Explore live matches" button jumps to.
 */
export function HomeOverview({ matches, source, onMatchClick }: HomeOverviewProps) {
  const { favorites, replaceFavorites } = useFavoriteTeams();
  const demo = source === 'fallback-demo';
  const cached = source === 'cache';
  const checking = source === 'loading';
  const sourceBadge = demo ? ('demo' as const) : cached ? ('cached' as const) : undefined;

  /** Starring a row follows/unfollows both teams of the match. */
  const toggleFavorite = (match: LiveMatch) => {
    replaceFavorites(nextFavoritesForMatch(favorites, match));
  };

  const live = matches.filter(isInPlay).slice(0, SNAPSHOT_ROWS);
  const upcoming = matches
    .filter((match) => match.status === 'scheduled')
    .sort(byKickoffAsc)
    .slice(0, SNAPSHOT_ROWS);
  const finished = matches
    .filter((match) => match.status === 'final')
    .sort(byKickoffDesc)
    .slice(0, SNAPSHOT_ROWS);
  const panels = [
    {
      key: 'live',
      title: 'Live Now',
      matches: live,
      empty: 'No matches in play right now',
      live: true,
    },
    {
      key: 'upcoming',
      title: 'Upcoming',
      matches: upcoming,
      empty: 'No upcoming fixtures',
      live: false,
    },
    {
      key: 'finished',
      title: 'Finished',
      matches: finished,
      empty: 'No finished matches yet',
      live: false,
    },
  ] as const;
  const nothingAtAll = live.length === 0 && upcoming.length === 0 && finished.length === 0;

  return (
    <section id="match-snapshot" aria-label="Latest matches and headlines" className="scroll-mt-24">
      <div className="mx-auto max-w-7xl border-b border-white/10 px-4 py-10 sm:px-6 lg:py-12">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Radio className="h-5 w-5 text-accent-success" aria-hidden="true" />
            <h2 className="font-display text-2xl font-semibold uppercase tracking-wide text-foreground">Live matches</h2>
          </div>
          {(demo || cached) && (
            <span className="rounded-full border border-yellow-500/30 bg-yellow-500/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-yellow-300">
              {demo ? 'Demo scores' : 'Cached scores'}
            </span>
          )}
        </div>

        {/* League shortcuts ride directly under the section header, in the
            same card chrome as the match panels below. */}
        <PopularLeagueCards matches={matches} />

        {checking && nothingAtAll ? (
          <div role="status" aria-label="Checking matches" className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, index) => (
              <div key={index} className="space-y-1.5 rounded-xl border border-border bg-card p-3">
                <div className="h-14 animate-pulse rounded-lg bg-white/5" />
                <div className="h-14 animate-pulse rounded-lg bg-white/5" />
              </div>
            ))}
          </div>
        ) : nothingAtAll ? (
          <div className="flex min-h-44 flex-col items-center justify-center rounded-xl border border-border bg-card px-5 py-8 text-center">
            <Radio className="h-7 w-7 text-text-tertiary" aria-hidden="true" />
            <p className="mt-3 text-sm font-semibold text-foreground">No matches in play right now</p>
            <p className="mt-1 text-xs leading-5 text-text-tertiary">Upcoming fixtures and recent results are in Match Center.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {panels.map((panel) => (
              <div
                key={panel.key}
                className="overflow-hidden rounded-xl border border-border bg-card"
              >
                <div className="flex items-center gap-2 border-b border-white/10 px-3 py-2.5">
                  {panel.live && (
                    <span className="h-2 w-2 animate-pulse rounded-full bg-accent-success" aria-hidden="true" />
                  )}
                  <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">{panel.title}</h3>
                  <span className="ml-auto text-[10px] tabular-nums text-text-tertiary">
                    {panel.matches.length} {panel.matches.length === 1 ? 'match' : 'matches'}
                  </span>
                </div>
                {panel.matches.length > 0 ? (
                  <div className="flex flex-col gap-1.5 p-2 sm:p-2.5">
                    {panel.matches.map((match) => (
                      <CompactScoreRow
                        key={match.id}
                        testId={`home-overview-${panel.key}-row-${match.id}`}
                        match={match}
                        isFavorite={matchInvolvesFavorite(match, favorites)}
                        onToggleFavorite={toggleFavorite}
                        onClick={onMatchClick}
                        homepage
                        sourceBadge={sourceBadge}
                      />
                    ))}
                  </div>
                ) : (
                  <p className="px-4 py-6 text-center text-xs text-text-tertiary">{panel.empty}</p>
                )}
              </div>
            ))}
          </div>
        )}

        <Link to="/matches" className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-accent-deep px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-accent-deep/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
          View all live scores <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>

      </div>
    </section>
  );
}

export default HomeOverview;
