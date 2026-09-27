import React from 'react';
import { Link } from 'react-router';
import { Target, Trophy } from 'lucide-react';
import { usePredictionPulse } from '@/app/hooks/usePredictionPulse';

const MAX_ROWS = 4;

/**
 * The dashboard's right-rail Prediction Pulse: the settled record as one
 * badge (W · L · win rate over the whole history feed), the latest wins as
 * rows, and a today's-picks line into the predictions page. All fetching and
 * the honesty gate live in `usePredictionPulse` (shared with the ticker):
 * demo history never renders as a record, and the picks count only ever
 * reflects the real feed.
 */
export function PredictionPulseRail() {
  const { wins, record, openPicksCount, ready } = usePredictionPulse({ maxWins: MAX_ROWS });

  const settledTotal = record ? record.wins + record.losses : 0;
  const winRate = settledTotal > 0 ? Math.round((record!.wins / settledTotal) * 100) : 0;
  const hasRecord = ready && settledTotal > 0;

  return (
    <section aria-labelledby="prediction-pulse-heading" className="rounded-xl border border-border bg-card p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 id="prediction-pulse-heading" className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-text-tertiary">
          <Trophy className="h-3.5 w-3.5 text-accent-success" aria-hidden="true" />
          Prediction Pulse
        </h3>
        {hasRecord && (
          <span className="rounded-md bg-accent-success/10 px-2 py-0.5 text-xs font-semibold tabular-nums text-accent-success">
            {record!.wins}W · {record!.losses}L · {winRate}%
          </span>
        )}
      </div>

      {hasRecord && wins.length === 0 ? (
        <p className="text-xs leading-5 text-text-tertiary">
          The record is settled — no winning rows in the latest history window.
        </p>
      ) : !ready || wins.length > 0 ? (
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
          {!ready && wins.length === 0 && (
            <li aria-hidden="true" className="h-14 animate-pulse rounded-xl border border-border/80 bg-surface" />
          )}
        </ul>
      ) : (
        <p className="text-xs leading-5 text-text-tertiary">
          No settled wins to show yet — the record stays quiet until results land.
        </p>
      )}

      {ready && openPicksCount > 0 && (
        <Link
          to="/predictions"
          className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-border/80 bg-surface px-3 py-2 text-xs transition-colors hover:border-accent/40 hover:bg-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
        >
          <span className="flex items-center gap-1.5 font-medium text-text-secondary">
            <Target className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            Today&apos;s picks
          </span>
          <span className="font-bold text-accent">{openPicksCount} open</span>
        </Link>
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
