import React, { Suspense, lazy, useEffect } from 'react';
import { Outlet, useLocation, useOutletContext, useNavigate } from 'react-router';
import { LiveMatch } from '@/app/data/sportsData';
import Header from './Header';
import Breadcrumb from './Breadcrumb';
import TabNavigation from './TabNavigation';
import Footer from './Footer';
import BackToTop from './BackToTop';
import { LiveTickerStrip, type LiveTickerMode } from '@/app/components/LiveTickerStrip';
// Lazily loaded on purpose: the ticker pulls in the artwork, the tint service
// and the provider normalizers, which together are large enough to push the
// entry chunk past its budget. Only broadcast-ticker routes ever need it.
const BroadcastTicker = lazy(() =>
  import('@/app/components/broadcasts/BroadcastTicker').then((m) => ({
    default: m.BroadcastTicker,
  })),
);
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
  '/broadcasts': 'broadcasts',
  '/live-scores': 'liveScores',
  '/football-live-scores': 'footballScores',
  '/premier-league-live-scores': 'premierLeagueScores',
  '/premier-league-table': 'premierLeagueTable',
  '/nba-scores': 'nbaScores',
  '/wnba-scores': 'wnbaScores',
  '/college-basketball-scores': 'collegeBasketballScores',
  '/mlb-scores': 'mlbScores',
  '/tennis-scores': 'tennisScores',
  '/nhl-scores': 'nhlScores',
  '/golf-scores': 'golfScores',
  '/mma-scores': 'mmaScores',
  '/f1-scores': 'f1Scores',
  '/nfl-scores': 'nflScores',
  // The imported sport-centre layouts (see src/nba-nfl). Registered here so a
  // client-side visit keeps its own head instead of inheriting the homepage's.
  '/basketball-center': 'basketballCenter',
  '/nfl-center': 'nflCenter',
  '/sports-news': 'news',
  '/teams': 'teams',
  '/transfers': 'transfers',
  '/settings': 'settings',
  '/subscription': 'subscription',
  '/match': 'match',
  '/free-money': 'freeMoney',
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
};

/**
 * Routes that get a broadcast strip instead of a mode on the football feeds.
 *
 * The feeds behind `LiveTickerStrip` are predictions and settled tips — the
 * wrong sport on a basketball or an NFL page, and nothing on them is watchable.
 * These routes show live broadcasts instead, keyed by the provider category the
 * ticker should read. Routing by path rather than by a mode avoids inventing a
 * mode that would have to pretend the same feeds apply to another sport.
 *
 * The category names are V1's (`american-football`, not `nfl`), because V1 is
 * the only API that distinguishes sports at all: V2 serves football and ignores
 * its `sport` parameter.
 */
const BASKETBALL_CATEGORY = 'basketball';
const NFL_CATEGORY = 'american-football';
const BROADCAST_TICKER_SPORTS: Record<string, string> = {
  '/nba-scores': BASKETBALL_CATEGORY,
  '/basketball-center': BASKETBALL_CATEGORY,
  '/wnba-scores': BASKETBALL_CATEGORY,
  '/college-basketball-scores': BASKETBALL_CATEGORY,
  '/sport/basketball': BASKETBALL_CATEGORY,
  // American football is its own category, carrying a full NFL and college
  // slate. The NFL score page used to sit under the football predictions strip,
  // which is both the wrong sport and nothing anyone can watch.
  '/nfl-scores': NFL_CATEGORY,
  '/nfl-center': NFL_CATEGORY,
  // Baseball and tennis likewise have their own categories. Their catalogues
  // are thin — one scheduled game and one 24/7 channel when this was wired —
  // but thin is the provider's coverage, not a reason to show football tips.
  '/mlb-scores': 'baseball',
  '/tennis-scores': 'tennis',
};

/** `/nba-scores/` and `/nba-scores` are the same page. */
function normalisePath(pathname: string) {
  return pathname.replace(/\/+$/, '');
}

/** The provider category this route shows broadcasts for, or null. */
export function getBroadcastTickerSport(pathname: string): string | null {
  return BROADCAST_TICKER_SPORTS[normalisePath(pathname)] ?? null;
}

export function getPageTickerMode(pathname: string) {
  return PAGE_TICKER_MODES[normalisePath(pathname)] ?? null;
}

export function shouldShowPageTicker(pathname: string) {
  return getBroadcastTickerSport(pathname) !== null || getPageTickerMode(pathname) !== null;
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
    // These two match-detail surfaces own their verified, fixture-specific head.
    if (/^\/(basketball|nfl)\/match\//.test(location.pathname)) return;
    const key = location.pathname.startsWith('/match/')
      ? 'match'
      : (location.pathname === '/basketball' || location.pathname.startsWith('/basketball/') ? 'basketballHub' : location.pathname === '/nfl' || location.pathname.startsWith('/nfl/') ? 'nflHub' : PATH_META[location.pathname] ?? 'home');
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
  const broadcastSport = getBroadcastTickerSport(location.pathname);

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

      {(pageTickerMode || broadcastSport) && (
        <div role="region" aria-label="Match ticker">
          {broadcastSport ? (
            <Suspense fallback={null}>
              <BroadcastTicker sport={broadcastSport} />
            </Suspense>
          ) : (
            <LiveTickerStrip mode={pageTickerMode!} />
          )}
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
