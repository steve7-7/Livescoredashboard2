import React, { useEffect, useState } from 'react';
import { Loader2, Target } from 'lucide-react';
import { topScorers } from '@/app/data/sportsData';
import { fetchTopScorers, SCORER_LEAGUES, type TopScorerRow } from '@/app/services/espnScorers';
import { crestImageUrl } from '@/app/services/teamCrest';

function initials(name: string): string {
  const parts = (name || '?').trim().split(/\s+/);
  return ((parts[0]?.[0] || '?') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

const TopScorers: React.FC = () => {
  const [leagueSlug, setLeagueSlug] = useState(SCORER_LEAGUES[0].slug);
  const [rows, setRows] = useState<TopScorerRow[] | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setRows(null);
    const ref = SCORER_LEAGUES.find((l) => l.slug === leagueSlug) ?? SCORER_LEAGUES[0];
    fetchTopScorers(ref, 10).then((list) => {
      if (cancelled) return;
      setRows(list);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [leagueSlug]);

  const league = SCORER_LEAGUES.find((l) => l.slug === leagueSlug) ?? SCORER_LEAGUES[0];
  const live = rows && rows.length > 0;
  const usingFallback = !loading && !live;

  return (
    <section className="py-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="mb-6">
          <h2 className="text-2xl font-bold text-white flex items-center gap-3 mb-2">
            <Target className="w-6 h-6 text-accent" />
            Top Scorers
          </h2>
          <p className="text-white text-sm">Leading goal scorers, live from ESPN</p>
        </div>

        <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Top scorer leagues">
          {SCORER_LEAGUES.map((l) => (
            <button
              key={l.slug}
              role="tab"
              aria-selected={l.slug === leagueSlug}
              onClick={() => setLeagueSlug(l.slug)}
              className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${
                l.slug === leagueSlug
                  ? 'bg-accent text-background'
                  : 'border border-border bg-card text-foreground hover:bg-surface-raised'
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>

        <div className="bg-surface border border-white/5 rounded-xl overflow-hidden">
          <div className="px-4 py-4 sm:px-6 bg-white/5 border-b border-white/5 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-white font-bold text-lg">{league.label}</h3>
            <span className="text-xs text-white">
              {loading ? (
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading scorers…
                </span>
              ) : live ? (
                'Live'
              ) : (
                'Live data unavailable — cached snapshot'
              )}
            </span>
          </div>

          {loading ? (
            <div className="space-y-2 px-4 py-4 sm:px-6" aria-hidden="true">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-12 animate-pulse rounded bg-white/5" />
              ))}
            </div>
          ) : live ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[430px] sm:min-w-0">
                <thead>
                  <tr className="border-b border-white/5 bg-white/5">
                    <th className="px-3 py-2.5 text-left text-xs font-semibold text-white uppercase tracking-wider sm:px-6 sm:py-4">Rank</th>
                    <th className="px-3 py-2.5 text-left text-xs font-semibold text-white uppercase tracking-wider sm:px-6 sm:py-4">Player</th>
                    <th className="px-3 py-2.5 text-left text-xs font-semibold text-white uppercase tracking-wider sm:px-6 sm:py-4">Team</th>
                    <th className="px-3 py-2.5 text-center text-xs font-semibold text-white uppercase tracking-wider sm:px-6 sm:py-4">Apps</th>
                    <th className="hidden px-3 py-2.5 text-center text-xs font-semibold text-white uppercase tracking-wider sm:table-cell sm:px-6 sm:py-4">Assists</th>
                    <th className="px-3 py-2.5 text-center text-xs font-semibold text-white uppercase tracking-wider sm:px-6 sm:py-4">Goals</th>
                  </tr>
                </thead>
                <tbody>
                  {rows!.map((row) => (
                    <tr key={row.athleteId} className="border-b border-white/5 hover:bg-white/5 transition-all">
                      <td className="px-3 py-2.5 sm:px-6 sm:py-4">
                        <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-accent/20 text-accent font-bold text-sm">
                          {row.rank}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 sm:px-6 sm:py-4">
                        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                          <span className="relative flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent/20 text-xs font-bold text-accent sm:h-10 sm:w-10 sm:text-sm">
                            {initials(row.name)}
                            <img decoding="async"
                              src={row.headshot}
                              alt=""
                              loading="lazy"
                              className="absolute inset-0 h-full w-full bg-surface object-cover object-top"
                              onError={(e) => {
                                e.currentTarget.style.display = 'none';
                              }}
                            />
                          </span>
                          <p className="min-w-0 max-w-[9rem] truncate text-white font-semibold sm:max-w-none">{row.name}</p>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 sm:px-6 sm:py-4">
                        <div className="flex min-w-0 items-center gap-2">
                          {row.teamLogo ? (
                            <img decoding="async"
                              src={crestImageUrl(row.teamLogo, 20)}
                              alt=""
                              loading="lazy"
                              className="h-5 w-5 shrink-0 object-contain"
                              onError={(e) => {
                                e.currentTarget.style.display = 'none';
                              }}
                            />
                          ) : null}
                          <p className="min-w-0 max-w-[6.5rem] truncate text-white text-sm sm:max-w-none">{row.team}</p>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-center text-white text-sm sm:px-6 sm:py-4">{row.matches ?? '–'}</td>
                      <td className="hidden px-3 py-2.5 text-center text-white text-sm sm:table-cell sm:px-6 sm:py-4">{row.assists ?? '–'}</td>
                      <td className="px-3 py-2.5 text-center sm:px-6 sm:py-4">
                        <span className="inline-flex items-center justify-center px-3 py-1 bg-green-500/20 text-green-400 font-bold rounded-lg text-sm">
                          {row.goals}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : usingFallback ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[380px] sm:min-w-0">
                <thead>
                  <tr className="border-b border-white/5 bg-white/5">
                    <th className="px-3 py-2.5 text-left text-xs font-semibold text-white uppercase tracking-wider sm:px-6 sm:py-4">Rank</th>
                    <th className="px-3 py-2.5 text-left text-xs font-semibold text-white uppercase tracking-wider sm:px-6 sm:py-4">Player</th>
                    <th className="px-3 py-2.5 text-left text-xs font-semibold text-white uppercase tracking-wider sm:px-6 sm:py-4">Team</th>
                    <th className="hidden px-3 py-2.5 text-left text-xs font-semibold text-white uppercase tracking-wider sm:table-cell sm:px-6 sm:py-4">League</th>
                    <th className="px-3 py-2.5 text-center text-xs font-semibold text-white uppercase tracking-wider sm:px-6 sm:py-4">Goals</th>
                  </tr>
                </thead>
                <tbody>
                  {topScorers.map((scorer, i) => (
                    <tr key={scorer.id} className="border-b border-white/5 hover:bg-white/5 transition-all">
                      <td className="px-3 py-2.5 sm:px-6 sm:py-4">
                        <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-accent/20 text-accent font-bold text-sm">
                          {i + 1}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 sm:px-6 sm:py-4">
                        <p className="min-w-0 max-w-[9rem] truncate text-white font-semibold sm:max-w-none">{scorer.name}</p>
                      </td>
                      <td className="px-3 py-2.5 sm:px-6 sm:py-4">
                        <p className="min-w-0 max-w-[6.5rem] truncate text-white text-sm sm:max-w-none">{scorer.team}</p>
                      </td>
                      <td className="hidden px-3 py-2.5 sm:table-cell sm:px-6 sm:py-4">
                        <p className="text-white text-sm">{scorer.league}</p>
                      </td>
                      <td className="px-3 py-2.5 text-center sm:px-6 sm:py-4">
                        <span className="inline-flex items-center justify-center px-3 py-1 bg-green-500/20 text-green-400 font-bold rounded-lg text-sm">
                          {scorer.goals}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
};

export default TopScorers;
