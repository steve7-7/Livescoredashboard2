import React, { useEffect } from 'react';
import { Database, Loader2, Radio, Wifi, WifiOff } from 'lucide-react';
import { standings } from '@/app/data/sportsData';
import { useScoreSimulator } from '@/app/components/sports/ScoreSimulator';
import { useSportFilter } from '@/app/hooks/useSportFilter';
import HeroSection, { LiveMatchTicker } from '@/app/components/sports/HeroSection';
import StatsBar from '@/app/components/sports/StatsBar';
import QuickLinks from '@/app/components/sports/QuickLinks';
import LiveScores from '@/app/components/sports/LiveScores';
import UpcomingMatches from '@/app/components/sports/UpcomingMatches';
import TopScorers from '@/app/components/sports/TopScorers';
import Standings from '@/app/components/sports/Standings';
import NewsFeed from '@/app/components/sports/NewsFeed';
import TransfersFeed from '@/app/components/sports/TransfersFeed';
import { RecentResultsSlider } from '@/app/components/RecentResultsSlider';
import { LiveTickerStrip } from '@/app/components/LiveTickerStrip';
import MyMatches from '@/app/components/sports/MyMatches';
import { useAlerts } from '@/app/context/AlertsContext';
import { useMatchModal } from '@/app/components/sports/AppLayout';

/**
 * Home page (/): live scoreboard and all dashboard sections.
 * Sport filter + search come from URL params (?sport=&q=) and the match
 * detail modal is triggered through the layout-level match modal context.
 */
export function Dashboard() {
  const { matches, source, loading, error } = useScoreSimulator();
  const { sport, searchQuery, setSport } = useSportFilter();
  const { onMatchClick } = useMatchModal();
  const { setFeed } = useAlerts();

  // Push the live feed into the app-wide alert engine (followed teams)
  useEffect(() => {
    setFeed(matches);
  }, [matches, setFeed]);

  return (
    <>
      {/* Data source indicator — dev-only debugging aid, hidden in production */}
      {import.meta.env.DEV && (
      <div className="mx-auto max-w-7xl px-4 pt-3 sm:px-6">
        <div className="flex items-center gap-2 text-xs">
          {loading ? (
            <span className="flex items-center gap-1.5 border border-yellow-500/20 bg-yellow-500/10 px-2.5 py-1 rounded-full text-yellow-400">
              <Loader2 className="h-3 w-3 animate-spin" />
              Fetching live data...
            </span>
          ) : source === 'supabase-edge' ? (
            <span className="flex items-center gap-1.5 border border-purple-500/20 bg-purple-500/10 px-2.5 py-1 rounded-full text-purple-400">
              <Database className="h-3 w-3" />
              Supabase Edge Function
            </span>
          ) : source === 'api-live' ? (
            <span className="flex items-center gap-1.5 border border-green-500/20 bg-green-500/10 px-2.5 py-1 rounded-full text-green-400">
              <Wifi className="h-3 w-3" />
              Live API Data ({matches.length} matches)
            </span>
          ) : source === 'fallback-demo' ? (
            <span className="flex items-center gap-1.5 border border-accent/20 bg-accent/10 px-2.5 py-1 rounded-full text-accent">
              <Radio className="h-3 w-3" />
              Demo Data ({matches.length} matches) {error && `- ${error.split(' - ')[0]}`}
            </span>
          ) : (
            <span className="flex items-center gap-1.5 border border-blue-500/20 bg-blue-500/10 px-2.5 py-1 rounded-full text-blue-400">
              <Database className="h-3 w-3" />
              {source}
            </span>
          )}
          {error && error.toLowerCase().includes('error') && (
            <span className="ml-2 flex items-center gap-1.5 border border-amber-500/20 bg-amber-500/10 px-2.5 py-1 rounded-full text-amber-400">
              <WifiOff className="h-3 w-3" />
              {error.split(':')[0]}
            </span>
          )}
          <span className="ml-auto text-text-tertiary">Auto-refreshes every 30s</span>
        </div>
      </div>
      )}

      <RecentResultsSlider />
      <LiveMatchTicker matches={matches} onMatchClick={onMatchClick} />
      <LiveTickerStrip />

      <HeroSection featuredMatches={matches} onMatchClick={onMatchClick} />
      <MyMatches matches={matches} onMatchClick={onMatchClick} />
      <StatsBar />
      <QuickLinks onSportChange={setSport} />
      <LiveScores matches={matches} activeSport={sport} searchQuery={searchQuery} onMatchClick={onMatchClick} />
      <UpcomingMatches />
      <TopScorers />
      <Standings standings={standings} />
      <TransfersFeed />
      <NewsFeed />
    </>
  );
}
