import { useMatches } from '../hooks/useMatches';
import { LiveScores as ClassicLiveScores } from '../components/LiveScores';
import { Standings as ClassicStandings } from '../components/Standings';
import { HeroSection as ClassicHero } from '../components/HeroSection';

/**
 * Match Center — the classic all-in-one match experience: live/upcoming/finished
 * match cards (with streams, highlights and prediction details), plus league
 * standings. Each section fetches its own data with graceful demo fallbacks.
 */
export function MatchCenter() {
  const { matches } = useMatches();
  const liveMatchCount = matches.filter((m) => m.status === 'live').length;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-10">
      <ClassicHero liveMatchCount={liveMatchCount} totalMatchCount={matches.length} />
      <ClassicLiveScores />
      <ClassicStandings />
    </div>
  );
}

export default MatchCenter;
