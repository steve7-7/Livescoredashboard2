import React, { useEffect } from 'react';
import { Outlet, useLocation, useOutletContext, useNavigate } from 'react-router';
import { LiveMatch } from '@/app/data/sportsData';
import Header from './Header';
import Breadcrumb from './Breadcrumb';
import TabNavigation from './TabNavigation';
import Footer from './Footer';
import BackToTop from './BackToTop';
import MobileTabBar from './MobileTabBar';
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
  '/nhl-scores': 'nhlScores',
  '/golf-scores': 'golfScores',
  '/mma-scores': 'mmaScores',
  '/f1-scores': 'f1Scores',
  '/nfl-scores': 'nflScores',
  '/sports-news': 'news',
  '/transfers': 'transfers',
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
  /** Open the detail route with the selected fixture as navigation state. */
  onMatchClick: (match: LiveMatch, options?: { demo?: boolean }) => void;
}

/** Access the match modal trigger from any route (via Outlet context). */
export function useMatchModal() {
  return useOutletContext<MatchModalContextValue>();
}

/**
 * Layout shell: header, breadcrumb, tab nav, page content (Outlet),
 * footer, and match-detail navigation.
 */
const AppLayout: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();

  // Per-route document meta (title, description, OG tags)
  useEffect(() => {
    const key = location.pathname.startsWith('/match/')
      ? 'match'
      : (PATH_META[location.pathname] ?? 'home');
    setPageMeta(key);
  }, [location.pathname]);

  // Scroll to the requested section even when its route is lazy-loaded.
  // React Router updates the URL before <LazyPage> inserts its content, so a
  // plain /matches#upcoming-fixtures link cannot rely on the browser's native
  // fragment jump alone.
  useEffect(() => {
    window.scrollTo(0, 0);
    if (!location.hash) return;

    let id: string;
    try {
      id = decodeURIComponent(location.hash.slice(1));
    } catch {
      return; // malformed URL fragment
    }
    const scrollToTarget = () => {
      const target = document.getElementById(id);
      if (!target || typeof target.scrollIntoView !== 'function') return false;
      target.scrollIntoView({ block: 'start' });
      return true;
    };
    if (scrollToTarget()) return;

    const main = document.getElementById('main-content');
    if (!main) return;
    const observer = new MutationObserver(() => {
      if (scrollToTarget()) observer.disconnect();
    });
    observer.observe(main, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [location.pathname, location.hash]);

  const matchModalContext: MatchModalContextValue = {
    onMatchClick: (match, options) => navigate(`/match/${encodeURIComponent(String(match.id))}`, {
      state: { selectedMatch: match, demo: options?.demo ?? false },
    }),
  };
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
      {/* Thumb room so the fixed phone tab bar never covers the footer. */}
      <div className="h-14 sm:hidden" aria-hidden="true" />
      <BackToTop />
      <MobileTabBar />
    </div>
  );
};

export default AppLayout;
