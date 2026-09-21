import React, { useCallback, useEffect } from 'react';
import { Outlet, useLocation, useNavigate, useOutletContext } from 'react-router';
import { LiveMatch, matchPath } from '@/app/data/sportsData';
import Header from './Header';
import Breadcrumb from './Breadcrumb';
import TabNavigation from './TabNavigation';
import Footer from './Footer';
import BackToTop from './BackToTop';
import { LiveTickerStrip, type LiveTickerMode } from '@/app/components/LiveTickerStrip';
import { RouteErrorBoundary } from '@/app/components/ErrorBoundary';
import { setPageMeta } from '@/utils/seoMeta';

/** Pathname → seoMetaData key (keys match the route table in routes.tsx). */
const PATH_META = {
  '/': 'home',
  '/predictions': 'predictions',
  '/results': 'results',
  '/sure-bets': 'sureBets',
  '/leaderboard': 'leaderboard',
  '/premium': 'premium',
  '/matches': 'matches',
  '/streams': 'streams',
  '/live-scores': 'liveScores',
  '/football-live-scores': 'footballScores',
  '/premier-league-live-scores': 'premierLeagueScores',
  '/premier-league-table': 'premierLeagueTable',
  '/nba-scores': 'nbaScores',
  '/mlb-scores': 'mlbScores',
  '/tennis-scores': 'tennisScores',
  '/nfl-scores': 'nflScores',
  '/sports-news': 'news',
  '/settings': 'settings',
  '/subscription': 'subscription',
  '/webhook': 'webhook',
  '/match': 'match',
  '/about': 'about',
  '/careers': 'careers',
  '/press': 'press',
  '/contact': 'contact',
  '/advertise': 'advertise',
  '/partners': 'partners',
  '/help': 'help',
  '/terms': 'terms',
  '/privacy': 'privacy',
  '/cookies': 'cookies',
  '/accessibility': 'accessibility',
} as const;

/**
 * Routes where a compact cross-page score rail is useful. The dashboard has
 * its full tabbed ScoreUpdates panel, while private, legal and editorial pages
 * stay focused on their primary content. Page-specific modes avoid fetching
 * both prediction and history feeds when a route only needs one.
 */
const PAGE_TICKER_MODES: Record<string, LiveTickerMode> = {
  '/matches': 'all',
  '/streams': 'all',
  '/predictions': 'upcoming',
  '/results': 'results',
  '/football-live-scores': 'all',
  '/premier-league-live-scores': 'all',
  '/premier-league-table': 'all',
  '/nba-scores': 'all',
  '/mlb-scores': 'all',
  '/tennis-scores': 'all',
  '/nfl-scores': 'all',
};

export function getPageTickerMode(pathname: string) {
  return PAGE_TICKER_MODES[pathname] ?? null;
}

export function shouldShowPageTicker(pathname: string) {
  return getPageTickerMode(pathname) !== null;
}

export interface MatchModalContextValue {
  /** Open the Match Centre page for a match. */
  onMatchClick: (match: LiveMatch) => void;
}

/** Access the match-centre navigation trigger from any route (via Outlet context). */
export function useMatchModal() {
  return useOutletContext<MatchModalContextValue>();
}

/**
 * Layout shell: header, breadcrumb, tab nav, page content (Outlet),
 * footer. Match detail is a full page (`/match/:id`), not a modal.
 */
const AppLayout: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();

  // Per-route document meta (title, description, OG tags)
  useEffect(() => {
    const key = location.pathname.startsWith('/match/')
      ? 'match'
      : (PATH_META[location.pathname] ?? 'home');
    setPageMeta(key);
  }, [location.pathname]);

  // Scroll to top on navigation
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  const onMatchClick = useCallback(
    (match: LiveMatch) => {
      navigate(matchPath(match.id));
    },
    [navigate],
  );
  const matchModalContext: MatchModalContextValue = { onMatchClick };
  const pageTickerMode = getPageTickerMode(location.pathname);

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Skip to content — keyboard / screen-reader shortcut */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[200] focus:rounded-lg focus:bg-accent focus:px-4 focus:py-2 focus:font-semibold focus:text-background"
      >
        Skip to main content
      </a>

      <Header />
      <Breadcrumb />
      <TabNavigation />

      {pageTickerMode && (
        <div role="region" aria-label="Latest score and fixture ticker">
          <LiveTickerStrip mode={pageTickerMode} />
        </div>
      )}

      <main id="main-content">
        {/* A crash inside one page must not take the header, navigation and
            footer with it — and navigating away resets this automatically. */}
        <RouteErrorBoundary label="this page">
          <Outlet context={matchModalContext} />
        </RouteErrorBoundary>
      </main>

      <Footer />
      <BackToTop />

    </div>
  );
};

export default AppLayout;
