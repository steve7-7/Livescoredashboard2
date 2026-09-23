import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, Loader2 } from 'lucide-react';
import { Standing } from '@/app/data/sportsData';
import {
  fetchLeagueTable,
  TABLE_LEAGUES,
  type LeagueTable,
  type StandingRow,
} from '@/app/services/espnStandings';

interface StandingsProps {
  /** Cached snapshot shown only when the live table is unreachable. */
  standings: Standing[];
}

type TableRow = Pick<
  StandingRow,
  'rank' | 'team' | 'abbr' | 'logo' | 'played' | 'won' | 'drawn' | 'lost' | 'otl' | 'gf' | 'ga' | 'gd' | 'points' | 'zone' | 'zoneColor'
> & { color?: string };

function fallbackRows(standings: Standing[]): TableRow[] {
  return standings.map((s) => ({
    rank: s.rank,
    team: s.team,
    abbr: s.abbr,
    played: s.wins + s.losses + (s.draws || 0),
    won: s.wins,
    drawn: s.draws || 0,
    lost: s.losses,
    gf: s.gf,
    ga: s.ga,
    gd: s.gf - s.ga,
    points: s.points,
    color: s.color,
  }));
}

function ZoneLegend({ rows }: { rows: TableRow[] }) {
  const zones = useMemo(() => {
    const seen = new Map<string, string>();
    for (const row of rows) {
      if (row.zone && row.zoneColor && !seen.has(row.zone)) seen.set(row.zone, row.zoneColor);
    }
    return [...seen.entries()];
  }, [rows]);
  if (zones.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 px-6 py-3 text-xs text-white">
      {zones.map(([zone, color]) => (
        <span key={zone} className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: color }} />
          {zone}
        </span>
      ))}
    </div>
  );
}

const Standings: React.FC<StandingsProps> = ({ standings }) => {
  const [leagueSlug, setLeagueSlug] = useState(TABLE_LEAGUES[0].slug);
  const [table, setTable] = useState<LeagueTable | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setTable(null);
    const ref = TABLE_LEAGUES.find((l) => l.slug === leagueSlug) ?? TABLE_LEAGUES[0];
    fetchLeagueTable(ref).then((t) => {
      if (cancelled) return;
      setTable(t);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [leagueSlug]);

  const league = TABLE_LEAGUES.find((l) => l.slug === leagueSlug) ?? TABLE_LEAGUES[0];
  // Hockey tables have no draws — the D slot shows overtime losses instead
  // (the parser fills `otl` from OTLosses/otLosses for those boards).
  const isHockey = league.sportPath === 'hockey';
  const live = table && table.rows.length > 0;
  // The cached snapshot only covers the Premier League — other leagues with
  // no live table show an honest unavailable note instead of wrong data.
  const usingFallback = !loading && !live && leagueSlug === TABLE_LEAGUES[0].slug && standings.length > 0;
  const rows: TableRow[] | null = live ? table.rows : usingFallback ? fallbackRows(standings) : null;

  return (
    <section id="standings" className="py-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="mb-6">
          <h2 className="section-title flex items-center gap-3 text-2xl text-foreground mb-2">
            <BarChart3 className="w-6 h-6 text-accent" />
            Standings
          </h2>
          <p className="text-white text-sm">League tables and rankings, live from ESPN</p>
        </div>

        <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="League tables">
          {TABLE_LEAGUES.map((l) => (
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
          <div className="px-6 py-4 bg-white/5 border-b border-white/5 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-white font-bold text-lg">{league.label}</h3>
            <span className="text-xs text-white">
              {loading ? (
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading table…
                </span>
              ) : live ? (
                `${table.seasonLabel} · Live`
              ) : usingFallback ? (
                'Live table unavailable — cached snapshot'
              ) : (
                'Table unavailable'
              )}
            </span>
          </div>

          {rows ? (
            <>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-white/5 bg-white/[2%]">
                      <th className="px-6 py-3 text-left text-xs font-semibold text-white uppercase tracking-wider">Pos</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-white uppercase tracking-wider">Team</th>
                      <th className="px-6 py-3 text-center text-xs font-semibold text-white uppercase tracking-wider">P</th>
                      <th className="px-6 py-3 text-center text-xs font-semibold text-white uppercase tracking-wider">W</th>
                      <th className="px-6 py-3 text-center text-xs font-semibold text-white uppercase tracking-wider">{isHockey ? 'OT' : 'D'}</th>
                      <th className="px-6 py-3 text-center text-xs font-semibold text-white uppercase tracking-wider">L</th>
                      <th className="px-6 py-3 text-center text-xs font-semibold text-white uppercase tracking-wider">GF</th>
                      <th className="px-6 py-3 text-center text-xs font-semibold text-white uppercase tracking-wider">GA</th>
                      <th className="px-6 py-3 text-center text-xs font-semibold text-white uppercase tracking-wider">GD</th>
                      <th className="px-6 py-3 text-center text-xs font-semibold text-white uppercase tracking-wider">Pts</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={`${row.rank}-${row.team}`} className="border-b border-white/5 hover:bg-white/5 transition-all">
                        <td className="px-6 py-3">
                          <span className="inline-flex items-center gap-1.5">
                            {row.zoneColor ? (
                              <span
                                className="h-5 w-1 rounded-full"
                                style={{ backgroundColor: row.zoneColor }}
                                title={row.zone}
                              />
                            ) : null}
                            <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-accent/20 text-accent font-bold text-xs">
                              {row.rank}
                            </span>
                          </span>
                        </td>
                        <td className="px-6 py-3">
                          <div className="flex items-center gap-2">
                            {row.logo ? (
                              <img decoding="async"
                                src={row.logo}
                                alt=""
                                loading="lazy"
                                className="h-6 w-6 shrink-0 object-contain"
                                onError={(e) => {
                                  e.currentTarget.style.display = 'none';
                                }}
                              />
                            ) : (
                              <div className="w-2 h-2 rounded-full" style={{ backgroundColor: row.color || '#64748B' }} />
                            )}
                            <p className="text-white font-semibold text-sm">{row.team}</p>
                          </div>
                        </td>
                        <td className="px-6 py-3 text-center text-white text-sm">{row.played}</td>
                        <td className="px-6 py-3 text-center text-white text-sm">{row.won}</td>
                        <td className="px-6 py-3 text-center text-white text-sm">{isHockey ? row.otl ?? 0 : row.drawn}</td>
                        <td className="px-6 py-3 text-center text-white text-sm">{row.lost}</td>
                        <td className="px-6 py-3 text-center text-white text-sm">{row.gf}</td>
                        <td className="px-6 py-3 text-center text-white text-sm">{row.ga}</td>
                        <td className="px-6 py-3 text-center text-sm font-semibold">
                          <span className={row.gd > 0 ? 'text-green-400' : row.gd < 0 ? 'text-red-400' : 'text-white'}>
                            {row.gd > 0 ? '+' : ''}{row.gd}
                          </span>
                        </td>
                        <td className="px-6 py-3 text-center">
                          <span className="inline-flex items-center justify-center px-2.5 py-0.5 bg-accent/20 text-accent font-bold rounded text-sm">
                            {row.points}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ZoneLegend rows={rows} />
            </>
          ) : !loading ? (
            <p className="px-6 py-8 text-center text-sm text-white">
              Couldn't load the {league.label} table. Try another league or check back later.
            </p>
          ) : (
            <div className="space-y-2 px-6 py-4" aria-hidden="true">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-9 animate-pulse rounded bg-white/5" />
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};

export default Standings;
