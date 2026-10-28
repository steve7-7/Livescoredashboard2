/**
 * Placeholder with the shape of an `OddsCard`.
 *
 * The board used to show a spinner while prices loaded, which told the reader
 * "something is happening" and nothing else. A skeleton says how many fixtures
 * are coming and where they will sit, so the grid does not jump when they land.
 * Blocks are theme surfaces, not grey boxes: the pulse inherits the palette.
 */
export function OddsCardSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="flex flex-col overflow-hidden rounded-lg border border-border bg-card"
    >
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-center justify-between">
          <span className="h-3 w-24 animate-pulse rounded bg-surface-raised" />
          <span className="h-3 w-3 animate-pulse rounded bg-surface-raised" />
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-2">
          <div className="flex flex-col items-center gap-1.5">
            <span className="h-9 w-9 animate-pulse rounded-full bg-surface-raised" />
            <span className="h-2.5 w-16 animate-pulse rounded bg-surface-raised" />
          </div>
          <span className="mt-2 h-2.5 w-4 animate-pulse rounded bg-surface-raised" />
          <div className="flex flex-col items-center gap-1.5">
            <span className="h-9 w-9 animate-pulse rounded-full bg-surface-raised" />
            <span className="h-2.5 w-16 animate-pulse rounded bg-surface-raised" />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {[0, 1, 2].map((i) => (
            <span key={i} className="h-12 animate-pulse rounded-md bg-surface" />
          ))}
        </div>
        <span className="h-7 w-full animate-pulse rounded bg-surface" />
      </div>
      <div className="border-t border-border bg-surface/40 px-3 py-2">
        <span className="block h-3 w-28 animate-pulse rounded bg-surface-raised" />
      </div>
    </div>
  );
}

export default OddsCardSkeleton;
