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

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        <Loader2 className="w-12 h-12 text-[#00d4ff] animate-spin mb-4" />
        <p className="text-slate-400">Loading live streams...</p>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <LiveStreams matches={matches} />
    </div>
  );
}

export default StreamsPage;
