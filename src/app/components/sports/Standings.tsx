import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, Loader2 } from 'lucide-react';
import { Standing } from '@/app/data/sportsData';
import {
  CONFERENCE_TABLE_LEAGUES,
  fetchConferenceTables,
  fetchLeagueTable,
  TABLE_LEAGUES,
  type ConferenceTables,
  type LeagueTable,
  type StandingRow,
} from '@/app/services/espnStandings';

/** Tabs: the single-table leagues first (the default stays the Premier League), then conference-split boards. */
const ALL_LEAGUES = [...TABLE_LEAGUES, ...CONFERENCE_TABLE_LEAGUES];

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
    <div className="flex flex-wrap gap-x-4 gap-y-1 px-4 py-3 text-xs text-white sm:px-6">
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
  const [conferences, setConferences] = useState<ConferenceTables | null>(null);
  const [groupIndex, setGroupIndex] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setTable(null);
    setConferences(null);
    setGroupIndex(0);
    const conferenceRef = CONFERENCE_TABLE_LEAGUES.find((l) => l.slug === leagueSlug);
    if (conferenceRef) {
      fetchConferenceTables(conferenceRef).then((c) => {
        if (cancelled) return;
        setConferences(c);
        setLoading(false);
      });
    } else {
      const ref = TABLE_LEAGUES.find((l) => l.slug === leagueSlug) ?? TABLE_LEAGUES[0];
      fetchLeagueTable(ref).then((t) => {
        if (cancelled) return;
        setTable(t);
        setLoading(false);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [leagueSlug]);

  const league = ALL_LEAGUES.find((l) => l.slug === leagueSlug) ?? TABLE_LEAGUES[0];
  const isConferenceLeague = CONFERENCE_TABLE_LEAGUES.some((l) => l.slug === leagueSlug);
  // Conference boards show one conference at a time; the picker chooses which.
  const shownTable: LeagueTable | null = isConferenceLeague
    ? conferences?.groups[groupIndex]?.table ?? null
    : table;
  // Hockey tables have no draws — the D slot shows overtime losses instead
  // (the parser fills `otl` from OTLosses/otLosses for those boards).
  const isHockey = league.sportPath === 'hockey';
  const live = Boolean(shownTable && shownTable.rows.length > 0);
  // The cached snapshot only covers the Premier League — other leagues with
  // no live table show an honest unavailable note instead of wrong data.
  const usingFallback = !loading && !live && leagueSlug === TABLE_LEAGUES[0].slug && standings.length > 0;
  const rows: TableRow[] | null = shownTable && live ? shownTable.rows : usingFallback ? fallbackRows(standings) : null;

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
          {ALL_LEAGUES.map((l) => (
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

        {isConferenceLeague && conferences ? (
          <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Conference">
            {conferences.groups.map((g, i) => (
              <button
                key={g.name}
                type="button"
                aria-pressed={i === groupIndex}
                onClick={() => setGroupIndex(i)}
                className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${
                  i === groupIndex
                    ? 'bg-accent text-background'
                    : 'border border-border bg-card text-foreground hover:bg-surface-raised'
                }`}
              >
                {g.name}
              </button>
            ))}
          </div>
        ) : null}

        <div className="bg-surface border border-white/5 rounded-xl overflow-hidden">
          <div className="px-4 py-4 sm:px-6 bg-white/5 border-b border-white/5 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-white font-bold text-lg">{league.label}</h3>
            <span className="text-xs text-white">
              {loading ? (
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading table…
                </span>
              ) : live ? (
                `${shownTable?.seasonLabel ?? ''} · Live`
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
                <table className="w-full min-w-[430px] sm:min-w-0">
                  <thead>
                    <tr className="border-b border-white/5 bg-white/[2%]">
                      <th className="px-2 py-2.5 text-left text-xs font-semibold text-white uppercase tracking-wider sm:px-6 sm:py-3">Pos</th>
                      <th className="px-2 py-2.5 text-left text-xs font-semibold text-white uppercase tracking-wider sm:px-6 sm:py-3">Team</th>
                      <th className="px-2 py-2.5 text-center text-xs font-semibold text-white uppercase tracking-wider sm:px-6 sm:py-3">P</th>
                      <th className="px-2 py-2.5 text-center text-xs font-semibold text-white uppercase tracking-wider sm:px-6 sm:py-3">W</th>
                      <th className="px-2 py-2.5 text-center text-xs font-semibold text-white uppercase tracking-wider sm:px-6 sm:py-3">{isHockey ? 'OT' : 'D'}</th>
                      <th className="px-2 py-2.5 text-center text-xs font-semibold text-white uppercase tracking-wider sm:px-6 sm:py-3">L</th>
                      <th className="hidden px-2 py-2.5 text-center text-xs font-semibold text-white uppercase tracking-wider sm:table-cell sm:px-6 sm:py-3">GF</th>
                      <th className="hidden px-2 py-2.5 text-center text-xs font-semibold text-white uppercase tracking-wider sm:table-cell sm:px-6 sm:py-3">GA</th>
                      <th className="px-2 py-2.5 text-center text-xs font-semibold text-white uppercase tracking-wider sm:px-6 sm:py-3">GD</th>
                      <th className="px-2 py-2.5 text-center text-xs font-semibold text-white uppercase tracking-wider sm:px-6 sm:py-3">Pts</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={`${row.rank}-${row.team}`} className="border-b border-white/5 hover:bg-white/5 transition-all">
                        <td className="px-2 py-2 sm:px-6 sm:py-3">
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
                        <td className="px-2 py-2 sm:px-6 sm:py-3">
                          <div className="flex min-w-0 items-center gap-2">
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
                              <div className="w-2 h-2 shrink-0 rounded-full" style={{ backgroundColor: row.color || '#64748B' }} />
                            )}
                            <p className="min-w-0 max-w-[9rem] truncate text-white font-semibold text-sm sm:max-w-none">{row.team}</p>
                          </div>
                        </td>
                        <td className="px-2 py-2 text-center text-white text-sm sm:px-6 sm:py-3">{row.played}</td>
                        <td className="px-2 py-2 text-center text-white text-sm sm:px-6 sm:py-3">{row.won}</td>
                        <td className="px-2 py-2 text-center text-white text-sm sm:px-6 sm:py-3">{isHockey ? row.otl ?? 0 : row.drawn}</td>
                        <td className="px-2 py-2 text-center text-white text-sm sm:px-6 sm:py-3">{row.lost}</td>
                        <td className="hidden px-2 py-2 text-center text-white text-sm sm:table-cell sm:px-6 sm:py-3">{row.gf}</td>
                        <td className="hidden px-2 py-2 text-center text-white text-sm sm:table-cell sm:px-6 sm:py-3">{row.ga}</td>
                        <td className="px-2 py-2 text-center text-sm font-semibold sm:px-6 sm:py-3">
                          <span className={row.gd > 0 ? 'text-green-400' : row.gd < 0 ? 'text-red-400' : 'text-white'}>
                            {row.gd > 0 ? '+' : ''}{row.gd}
                          </span>
                        </td>
                        <td className="px-2 py-2 text-center sm:px-6 sm:py-3">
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
            <p className="px-4 py-8 text-center text-sm text-white sm:px-6">
              Couldn't load the {league.label} table. Try another league or check back later.
            </p>
          ) : (
            <div className="space-y-2 px-4 py-4 sm:px-6" aria-hidden="true">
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
