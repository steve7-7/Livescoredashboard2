import React, { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Trophy } from 'lucide-react';
import { getBetigoloHistory, normalizeBetigoloResult } from '@/app/services/betigoloApi';

type SettledPrediction = ReturnType<typeof normalizeBetigoloResult>;

const MAX_ROWS = 4;

/**
 * The dashboard's right-rail Prediction Pulse: the settled win record in
 * compact widget form (count badge + the latest wins). Same honesty gate as
 * the prediction ticker — demo rows from an unavailable provider always
 * arrive with an error and are never presented as a real record, so the
 * widget stays quiet instead.
 */
export function PredictionPulseRail() {
  const [wins, setWins] = useState<SettledPrediction[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const history = await getBetigoloHistory().catch(() => null);
      if (!alive || !history) {
        if (alive) setReady(true);
        return;
      }
      const { data, error } = history;
      if (!error && data) {
        setWins(
          data
            .map((row, index) => normalizeBetigoloResult(row, index))
            .filter((row) => row.outcome === 'win')
            .slice(0, MAX_ROWS),
        );
      }
      setReady(true);
    })();
    return () => {
      alive = false;
    };
  }, []);

  return (
    <section aria-labelledby="prediction-pulse-heading" className="rounded-xl border border-border bg-card p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 id="prediction-pulse-heading" className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-text-tertiary">
          <Trophy className="h-3.5 w-3.5 text-accent-success" aria-hidden="true" />
          Prediction Pulse
        </h3>
        {ready && wins.length > 0 && (
          <span className="rounded-md bg-accent-success/10 px-2 py-0.5 text-xs font-semibold text-accent-success">
            {wins.length === MAX_ROWS ? `${MAX_ROWS}+ ` : ''}{wins.length} Won
          </span>
        )}
      </div>

      {ready && wins.length === 0 ? (
        <p className="text-xs leading-5 text-text-tertiary">
          No settled wins to show yet — the record stays quiet until results land.
        </p>
      ) : (
        <ul className="space-y-2">
          {wins.map((win) => (
            <li key={win.id}>
              <Link
                to="/predictions#prediction-history"
                className="block rounded-xl border border-border/80 bg-surface p-3 text-xs transition-colors hover:border-accent-success/40 hover:bg-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                aria-label={`Won prediction: ${win.homeTeam} ${win.homeScore} to ${win.awayScore} ${win.awayTeam}, won ${win.profit} at odds ${win.odds}. Open the full record.`}
              >
                <p className="flex items-center gap-1.5 font-medium text-text-secondary">
                  <span className="min-w-0 truncate">{win.homeTeam}</span>
                  <span className="shrink-0 tabular-nums text-accent">{win.homeScore}–{win.awayScore}</span>
                  <span className="min-w-0 truncate">{win.awayTeam}</span>
                </p>
                <span className="mt-1 block font-bold text-accent-success">
                  Won {win.profit} @ {win.odds}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <Link
        to="/predictions"
        className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
      >
        View all predictions
      </Link>
    </section>
  );
}

export default PredictionPulseRail;
