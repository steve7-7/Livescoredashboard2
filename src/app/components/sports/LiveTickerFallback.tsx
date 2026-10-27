// The live strip's one-line shell.
//
// Three states share it — the lazy chunk still loading, the first catalogue
// read in flight, and nothing being on — so the band is exactly one row tall in
// all three and the page never jumps when the strip resolves. It is a separate
// module because the dashboard mounts it *before* the ticker's own chunk has
// arrived, and it must not drag that chunk in with it.

import { Link } from 'react-router';
import { ArrowRight, Radio } from 'lucide-react';

export interface LiveTickerFallbackProps {
  message?: string;
}

export function LiveTickerFallback({
  message = 'Checking live broadcasts…',
}: LiveTickerFallbackProps) {
  return (
    <section
      aria-labelledby="live-ticker-heading"
      className="border-y border-white/10 bg-background-deep"
    >
      <div className="mx-auto flex min-h-9 max-w-7xl flex-wrap items-center gap-x-3 gap-y-1 px-4 py-1.5 sm:px-6">
        <div className="flex items-center gap-2">
          <Radio className="h-4 w-4 text-white/40" aria-hidden="true" />
          <h2
            id="live-ticker-heading"
            className="font-display text-sm font-semibold uppercase tracking-wide text-white"
          >
            Live now
          </h2>
        </div>
        <div
          role="status"
          className="ml-auto flex min-w-0 flex-wrap items-center gap-2 text-xs text-white/75"
        >
          <span>{message}</span>
          <Link to="/broadcasts" className="font-semibold text-accent hover:underline">
            All broadcasts{" "}
            <ArrowRight className="inline h-3 w-3" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}

export default LiveTickerFallback;
