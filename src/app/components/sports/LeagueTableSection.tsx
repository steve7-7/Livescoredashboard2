import { useEffect, useMemo, useState } from 'react';
import { ListOrdered, RefreshCw } from 'lucide-react';
import { Crest } from '@/app/components/ui/Crest';
import {
  fetchLeagueGroups,
  winPct,
  type ConferenceGroup,
  type StandingRow,
} from '@/app/services/espnStandings';
import type { EspnLeagueRef } from '@/app/services/espnLeagueMeta';

/** Which record columns a league's table carries. */
export type TableKind = 'football' | 'basketball';

interface LeagueTableSectionProps {
  /** ESPN league whose table this section shows. */
  league: EspnLeagueRef;
  /** Sport family — football adds ties and points for/against. */
  kind: TableKind;
  /** Heading, already naming the competition: "NBA standings". */
  title: string;
  /** Anchor id, when the page has a jump bar. */
  id?: string;
}

/** `.625` — a win percentage in the shape every North American table uses. */
export function formatPct(row: StandingRow): string {
  const pct = row.pct ?? winPct(row);
  return pct.toFixed(3).replace(/^0/, '');
}

function rowKey(row: StandingRow): string {
  return `${row.team}-${row.abbr}`;
}

/**
 * One league's table on a landing page.
 *
 * The landing pages describe a competition — kick-off times, results, "every
 * team's record" — but until now none of them showed a record: the table lived
 * on `/matches`, a navigation away. This puts the competition's own standings
 * under its own board, in the shape that competition actually publishes:
 * conferences when the feed splits them (NBA, NFL), a single table when it does
 * not (WNBA).
 *
 * Three rules keep it honest:
 *
 *   • the groups come from the payload — Eastern/Western, AFC/NFC — never from
 *     a hard-coded list of team names;
 *   • the columns follow the sport (football keeps ties and points for/against,
 *     basketball does not), so no column is a permanent zero;
 *   • a failed read says so. There is no seed table, no cached demo row, and no
 *     "sample table" label dressing invented numbers as a real one.
 */
export function LeagueTableSection({ league, kind, title, id }: LeagueTableSectionProps) {
  const [groups, setGroups] = useState<ConferenceGroup[] | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [groupIndex, setGroupIndex] = useState(0);
  /** Bumped by "Try again", so one deliberate retry is not refused by the TTL. */
  const [attempt, setAttempt] = useState(0);

  const leagueKey = `${league.sportPath}/${league.slug}`;
  const headingId = `${id ?? leagueKey.replace(/\//g, '-')}-heading`;

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    // A league switch starts at the first group of the new table, not at
    // whatever index the previous league happened to be showing.
    setGroupIndex(0);

    fetchLeagueGroups(league, { force: attempt > 0 }).then((next) => {
      if (cancelled) return;
      setGroups(next);
      setStatus(next && next.length > 0 ? 'ready' : 'unavailable');
    });

    return () => {
      cancelled = true;
    };
    // `league` is an object literal at most call sites, so the refetch keys on
    // its identity as a string rather than on the object.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leagueKey, attempt]);

  const group = groups?.[groupIndex] ?? groups?.[0] ?? null;
  const rows = group?.table.rows ?? [];
  const showGb = useMemo(() => rows.some((row) => typeof row.gb === 'number' && row.gb > 0), [rows]);

  const columns = kind === 'football' ? ['W', 'L', 'T', 'PCT', 'PF', 'PA'] : ['W', 'L', 'PCT', ...(showGb ? ['GB'] : [])];

  return (
    <section
      id={id}
      tabIndex={id ? -1 : undefined}
      aria-labelledby={headingId}
      className="space-y-4"
    >
      <div>
        <p className="section-title text-xs text-accent">Standings</p>
        <h2
          id={headingId}
          className="mt-1 flex items-center gap-2 text-2xl font-semibold text-foreground"
        >
          <ListOrdered className="h-5 w-5 text-accent" aria-hidden="true" />
          {title}
        </h2>
        <p className="mt-2 text-sm text-text-secondary">
          {kind === 'football'
            ? 'Records, win percentage and points for and against, as the league publishes them.'
            : 'Records and win percentage, as the league publishes them.'}
        </p>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        {groups && groups.length > 1 && (
          <div
            role="group"
            aria-label="Standings group"
            className="flex flex-wrap gap-2 border-b border-border px-4 py-3"
          >
            {groups.map((entry, index) => (
              <button
                key={entry.name}
                type="button"
                onClick={() => setGroupIndex(index)}
                aria-pressed={index === (groupIndex < groups.length ? groupIndex : 0)}
                className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${
                  index === groupIndex
                    ? 'bg-accent text-background'
                    : 'border border-border bg-surface text-text-secondary hover:bg-surface-raised hover:text-foreground'
                }`}
              >
                {entry.name}
              </button>
            ))}
          </div>
        )}

        {status === 'loading' ? (
          <div className="space-y-2 p-4" aria-hidden="true">
            {[0, 1, 2, 3, 4].map((row) => (
              <div key={row} className="h-9 animate-pulse rounded bg-white/5" />
            ))}
          </div>
        ) : status === 'unavailable' || rows.length === 0 ? (
          <div className="px-4 py-8 text-center">
            <p className="text-sm text-text-secondary">
              The {league.label} table is not available right now. It returns with the next
              published standings — nothing is filled in meanwhile.
            </p>
            <button
              type="button"
              onClick={() => setAttempt((value) => value + 1)}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-accent/50 hover:bg-surface-raised"
            >
              <RefreshCw className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              Try again
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[420px] text-left text-sm">
              <caption className="sr-only">
                {league.label} standings
                {group ? ` — ${group.name}` : ''}
              </caption>
              <thead className="border-b border-border bg-surface text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th scope="col" className="w-10 px-3 py-3 text-center">
                    <span className="sr-only">Rank</span>
                    #
                  </th>
                  <th scope="col" className="px-3 py-3">
                    Team
                  </th>
                  {columns.map((column) => (
                    <th key={column} scope="col" className="px-2 py-3 text-center">
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={rowKey(row)}
                    className="border-b border-border/60 last:border-0 transition-colors hover:bg-surface-raised"
                  >
                    <td className="px-3 py-2.5 text-center font-semibold text-text-tertiary">
                      {row.rank}
                    </td>
                    <th scope="row" className="px-3 py-2.5 font-normal">
                      <span className="flex min-w-0 items-center gap-2">
                        <Crest
                          src={row.logo}
                          alt={row.team}
                          fallback={row.abbr || row.shortName.slice(0, 3)}
                          size={24}
                        />
                        <span className="min-w-0 truncate font-semibold text-foreground">
                          {row.team}
                        </span>
                      </span>
                    </th>
                    <td className="px-2 py-2.5 text-center text-foreground">{row.won}</td>
                    <td className="px-2 py-2.5 text-center text-foreground">{row.lost}</td>
                    {kind === 'football' ? (
                      <>
                        <td className="px-2 py-2.5 text-center text-foreground">{row.drawn}</td>
                        <td className="px-2 py-2.5 text-center tabular-nums text-foreground">
                          {formatPct(row)}
                        </td>
                        <td className="px-2 py-2.5 text-center tabular-nums text-text-secondary">
                          {row.gf}
                        </td>
                        <td className="px-2 py-2.5 text-center tabular-nums text-text-secondary">
                          {row.ga}
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="px-2 py-2.5 text-center tabular-nums text-foreground">
                          {formatPct(row)}
                        </td>
                        {showGb && (
                          <td className="px-2 py-2.5 text-center tabular-nums text-text-secondary">
                            {row.gb && row.gb > 0 ? row.gb.toFixed(1).replace(/\.0$/, '') : '—'}
                          </td>
                        )}
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <p className="text-[11px] leading-relaxed text-text-tertiary">
        Live table via ESPN, in the order the league publishes it. Records update as games finish.
      </p>
    </section>
  );
}

export default LeagueTableSection;
