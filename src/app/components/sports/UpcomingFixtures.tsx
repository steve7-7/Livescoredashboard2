import React, { useMemo } from 'react';
import { CalendarClock, MapPin } from 'lucide-react';
import { Sport, UpcomingMatch } from '@/app/data/sportsData';
import { useUpcomingMatches } from './UpcomingMatchesHook';

interface UpcomingFixturesProps {
  activeSport: Sport;
  searchQuery: string;
}

/**
 * Upcoming fixtures — the forward-looking half of the Match Center.
 *
 * `seoMeta` for /matches has always advertised "live scores, upcoming fixtures,
 * finished matches, statistics and league standings", but the page only ever
 * rendered live scores and standings. This section closes that gap and gives
 * `useUpcomingMatches()` — a complete, working hook that had no importers — its
 * consumer. Nothing new was written to talk to the API: the hook already polls
 * the `matches/upcoming` edge function every 60s and falls back to the seeded
 * demo fixtures when the network or Supabase config is unavailable, which is the
 * same contract every other section here follows.
 *
 * Matches are grouped by their `date` label rather than sorted, because the
 * labels are display strings ("Mar 7"), not comparable timestamps — sorting
 * them lexically would put "Mar 10" before "Mar 7". The hook returns fixtures
 * in date order, so first-appearance order is both correct and stable.
 */
const UpcomingFixtures: React.FC<UpcomingFixturesProps> = ({ activeSport, searchQuery }) => {
  // The hook now covers every configured board (tennis included); this
  // section filters its own rows by `activeSport` below.
  const { matches, source } = useUpcomingMatches();

  const groups = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    const filtered = matches.filter((match) => {
      if (activeSport !== 'all' && match.sport !== activeSport) return false;
      if (!query) return true;
      return (
        match.homeTeam.toLowerCase().includes(query) ||
        match.awayTeam.toLowerCase().includes(query) ||
        match.league.toLowerCase().includes(query)
      );
    });

    const byDate = new Map<string, UpcomingMatch[]>();
    filtered.forEach((match) => {
      const bucket = byDate.get(match.date);
      if (bucket) bucket.push(match);
      else byDate.set(match.date, [match]);
    });

    return Array.from(byDate, ([date, fixtures]) => ({ date, fixtures }));
  }, [matches, activeSport, searchQuery]);

  const total = groups.reduce((sum, group) => sum + group.fixtures.length, 0);

  return (
    <section id="upcoming-fixtures" className="py-12">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="section-title flex items-center gap-3 text-2xl text-foreground">
              <span className="h-8 w-1.5 rounded-full bg-accent" />
              Upcoming Fixtures
            </h2>
            <p className="mt-1 text-sm text-text-secondary">
              {source === 'loading' ? 'Checking the schedule…' : `${total} ${total === 1 ? 'fixture' : 'fixtures'} scheduled`}
            </p>
          </div>

          {/* Demo-vs-live provenance, so nobody mistakes seed data for a real
              schedule when the edge function is unreachable. */}
          {source === 'fallback-demo' && (
            <span className="inline-flex items-center gap-1.5 self-start rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold text-text-tertiary sm:self-auto">
              Demo schedule
            </span>
          )}
        </div>

        {source === 'loading' && total === 0 ? (
          <p role="status" className="py-12 text-center text-sm text-text-secondary">Loading upcoming fixtures…</p>
        ) : total > 0 ? (
          <div className="space-y-8">
            {groups.map((group) => (
              <div key={group.date}>
                <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-text-tertiary">
                  <CalendarClock className="h-4 w-4 text-accent" />
                  {group.date}
                </h3>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {group.fixtures.map((match) => (
                    <article
                      key={`${group.date}-${match.id}`}
                      className="flex flex-col rounded-2xl border border-white/10 bg-surface-raised p-5 transition-colors hover:border-accent/30"
                    >
                      <div className="flex items-center justify-between gap-3 text-xs">
                        <span className="truncate font-semibold text-accent">{match.league}</span>
                        <span className="shrink-0 font-medium text-text-tertiary">{match.time}</span>
                      </div>

                      <div className="mt-4 space-y-3">
                        {[
                          { name: match.homeTeam, abbr: match.homeAbbr, logo: match.homeLogo, color: match.homeColor },
                          { name: match.awayTeam, abbr: match.awayAbbr, logo: match.awayLogo, color: match.awayColor },
                        ].map((team, index) => (
                          <div key={`${team.abbr}-${index}`} className="flex items-center gap-3">
                            {team.logo ? (
                              <img decoding="async"
                                src={team.logo}
                                alt=""
                                className="h-7 w-7 shrink-0 rounded-full object-contain"
                                loading="lazy"
                              />
                            ) : (
                              <span
                                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/10 text-[10px] font-bold text-foreground"
                                style={team.color ? { backgroundColor: team.color } : undefined}
                              >
                                {team.abbr}
                              </span>
                            )}
                            <span className="truncate text-sm font-medium text-foreground">{team.name}</span>
                          </div>
                        ))}
                      </div>

                      {match.odds && (
                        <div className="mt-4 flex items-center gap-2 border-t border-white/10 pt-3 text-xs">
                          <span className="font-mono text-text-secondary">{match.odds.home}</span>
                          {match.odds.draw && (
                            <>
                              <span className="text-text-tertiary">·</span>
                              <span className="font-mono text-text-secondary">{match.odds.draw}</span>
                            </>
                          )}
                          <span className="text-text-tertiary">·</span>
                          <span className="font-mono text-text-secondary">{match.odds.away}</span>
                        </div>
                      )}

                      {match.venue && (
                        <p className="mt-3 flex items-center gap-1.5 text-xs text-text-tertiary">
                          <MapPin className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{match.venue}</span>
                        </p>
                      )}
                    </article>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="py-16 text-center">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-white/5">
              <CalendarClock className="h-8 w-8 text-text-tertiary" />
            </div>
            <p className="font-medium text-text-secondary">No upcoming fixtures</p>
            <p className="mt-1 text-sm text-text-tertiary">Try adjusting your filters or search query</p>
          </div>
        )}
      </div>
    </section>
  );
};

export default UpcomingFixtures;
