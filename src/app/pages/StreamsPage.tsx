import { Loader2 } from 'lucide-react';
import { useMatches } from '../hooks/useMatches';
import { LiveStreams } from '../components/LiveStreams';

/**
 * Watch page — live stream grid + in-app stream viewer for ongoing matches.
 * Data comes from useMatches, which falls back to demo matches when the live
 * API is unavailable, so the page always renders something sensible.
 */
export function StreamsPage() {
  const { matches, loading } = useMatches();

  const pageHeader = (
    <header className="mb-8 max-w-3xl">
      <p className="section-title text-xs text-accent">Watch and follow the action</p>
      <h1 className="mt-2 text-4xl font-semibold uppercase tracking-wide text-foreground sm:text-5xl">
        Live Sports Streams
      </h1>
      <p className="mt-3 text-base leading-7 text-text-secondary">
        Explore available live sports stream listings alongside real-time scores, match status and event updates.
      </p>
    </header>
  );

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        {pageHeader}
        <div className="flex flex-col items-center justify-center py-20">
          <Loader2 className="w-12 h-12 text-[#00d4ff] animate-spin mb-4" />
          <p className="text-slate-400">Loading live streams...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      {pageHeader}
      <LiveStreams matches={matches} />
    </div>
  );
}

export default StreamsPage;
