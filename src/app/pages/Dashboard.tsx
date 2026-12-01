import React, { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Database, Loader2, Radio, Wifi, WifiOff, X } from 'lucide-react';
import { standings } from '@/app/data/sportsData';
import { useScoreSimulator } from '@/app/components/sports/ScoreSimulator';
import { useSportFilter } from '@/app/hooks/useSportFilter';
import { useBoardDay } from '@/app/hooks/useBoardDay';
import HeroSection from '@/app/components/sports/HeroSection';
import HomeOverview from '@/app/components/sports/HomeOverview';
import HomeDiscovery from '@/app/components/sports/HomeDiscovery';
import CoverageBar from '@/app/components/sports/CoverageBar';
import SportTiles from '@/app/components/sports/SportTiles';
import StatsBar from '@/app/components/sports/StatsBar';
import BoardDayBar from '@/app/components/sports/BoardDayBar';
// Below-the-fold video UI must not inflate every route's entry bundle.
const DashboardHighlights = lazy(() => import('@/app/components/sports/DashboardHighlights'));
import { LiveTickerFallback } from '@/app/components/sports/LiveTickerFallback';
import TrendingMatchTicker from '@/app/components/sports/TrendingMatchTicker';
import MobileJumpBar from '@/app/components/sports/MobileJumpBar';
// The strip is a marquee of broadcast cards: it carries the provider service,
// the artwork and the card. Lazy for the same reason the board below is — the
// section sits under the hero, so its chunk arrives long before anyone scrolls
// to it, and it stays out of the home page's entry budget.
const LiveMatchTicker = lazy(() => import('@/app/components/sports/LiveMatchTicker'));
const LiveScores = lazy(() => import('@/app/components/sports/LiveScores'));
const TopScorers = lazy(() => import('@/app/components/sports/TopScorers'));
const Standings = lazy(() => import('@/app/components/sports/Standings'));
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
  const { matches, source, loading, error, lastUpdated, lastChecked } = useScoreSimulator();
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

  // Thumb-reach jump bar (E): scroll to the named section. Every target is
  // always on the page — there is no disclosure state to open first.
  const jumpTo = useCallback((target: string) => {
    const el = document.getElementById(target);
    if (!el) return;
    if (typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  const onMatchClick = (match: import("../data/sportsData").LiveMatch) => openMatch(match, { demo: dayDate ? false : source === "fallback-demo" });
  const { setFeed } = useAlerts();

  // The demo-data notice is honest labeling, not an error — but it should not
  // own the first viewport. One slim line, dismissible for the session (the
  // board itself stays labeled: demo rows keep their DEMO badges).
  const [demoNoticeDismissed, setDemoNoticeDismissed] = useState(() => {
    try {
      return sessionStorage.getItem('scorehub_demo_notice_dismissed') === '1';
    } catch {
      return false;
    }
  });
  const dismissDemoNotice = useCallback(() => {
    setDemoNoticeDismissed(true);
    try {
      sessionStorage.setItem('scorehub_demo_notice_dismissed', '1');
    } catch {
      // Storage unavailable (private mode): dismissal just won't persist.
    }
  }, []);

  // Only real, fresh feeds can trigger followed-team alerts. Demo or cached
  // scores would otherwise create notifications for invented or stale goals.
  useEffect(() => {
    if (source !== 'loading' && source !== 'fallback-demo' && source !== 'cache') {
      setFeed(matches);
    }
  }, [matches, source, setFeed]);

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

      {source === 'fallback-demo' && !demoNoticeDismissed && (
        <div role="status" className="mx-auto max-w-7xl px-4 pt-3 sm:px-6">
          <div className="flex min-h-9 items-center gap-2 rounded-lg border border-yellow-500/30 bg-yellow-500/10 px-3 py-1.5 text-xs font-semibold text-yellow-300">
            <span className="min-w-0 flex-1">
              Demo data — live scores are unavailable; results below are examples, not current results.
            </span>
            <button
              type="button"
              onClick={dismissDemoNotice}
              aria-label="Dismiss demo data notice"
              className="shrink-0 rounded p-1 text-yellow-300/80 transition-colors hover:bg-yellow-500/20 hover:text-yellow-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-400"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
      <TrendingMatchTicker
        fallbackMatches={matches}
        fallbackSource={source}
        onMatchClick={(match) => openMatch(match, { demo: false })}
      />
      <HeroSection featuredMatches={matches} onMatchClick={onMatchClick} source={source} />
      <HomeOverview matches={matches} source={source} onMatchClick={onMatchClick} />
      {/* Live-only strip directly above the highlights. Every card is a live
          broadcast from the provider catalogue, and tapping one opens that
          match's page so it can actually be watched. It reads its own data —
          unlike the trending strip at the top of the page it never shows a
          fixture or a finished result, so it has no fallback slate. The
          fallback is the strip's own one-line shell, so resolving it neither
          shifts the page nor claims the night is over. */}
      <Suspense fallback={<LiveTickerFallback />}>
        <LiveMatchTicker />
      </Suspense>
      <Suspense fallback={<TailFallback label="Loading highlights" />}>
        <DashboardHighlights />
      </Suspense>
      <SportTiles matches={matches} sport={sport} onSportChange={setSport} />
      <CoverageBar matches={matches} sport={sport} onSportChange={setSport} />
      <HomeDiscovery matches={matches} source={source} />
      <StatsBar matches={matches} lastUpdated={lastUpdated} source={source} />
      <BoardDayBar dateKey={dayDate} onSelect={setDayDate} loading={day.loading} />
      <Suspense fallback={<TailFallback label="Loading live scores" />}>
        <LiveScores
          matches={dayDate ? day.matches : matches}
          activeSport={sport}
          searchQuery={searchQuery}
          onMatchClick={onMatchClick}
          source={dayDate ? 'espn-day' : source}
          sourceError={dayDate ? null : error}
          lastChecked={dayDate ? null : lastChecked}
          feedLoading={dayDate ? day.loading : loading}
          presentation="homepage"
        />
      </Suspense>
      <ScoreUpdates matches={matches} onMatchClick={onMatchClick} />
      <MyMatches matches={matches} onMatchClick={onMatchClick} />
      {/* The phone jump bar lands on the board, standings, the new headlines
          column, and the highlights feature. */}
      <div id="standings">
        <Suspense fallback={<TailFallback label="Loading standings" />}>
          <TopScorers />
          <Standings standings={standings} />
        </Suspense>
      </div>
      <MobileJumpBar onJump={jumpTo} />
      {/* Thumb room so the fixed bar never sits on top of the last row. */}
      <div className="h-14 sm:hidden" aria-hidden="true" />
    </>
  );
}
