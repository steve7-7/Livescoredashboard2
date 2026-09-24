import React, { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Database, Loader2, Radio, Wifi, WifiOff } from 'lucide-react';
import { SPORT_LANDINGS, standings } from '@/app/data/sportsData';
import { useScoreSimulator } from '@/app/components/sports/ScoreSimulator';
import { useSportFilter } from '@/app/hooks/useSportFilter';
import { useBoardDay } from '@/app/hooks/useBoardDay';
import HeroSection from '@/app/components/sports/HeroSection';
import CoverageBar from '@/app/components/sports/CoverageBar';
import SportTiles from '@/app/components/sports/SportTiles';
import SportNewsRail from '@/app/components/sports/SportNewsRail';
import StatsBar from '@/app/components/sports/StatsBar';
import BoardDayBar from '@/app/components/sports/BoardDayBar';
import QuickLinks from '@/app/components/sports/QuickLinks';
import LiveScores from '@/app/components/sports/LiveScores';
import TailMore from '@/app/components/sports/TailMore';
import MobileJumpBar from '@/app/components/sports/MobileJumpBar';
import { safeScrollIntoView } from '@/app/hooks/useIsCompact';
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
function TailFallback({ label }: { label: string }) {
  return (
    <div className="mx-auto max-w-7xl space-y-4 px-4 py-8 sm:px-6" aria-label={label}>
      <div className="h-8 w-48 animate-pulse rounded bg-surface" />
      <div className="h-32 animate-pulse rounded-xl border border-border bg-card" />
    </div>
  );
}

export function Dashboard() {
  const { matches, source, loading, error, lastUpdated } = useScoreSimulator();
  const { sport, searchQuery, setSport } = useSportFilter();
  const { onMatchClick: openMatch } = useMatchModal();

  // Day navigator state lives in ?date=YYYYMMDD so a browsed day is
  // shareable and survives reloads, same as the sport filter above.
  const [searchParams, setSearchParams] = useSearchParams();
  const rawDate = searchParams.get('date');
  const dayDate = rawDate && /^\d{8}$/.test(rawDate) ? rawDate : null;
  const setDayDate = useCallback(
    (next: string | null) => {
      const params = new URLSearchParams(searchParams);
      if (next) params.set('date', next);
      else params.delete('date');
      setSearchParams(params, { replace: true });
    },
    [searchParams, setSearchParams]
  );
  const day = useBoardDay(dayDate);

  // Tail disclosure (D) + jump bar (E) share one bit of truth: if the tail
  // is collapsed on a phone, a jump to a tail section opens it first and
  // scrolls once the target has mounted (pendingJump, consumed by TailMore).
  const [tailOpen, setTailOpen] = useState(false);
  const [tailJump, setTailJump] = useState<string | null>(null);
  const jumpTo = useCallback((target: string) => {
    const el = document.getElementById(target);
    if (el) {
      safeScrollIntoView(el);
      return;
    }
    setTailOpen(true);
    setTailJump(target);
  }, []);

  const onMatchClick = (match: import("../data/sportsData").LiveMatch) => openMatch(match, { demo: dayDate ? false : source === "fallback-demo" });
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
      <CoverageBar matches={matches} sport={sport} onSportChange={setSport} />
      <SportTiles matches={matches} sport={sport} onSportChange={setSport} />
      <SportNewsRail />
      <StatsBar matches={matches} lastUpdated={lastUpdated} />
      <BoardDayBar dateKey={dayDate} onSelect={setDayDate} loading={day.loading} />
      <LiveScores
        matches={dayDate ? day.matches : matches}
        activeSport={sport}
        searchQuery={searchQuery}
        onMatchClick={onMatchClick}
        source={dayDate ? 'espn-day' : source}
        sourceError={dayDate ? null : error}
      />
      <TailMore
        open={tailOpen}
        pendingJump={tailJump}
        onJumped={() => setTailJump(null)}
        onExpand={(target) => {
          setTailOpen(true);
          if (target) setTailJump(target);
        }}
        onCollapse={() => setTailOpen(false)}
      >
        <ScoreUpdates matches={matches} onMatchClick={onMatchClick} />
        <MyMatches matches={matches} onMatchClick={onMatchClick} />
        <QuickLinks matches={matches} onSportChange={setSport} />
        <section id="popular-leagues" aria-labelledby="popular-score-pages" className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
          <div className="rounded-xl border border-border bg-card p-5 sm:p-6">
            <p className="section-title text-xs text-accent">Popular pages</p>
            <h2 id="popular-score-pages" className="mt-1 text-xl font-semibold text-foreground">Find a competition faster</h2>
            {/* Derived from the shared landing config — a newly wired sport
                shows up here without touching this file. */}
            <div className="mt-4 flex flex-wrap gap-2">
              {SPORT_LANDINGS.map((landing) => (
                <Link
                  key={landing.href}
                  to={landing.href}
                  className="rounded-lg border border-border bg-surface px-3 py-2 text-sm font-semibold text-foreground hover:border-accent/50 hover:text-accent"
                >
                  {landing.label} scores
                </Link>
              ))}
              <Link to="/premier-league-table" className="rounded-lg border border-border bg-surface px-3 py-2 text-sm font-semibold text-foreground hover:border-accent/50 hover:text-accent">
                Premier League table
              </Link>
              <Link to="/streams" className="rounded-lg border border-border bg-surface px-3 py-2 text-sm font-semibold text-foreground hover:border-accent/50 hover:text-accent">
                Live streams
              </Link>
              <Link to="/sports-news" className="rounded-lg border border-border bg-surface px-3 py-2 text-sm font-semibold text-foreground hover:border-accent/50 hover:text-accent">
                Sports news
              </Link>
            </div>
          </div>
        </section>
        {/* Anchored groups: the jump bar and the collapsed-card shortcuts
            land on these ids, which is why the wrappers sit outside the
            Suspense boundaries — the target exists while content loads. */}
        <div id="standings">
          <Suspense fallback={<TailFallback label="Loading standings" />}>
            <TopScorers />
            <Standings standings={standings} />
          </Suspense>
        </div>
        <div id="news">
          <Suspense fallback={<TailFallback label="Loading news feeds" />}>
            <TransfersFeed />
            <NewsFeed />
          </Suspense>
        </div>
        <Suspense fallback={<TailFallback label="Loading predictions" />}>
          <PredictionHistory />
        </Suspense>
      </TailMore>
      <MobileJumpBar onJump={jumpTo} />
      {/* Thumb room so the fixed bar never sits on top of the last row. */}
      <div className="h-14 sm:hidden" aria-hidden="true" />
    </>
  );
}
