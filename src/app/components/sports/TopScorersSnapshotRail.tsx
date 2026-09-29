import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, Goal } from 'lucide-react';
import { fetchTopScorers, SCORER_LEAGUES, type TopScorerRow } from '@/app/services/espnScorers';

const SCORER_LEAGUE = SCORER_LEAGUES[0];
const SNAPSHOT_COUNT = 3;

/** Small goal-leader snapshot beneath the standings card. */
export function TopScorersSnapshotRail() {
  const [rows, setRows] = useState<TopScorerRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchTopScorers(SCORER_LEAGUE, SNAPSHOT_COUNT).then((result) => {
      if (cancelled) return;
      setRows(result);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, []);

  return (
    <section aria-labelledby="top-scorers-snapshot-heading" className="rounded-xl border border-border bg-card p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 id="top-scorers-snapshot-heading" className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-text-tertiary">
          <Goal className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
          Top scorers
        </h3>
        <span className="text-[10px] font-semibold text-text-tertiary">Premier League</span>
      </div>

      {loading ? (
        <div role="status" aria-label="Loading top scorers" className="space-y-2">
          {Array.from({ length: 3 }, (_, index) => <div key={index} className="h-8 animate-pulse rounded bg-white/5" />)}
        </div>
      ) : rows.length ? (
        <ol className="space-y-2">
          {rows.map((row) => (
            <li key={row.athleteId} className="flex min-w-0 items-center gap-2 text-xs">
              <span className="w-4 shrink-0 text-right font-mono tabular-nums text-text-tertiary">{row.rank}</span>
              {row.headshot ? (
                <span className="relative h-7 w-7 shrink-0 overflow-hidden rounded-full bg-white/10">
                  <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center text-[9px] font-bold text-text-secondary">{row.name.slice(0, 1).toUpperCase()}</span>
                  <img src={row.headshot} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover object-top" onError={(event) => { event.currentTarget.style.display = 'none'; }} />
                </span>
              ) : <span aria-hidden="true" className="h-7 w-7 shrink-0 rounded-full bg-white/10" />}
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold text-foreground" title={row.name}>{row.name}</span>
                <span className="block truncate text-[10px] text-text-tertiary" title={row.team}>{row.team}</span>
              </span>
              <span className="shrink-0 rounded-md bg-accent/10 px-2 py-1 font-mono font-bold tabular-nums text-accent" aria-label={`${row.goals} goals`}>
                {row.goals}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-xs leading-5 text-text-tertiary">Goal-leader data is unavailable right now.</p>
      )}

      <Link to="/#standings" className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
        All scorers <ArrowRight className="h-3 w-3" aria-hidden="true" />
      </Link>
    </section>
  );
}

export default TopScorersSnapshotRail;
