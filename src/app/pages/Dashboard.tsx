import React, { lazy, Suspense, useEffect } from 'react';
import { Link } from 'react-router';
import { Database, Loader2, Radio, Wifi, WifiOff } from 'lucide-react';
import { standings } from '@/app/data/sportsData';
import { useScoreSimulator } from '@/app/components/sports/ScoreSimulator';
import { useSportFilter } from '@/app/hooks/useSportFilter';
import HeroSection from '@/app/components/sports/HeroSection';
import StatsBar from '@/app/components/sports/StatsBar';
import QuickLinks from '@/app/components/sports/QuickLinks';
import LiveScores from '@/app/components/sports/LiveScores';
const PredictionHistory = lazy(() => import('@/app/components/sports/PredictionHistory'));
const TopScorers = lazy(() => import('@/app/components/sports/TopScorers'));
const Standings = lazy(() => import('@/app/components/sports/Standings'));
const NewsFeed = lazy(() => import('@/app/components/sports/NewsFeed'));
const TransfersFeed = lazy(() => import('@/app/components/sports/TransfersFeed'));
import { ScoreUpdates } from '@/app/components/ScoreUpdates';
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
  const { onMatchClick: openMatch } = useMatchModal();
  const onMatchClick = (match: import("../data/sportsData").LiveMatch) => openMatch(match, { demo: source === "fallback-demo" });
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
        <div className="flex flex-wrap items-center gap-2 text-xs">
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

      <HeroSection featuredMatches={matches} onMatchClick={onMatchClick} />
      <ScoreUpdates matches={matches} onMatchClick={onMatchClick} />
      <MyMatches matches={matches} onMatchClick={onMatchClick} />
      <StatsBar />
      <QuickLinks onSportChange={setSport} />
      <section aria-labelledby="popular-score-pages" className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <div className="rounded-xl border border-border bg-card p-5 sm:p-6">
          <p className="section-title text-xs text-accent">Popular pages</p>
          <h2 id="popular-score-pages" className="mt-1 text-xl font-semibold text-foreground">Find a competition faster</h2>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link to="/football-live-scores" className="rounded-lg border border-border bg-surface px-3 py-2 text-sm font-semibold text-foreground hover:border-accent/50 hover:text-accent">Football scores</Link>
            <Link to="/premier-league-live-scores" className="rounded-lg border border-border bg-surface px-3 py-2 text-sm font-semibold text-foreground hover:border-accent/50 hover:text-accent">Premier League scores</Link>
            <Link to="/premier-league-table" className="rounded-lg border border-border bg-surface px-3 py-2 text-sm font-semibold text-foreground hover:border-accent/50 hover:text-accent">Premier League table</Link>
            <Link to="/nba-scores" className="rounded-lg border border-border bg-surface px-3 py-2 text-sm font-semibold text-foreground hover:border-accent/50 hover:text-accent">NBA scores</Link>
            <Link to="/mlb-scores" className="rounded-lg border border-border bg-surface px-3 py-2 text-sm font-semibold text-foreground hover:border-accent/50 hover:text-accent">MLB scores</Link>
            <Link to="/tennis-scores" className="rounded-lg border border-border bg-surface px-3 py-2 text-sm font-semibold text-foreground hover:border-accent/50 hover:text-accent">Tennis scores</Link>
            <Link to="/nfl-scores" className="rounded-lg border border-border bg-surface px-3 py-2 text-sm font-semibold text-foreground hover:border-accent/50 hover:text-accent">NFL scores</Link>
            <Link to="/streams" className="rounded-lg border border-border bg-surface px-3 py-2 text-sm font-semibold text-foreground hover:border-accent/50 hover:text-accent">Live streams</Link>
            <Link to="/sports-news" className="rounded-lg border border-border bg-surface px-3 py-2 text-sm font-semibold text-foreground hover:border-accent/50 hover:text-accent">Sports news</Link>
          </div>
        </div>
      </section>
      <LiveScores matches={matches} activeSport={sport} searchQuery={searchQuery} onMatchClick={onMatchClick} source={source} sourceError={error} />
      <Suspense
        fallback={
          <div className="mx-auto max-w-7xl space-y-4 px-4 py-12 sm:px-6" aria-label="Loading more sports coverage">
            <div className="h-8 w-48 animate-pulse rounded bg-surface" />
            <div className="h-32 animate-pulse rounded-xl border border-border bg-card" />
            <div className="h-32 animate-pulse rounded-xl border border-border bg-card" />
          </div>
        }
      >
        <PredictionHistory />
        <TopScorers />
        <Standings standings={standings} />
        <TransfersFeed />
        <NewsFeed />
      </Suspense>
    </>
  );
}
