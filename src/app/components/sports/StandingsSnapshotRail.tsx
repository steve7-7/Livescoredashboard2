import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, Trophy } from 'lucide-react';
import { fetchLeagueTable, TABLE_LEAGUES, type LeagueTable } from '@/app/services/espnStandings';
import { crestImageUrl } from '@/app/services/teamCrest';

const SNAPSHOT_ROWS = 5;
const PREMIER_LEAGUE = TABLE_LEAGUES[0];

/** Compact Premier League snapshot beneath the dashboard's prediction rail. */
export function StandingsSnapshotRail() {
  const [table, setTable] = useState<LeagueTable | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchLeagueTable(PREMIER_LEAGUE).then((result) => {
      if (cancelled) return;
      setTable(result);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, []);

  return (
    <section aria-labelledby="standings-snapshot-heading" className="rounded-xl border border-border bg-card p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 id="standings-snapshot-heading" className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-text-tertiary">
          <Trophy className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
          Standings
        </h3>
        <span className="text-[10px] font-semibold text-text-tertiary">Premier League</span>
      </div>

      {loading ? (
        <div role="status" aria-label="Loading standings" className="space-y-2">
          {Array.from({ length: 3 }, (_, index) => <div key={index} className="h-7 animate-pulse rounded bg-white/5" />)}
        </div>
      ) : table?.rows.length ? (
        <ol className="space-y-2">
          {table.rows.slice(0, SNAPSHOT_ROWS).map((row) => (
            <li key={`${row.rank}-${row.team}`} className="flex min-w-0 items-center gap-2 text-xs">
              <span className="w-4 shrink-0 text-right font-mono tabular-nums text-text-tertiary">{row.rank}</span>
              {row.logo ? (
                <img src={crestImageUrl(row.logo, 20)} alt="" loading="lazy" className="h-5 w-5 shrink-0 object-contain" />
              ) : (
                <span aria-hidden="true" className="h-5 w-5 shrink-0 rounded-full bg-white/10" />
              )}
              <span className="min-w-0 flex-1 truncate font-medium text-foreground" title={row.team}>{row.shortName}</span>
              <span className="shrink-0 font-mono font-bold tabular-nums text-foreground">{row.points}</span>
              <span className="sr-only">points</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-xs leading-5 text-text-tertiary">Standings are unavailable right now.</p>
      )}

      {table && (
        <p className="mt-2 text-[10px] text-text-tertiary">{table.seasonLabel}</p>
      )}
      <Link to="/matches#standings" className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
        Full table <ArrowRight className="h-3 w-3" aria-hidden="true" />
      </Link>
    </section>
  );
}

export default StandingsSnapshotRail;
