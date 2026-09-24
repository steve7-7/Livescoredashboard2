// Match Centre teams tab: per-side info cards plus the mini league table.

import { ListOrdered, Loader2, Shield } from 'lucide-react';
import type { LiveMatch } from '@/app/data/sportsData';
import type { CentreSectionState } from '@/app/hooks/useMatchCentreData';
import type { LeagueTable, StandingRow } from '@/app/services/espnStandings';
import type { EspnLeagueRef } from '@/app/services/espnLeagueMeta';
import type { EspnSummary, EspnTeamInfo } from '@/app/services/espnSummary';
import type { TeamFormGame } from '@/app/services/espnSchedule';
import { normalizeTeamName } from '@/app/services/espnTeams';

interface Props {
  match: LiveMatch;
  table: LeagueTable | null;
  tableRef: EspnLeagueRef | null;
  tableState: CentreSectionState;
  formHome: TeamFormGame[];
  formAway: TeamFormGame[];
  summary: EspnSummary | null;
}

function findRow(table: LeagueTable | null, team: string): StandingRow | null {
  if (!table) return null;
  const want = normalizeTeamName(team);
  if (!want) return null;
  return (
    table.rows.find((r) => {
      const got = normalizeTeamName(r.team);
      return got === want || (got.length > 3 && want.length > 3 && (got.includes(want) || want.includes(got)));
    }) ?? null
  );
}

const RESULT_CLASS: Record<string, string> = {
  W: 'bg-emerald-500/15 text-emerald-400',
  D: 'bg-slate-500/15 text-white',
  L: 'bg-red-500/15 text-red-400',
};

function TeamInfoCard({
  team,
  info,
  row,
  form,
}: {
  team: string;
  info: EspnTeamInfo | null;
  row: StandingRow | null;
  form: TeamFormGame[];
}) {
  return (
    <section aria-label={`${team} team info`} className="rounded-xl border border-border bg-card p-5">
      <div className="mb-3 flex items-center gap-3">
        {info?.logo ? (
          <img decoding="async" src={info.logo} alt="" className="h-10 w-10 object-contain" loading="lazy" />
        ) : (
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/5">
            <Shield className="h-5 w-5 text-muted-foreground" />
          </span>
        )}
        <div className="min-w-0">
          <h3 className="break-words text-sm font-bold text-foreground">{info?.name ?? team}</h3>
          {row && (
            <p className="text-xs text-muted-foreground">
              {row.rank}
              {row.rank === 1 ? 'st' : row.rank === 2 ? 'nd' : row.rank === 3 ? 'rd' : 'th'} · {row.points} pts
            </p>
          )}
        </div>
      </div>
      {row ? (
        <dl className="grid grid-cols-4 gap-2 text-center">
          {[
            { k: 'P', v: row.played },
            { k: 'W', v: row.won },
            { k: 'D', v: row.drawn },
            { k: 'L', v: row.lost },
            { k: 'GF', v: row.gf },
            { k: 'GA', v: row.ga },
            { k: 'GD', v: row.gd > 0 ? `+${row.gd}` : row.gd },
            { k: 'Pts', v: row.points },
          ].map((s) => (
            <div key={s.k} className="rounded-md bg-surface px-1 py-1.5">
              <dt className="text-[10px] font-bold uppercase text-muted-foreground">{s.k}</dt>
              <dd className="font-mono text-sm font-bold tabular-nums text-foreground">{s.v}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-xs text-muted-foreground">League record unavailable.</p>
      )}
      {form.length > 0 && (
        <div className="mt-3 flex items-center gap-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Form</span>
          {form.map((g) => (
            <span
              key={g.id}
              className={`inline-flex h-6 w-6 items-center justify-center rounded-md text-xs font-black ${RESULT_CLASS[g.result]}`}
              title={`${g.result} vs ${g.opponent} (${g.goalsFor}-${g.goalsAgainst})`}
            >
              {g.result}
            </span>
          ))}
        </div>
      )}
      {info?.topScorer && (
        <p className="mt-3 break-words text-xs text-muted-foreground">
          Top scorer: <span className="font-semibold text-foreground">{info.topScorer.name}</span>{' '}
          <span className="font-mono">({info.topScorer.goals})</span>
        </p>
      )}
    </section>
  );
}

export function MatchTablePanel({ match, table, tableRef, tableState, formHome, formAway, summary }: Props) {
  const homeRow = findRow(table, match.homeTeam);
  const awayRow = findRow(table, match.awayTeam);
  const highlightRanks = new Set([homeRow?.rank, awayRow?.rank].filter((r): r is number => r != null));

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        <TeamInfoCard team={match.homeTeam} info={summary?.home ?? null} row={homeRow} form={formHome} />
        <TeamInfoCard team={match.awayTeam} info={summary?.away ?? null} row={awayRow} form={formAway} />
      </div>

      <section aria-label="League standings" className="rounded-xl border border-border bg-card p-5">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground">
          <ListOrdered className="h-4 w-4 text-accent" />
          {tableRef?.label ?? 'Standings'}
          {table?.seasonLabel && (
            <span className="text-xs font-normal text-muted-foreground">· {table.seasonLabel}</span>
          )}
        </h3>
        {tableState === 'loading' || tableState === 'idle' ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin text-accent" />
            Loading standings…
          </div>
        ) : !table ? (
          <p className="text-sm text-muted-foreground">
            No standings available for this competition.
          </p>
        ) : (
          <>
            <p id="standings-scroll-hint" className="mb-2 text-xs text-muted-foreground md:hidden">Swipe sideways to see all standings columns.</p>
            <div role="region" aria-label="Scrollable league standings" aria-describedby="standings-scroll-hint" tabIndex={0}
              className="max-w-full overflow-x-auto overscroll-x-contain rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
              <table className="w-full min-w-[620px] text-sm">
                <caption className="sr-only">{tableRef?.label ?? 'League'} standings {table.seasonLabel}</caption>
                <thead>
                  <tr className="border-b border-border text-[11px] uppercase tracking-wider text-muted-foreground">
                    <th scope="col" className="py-1.5 pr-2 text-left font-semibold">#</th>
                    <th scope="col" className="py-1.5 pr-2 text-left font-semibold">Team</th>
                    <th scope="col" className="py-1.5 text-center font-semibold">P</th>
                    <th scope="col" className="py-1.5 text-center font-semibold">W</th>
                    <th scope="col" className="py-1.5 text-center font-semibold">D</th>
                    <th scope="col" className="py-1.5 text-center font-semibold">L</th>
                    <th scope="col" className="py-1.5 text-center font-semibold">GF</th>
                    <th scope="col" className="py-1.5 text-center font-semibold">GA</th>
                    <th scope="col" className="py-1.5 text-center font-semibold">GD</th>
                    <th scope="col" className="py-1.5 text-center font-semibold">Pts</th>
                  </tr>
                </thead>
                <tbody>
                  {table.rows.map((row) => {
                    const hot = highlightRanks.has(row.rank);
                    return (
                      <tr
                        key={row.rank}
                        className={`border-b border-white/5 last:border-0 ${hot ? 'bg-accent/10 font-bold' : ''}`}
                      >
                        <td className="py-1.5 pr-2">
                          <span className="inline-flex items-center gap-1.5">
                            {row.zoneColor && (
                              <span
                                className="inline-block h-2 w-2 rounded-full"
                                style={{ backgroundColor: row.zoneColor }}
                                title={row.zone ?? undefined}
                              />
                            )}
                            <span className="font-mono tabular-nums text-foreground">{row.rank}</span>
                          </span>
                        </td>
                        <td className="py-1.5 pr-2">
                          <span className="flex items-center gap-2">
                            {row.logo && <img decoding="async" src={row.logo} alt="" className="h-5 w-5 object-contain" loading="lazy" />}
                            <span className={hot ? 'text-foreground' : 'text-text-secondary'}>
                              <span className="hidden sm:inline">{row.team}</span>
                              <span className="sm:hidden">{row.shortName || row.abbr || row.team}</span>
                            </span>
                          </span>
                        </td>
                        <td className="py-1.5 text-center font-mono tabular-nums text-foreground">{row.played}</td>
                        <td className="py-1.5 text-center font-mono tabular-nums text-foreground">{row.won}</td>
                        <td className="py-1.5 text-center font-mono tabular-nums text-foreground">{row.drawn}</td>
                        <td className="py-1.5 text-center font-mono tabular-nums text-foreground">{row.lost}</td>
                        <td className="py-1.5 text-center font-mono tabular-nums text-foreground">{row.gf}</td>
                        <td className="py-1.5 text-center font-mono tabular-nums text-foreground">{row.ga}</td>
                        <td className="py-1.5 text-center font-mono tabular-nums text-foreground">
                          {row.gd > 0 ? `+${row.gd}` : row.gd}
                        </td>
                        <td className="py-1.5 text-center font-mono font-black tabular-nums text-foreground">{row.points}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
