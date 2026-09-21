import { createBrowserRouter } from "react-router";
import { lazy, Suspense } from "react";
import AppLayout from "./components/sports/AppLayout";
import { Dashboard } from "./pages/Dashboard";
import NotFound from "./pages/NotFound";
import { PageContainer } from "./components/ui/PageContainer";
import { Settings } from "./pages/Settings";
import { SubscriptionManagement } from "./pages/SubscriptionManagement";
import { WebhookSimulator } from "./pages/WebhookSimulator";
import TermsOfService from "./pages/TermsOfService";
import PrivacyPolicy from "./pages/PrivacyPolicy";
import CookiePolicy from "./pages/CookiePolicy";
import AccessibilityStatement from "./pages/AccessibilityStatement";
import HelpCenter from "./pages/HelpCenter";
import About from "./pages/About";
import Careers from "./pages/Careers";
import Press from "./pages/Press";
import Contact from "./pages/Contact";
import Advertise from "./pages/Advertise";
import Partners from "./pages/Partners";
import SportsLandingPage from "./pages/SportsLandingPage";
import SportsNewsPage from "./pages/SportsNewsPage";

/**
 * Single source of truth for routes. Every tab is a real URL:
 *   /                 → dashboard (live scores)
 *   /predictions      → predictions feed
 *   /results          → results & performance
 *   /sure-bets        → sure bets
 *   /leaderboard      → accuracy leaderboard
 *   /premium          → premium upgrade
 *   /settings         → account settings
 *   /subscription     → subscription management
 *   /webhook          → webhook simulator (dev tool, under Settings)
 *   /match/:id        → match centre page
 *   /about, /careers, … → informational pages
 *
 * Heavy pages are code-split (React.lazy) so the initial bundle stays small:
 * Predictions, Results, Sure Bets, Leaderboard, Premium, Match detail.
 */
const PredictionsList = lazy(() => import("./pages/PredictionsList").then((m) => ({ default: m.PredictionsList })));
const SlideResults = lazy(() => import("./components/SlideResults").then((m) => ({ default: m.SlideResults })));
const SureBets = lazy(() => import("./components/sports/SureBets").then((m) => ({ default: m.SureBets })));
const LeaderboardPage = lazy(() => import("./components/LeaderboardPage").then((m) => ({ default: m.LeaderboardPage })));
const PremiumUpgrade = lazy(() => import("./pages/PremiumUpgrade").then((m) => ({ default: m.PremiumUpgrade })));
const MatchCentrePage = lazy(() => import("./pages/MatchCentrePage").then((m) => ({ default: m.MatchCentrePage })));
const MatchCenter = lazy(() => import("./pages/MatchCenter").then((m) => ({ default: m.MatchCenter })));
const StreamsPage = lazy(() => import("./pages/StreamsPage").then((m) => ({ default: m.StreamsPage })));
const HighlightsPage = lazy(() => import("./pages/HighlightsPage"));
const SportPage = lazy(() => import("./pages/SportPage").then((m) => ({ default: m.SportPage })));
const ArticleReaderPage = lazy(() => import("./pages/ArticleReaderPage").then((m) => ({ default: m.ArticleReaderPage })));

function LazyPage({ children }: { children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-24" role="status" aria-label="Loading page">
          <span className="h-8 w-8 animate-spin rounded-full border-2 border-border border-t-accent" />
        </div>
      }
    >
      {children}
    </Suspense>
  );
}

export const router = createBrowserRouter([
  {
    path: "/",
    Component: AppLayout,
    children: [
      { index: true, Component: Dashboard },
      {
        path: "match/:id",
        element: (
          <LazyPage>
            <MatchCentrePage />
          </LazyPage>
        ),
      },
      {
        path: "predictions",
        element: (
          <PageContainer>
            <LazyPage>
              <PredictionsList />
            </LazyPage>
          </PageContainer>
        ),
      },
      {
        path: "results",
        element: (
          <PageContainer>
            <LazyPage>
              <SlideResults />
            </LazyPage>
          </PageContainer>
        ),
      },
      {
        path: "sure-bets",
        element: (
          <PageContainer>
            <LazyPage>
              <SureBets />
            </LazyPage>
          </PageContainer>
        ),
      },
      {
        path: "leaderboard",
        element: (
          <PageContainer>
            <LazyPage>
              <LeaderboardPage />
            </LazyPage>
          </PageContainer>
        ),
      },
      {
        path: "premium",
        element: (
          <PageContainer>
            <LazyPage>
              <PremiumUpgrade />
            </LazyPage>
          </PageContainer>
        ),
      },
      {
        path: "settings",
        element: (
          <PageContainer>
            <Settings />
          </PageContainer>
        ),
      },
      {
        path: "subscription",
        element: (
          <PageContainer>
            <SubscriptionManagement />
          </PageContainer>
        ),
      },
      {
        path: "webhook",
        element: (
          <PageContainer>
            <WebhookSimulator />
          </PageContainer>
        ),
      },
      {
        path: "matches",
        element: (
          <LazyPage>
            <MatchCenter />
          </LazyPage>
        ),
      },
      {
        path: "streams",
        element: (
          <LazyPage>
            <StreamsPage />
          </LazyPage>
        ),
      },
      {
        path: "highlights",
        element: (
          <LazyPage>
            <HighlightsPage />
          </LazyPage>
        ),
      },
      // Search-intent landing pages have stable URLs, useful copy, internal
      // links and a small data snapshot before the live feed loads.
      { path: "football-live-scores", Component: SportsLandingPage },
      { path: "premier-league-live-scores", Component: SportsLandingPage },
      { path: "premier-league-table", Component: SportsLandingPage },
      { path: "nba-scores", Component: SportsLandingPage },
      { path: "mlb-scores", Component: SportsLandingPage },
      { path: "tennis-scores", Component: SportsLandingPage },
      { path: "nhl-scores", Component: SportsLandingPage },
      { path: "nfl-scores", Component: SportsLandingPage },
      { path: "sports-news", Component: SportsNewsPage },
      // On-site article reader: full text for demo stories, the complete ESPN
      // summary plus related on-site stories for live items.
      {
        path: "sports-news/:id",
        element: (
          <LazyPage>
            <ArticleReaderPage />
          </LazyPage>
        ),
      },
      // Canonical per-sport pages: full match browser (live, half-time,
      // finished, upcoming, schedule) with flags, crests, dates and odds.
      {
        path: "sport/:sport",
        element: (
          <LazyPage>
            <SportPage />
          </LazyPage>
        ),
      },
      // Legacy alias renders the dashboard directly; useSportFilter picks
      // up the sport from ?sport=.
      { path: "live-scores", Component: Dashboard },
      { path: "terms", Component: TermsOfService },
      { path: "privacy", Component: PrivacyPolicy },
      { path: "cookies", Component: CookiePolicy },
      { path: "accessibility", Component: AccessibilityStatement },
      { path: "help", Component: HelpCenter },
      { path: "about", Component: About },
      { path: "careers", Component: Careers },
      { path: "press", Component: Press },
      { path: "contact", Component: Contact },
      { path: "advertise", Component: Advertise },
      { path: "partners", Component: Partners },
      { path: "*", Component: NotFound },
    ],
  },
]);
