// The four figures above the prediction board.
//
// Design ported from the uploaded `StatsTicker` (the icon-badge card, value,
// label, and a quiet line underneath), rebuilt on this app's tokens rather
// than its `slate`/`emerald` palette. What is deliberately *not* ported: its
// numbers. The uploaded cards read 1,247 tips / 53.2% win rate / 2,841 active
// users / 1.72 average odds — none of which this app can source. Every value
// here is counted from the data the page has already loaded, and the sub-line
// says what the value is counted over.
//
// The strip keeps its `prediction-summary-stats` test id and its four slots:
// `routes.test.tsx` asserts it sits between the hero and the board, and a card
// that vanishes when a feed is quiet would make the page jump.

import { BarChart3, Clock3, Percent, Target } from 'lucide-react';
import { confidenceBand, confidenceBandLabel } from '../../utils/predictionMetrics';

export interface PredictionStatsProps {
  /** Cards passing the current filters. */
  showing: number;
  /** Finished picks on the loaded board. */
  finished: number;
  /** Pending picks on the loaded board. */
  pending: number;
  /** Average decimal price of the picks shown, already formatted, or `—`. */
  averageOdds: string;
  /** Mean confidence of the picks shown, 0–100. */
  averageConfidence: number;
  /** Distinct leagues represented on the loaded board. */
  leagues: number;
}

export function PredictionStatsStrip({
  showing,
  finished,
  pending,
  averageOdds,
  averageConfidence,
  leagues,
}: PredictionStatsProps) {
  const cards = [
    {
      key: 'showing',
      label: 'Showing',
      value: String(showing),
      hint: `${leagues} ${leagues === 1 ? 'league' : 'leagues'}`,
      icon: BarChart3,
    },
    {
      key: 'finished',
      label: 'Finished',
      value: String(finished),
      hint: pending > 0 ? `${pending} still pending` : 'none pending',
      icon: Clock3,
    },
    {
      key: 'odds',
      label: 'Avg odds',
      value: averageOdds,
      hint: 'decimal price',
      icon: Percent,
    },
    {
      key: 'confidence',
      label: 'Avg confidence',
      value: `${averageConfidence}%`,
      hint: confidenceBandLabel(confidenceBand(averageConfidence)),
      icon: Target,
    },
  ];

  return (
    <div data-testid="prediction-summary-stats" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {cards.map(({ key, label, value, hint, icon: Icon }) => (
        <div
          key={key}
          className="flex items-start gap-3 rounded-lg border border-border bg-card px-4 py-3 transition-colors hover:border-accent/40"
        >
          <span
            aria-hidden="true"
            className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent/15 text-accent"
          >
            <Icon className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {label}
            </p>
            <p className="font-display mt-0.5 text-xl font-semibold tabular-nums text-foreground">
              {value}
            </p>
            <p className="truncate text-[10px] text-text-tertiary">{hint}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

export default PredictionStatsStrip;
