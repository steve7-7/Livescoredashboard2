// Placeholder with the shape of a `PredictionCard`.
//
// Ported from the uploaded `TipCardSkeleton` — crest rail, league line, the
// pick block, the confidence meter and the rule above the footer — and rebuilt
// on this app's surfaces instead of `slate-200`/`white`, so it reads correctly
// in the dark theme rather than flashing a light card.
//
// It replaces the six empty rounded boxes the predictions grid used to render
// while the feed loaded: those said "something is coming" without saying how
// much, and the grid jumped when real cards landed.

export function PredictionCardSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="flex h-full min-w-0 flex-col overflow-hidden rounded-lg border border-border bg-card"
    >
      <div className="flex min-w-0 flex-col gap-4 p-4 sm:p-5">
        {/* League + status chip */}
        <div className="flex items-center justify-between gap-2">
          <span className="h-3 w-28 animate-pulse rounded bg-surface-raised" />
          <span className="h-5 w-16 animate-pulse rounded-md bg-surface-raised" />
        </div>

        {/* Crests and team names, with the VS column between them */}
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-2 sm:gap-3">
          <div className="flex min-w-0 flex-col items-center gap-2">
            <span className="h-12 w-12 animate-pulse rounded-full bg-surface-raised" />
            <span className="h-2.5 w-16 animate-pulse rounded bg-surface-raised" />
          </div>
          <span className="mt-4 h-2.5 w-4 animate-pulse rounded bg-surface-raised" />
          <div className="flex min-w-0 flex-col items-center gap-2">
            <span className="h-12 w-12 animate-pulse rounded-full bg-surface-raised" />
            <span className="h-2.5 w-16 animate-pulse rounded bg-surface-raised" />
          </div>
        </div>

        {/* Pick block */}
        <div className="mt-2 flex items-center justify-between gap-3 rounded-md border border-border bg-surface px-3 py-2">
          <span className="h-3 w-12 animate-pulse rounded bg-surface-raised" />
          <span className="h-3 w-24 animate-pulse rounded bg-surface-raised" />
        </div>

        {/* ESPN read */}
        <div className="h-9 animate-pulse rounded-md border border-border bg-surface" />

        {/* Odds / confidence rail */}
        <div className="flex items-center justify-between px-1">
          <span className="h-8 w-16 animate-pulse rounded bg-surface-raised" />
          <span className="h-8 w-24 animate-pulse rounded bg-surface-raised" />
        </div>

        {/* Confidence meter */}
        <span className="h-1.5 w-full animate-pulse rounded-full bg-surface-raised" />

        {/* Action */}
        <span className="mt-1 h-8 w-full animate-pulse rounded-lg bg-surface" />
      </div>
    </div>
  );
}

export default PredictionCardSkeleton;
