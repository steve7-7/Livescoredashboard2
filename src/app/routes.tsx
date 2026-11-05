import { createBrowserRouter } from "react-router";
import { lazy, Suspense } from "react";
import AppLayout from "./components/sports/AppLayout";
import { Dashboard } from "./pages/Dashboard";
import { PageContainer } from "./components/ui/PageContainer";

const NotFound = lazy(() => import("./pages/NotFound"));
const Settings = lazy(() => import("./pages/Settings").then((m) => ({ default: m.Settings })));
const SubscriptionManagement = lazy(() => import("./pages/SubscriptionManagement").then((m) => ({ default: m.SubscriptionManagement })));
const WebhookSimulator = lazy(() => import("./pages/WebhookSimulator").then((m) => ({ default: m.WebhookSimulator })));
const TermsOfService = lazy(() => import("./pages/TermsOfService"));
const PrivacyPolicy = lazy(() => import("./pages/PrivacyPolicy"));
const CookiePolicy = lazy(() => import("./pages/CookiePolicy"));
const AccessibilityStatement = lazy(() => import("./pages/AccessibilityStatement"));
const HelpCenter = lazy(() => import("./pages/HelpCenter"));
const About = lazy(() => import("./pages/About"));
const Careers = lazy(() => import("./pages/Careers"));
const Press = lazy(() => import("./pages/Press"));
const Contact = lazy(() => import("./pages/Contact"));
const Advertise = lazy(() => import("./pages/Advertise"));
const Partners = lazy(() => import("./pages/Partners"));
const SportsLandingPage = lazy(() => import("./pages/SportsLandingPage"));
const SportsNewsPage = lazy(() => import("./pages/SportsNewsPage"));
const TeamNewsPage = lazy(() => import("./pages/TeamNewsPage").then((m) => ({ default: m.TeamNewsPage })));
const TeamsIndexPage = lazy(() => import("./pages/TeamsIndexPage").then((m) => ({ default: m.TeamsIndexPage })));
const TransfersPage = lazy(() => import("./pages/TransfersPage"));
// The two sport-centre layouts that arrived in `src/nba-nfl`. Lazy, and in
// their own chunk: they carry a second stylesheet and two bundled families
// (DM Sans, Space Grotesk) that no other route should pay for.
const SportHub = lazy(() => import("../nba-nfl/pages/Hub"));
const SportCenterPage = lazy(() =>
  import("./pages/SportCenterPage").then((m) => ({ default: m.SportCenterPage })),
);

/**
 * Single source of truth for routes. Every tab is a real URL:
 *   /                 → dashboard (live scores)
 *   /predictions      → predictions feed
 *   /results      → results & performance
 *   /previews     → previews & reports hub (big ties by league position)
 *   /previews/:league/:eventId → original match preview for one fixture
 *   /sure-bets        → sure bets
 *   /leaderboard      → accuracy leaderboard
 *   /premium          → premium upgrade
 *   /settings         → account settings
 *   /subscription     → one-time premium pass and payment history
 *   /webhook          → webhook simulator (dev tool, under Settings)
 *   /match/:id        → match centre page
 *   /team/:teamSlug   → per-club news hub (e.g. /team/arsenal)
 *   /about, /careers, … → informational pages
 *
 * Secondary pages are code-split with React.lazy and loading boundaries.
 * Keep the home dashboard eager for a fast initial render.
 */
const PredictionsList = lazy(() => import("./pages/PredictionsList").then((m) => ({ default: m.PredictionsList })));
const SlideResults = lazy(() => import("./components/SlideResults").then((m) => ({ default: m.SlideResults })));
const SureBets = lazy(() => import("./components/sports/SureBets").then((m) => ({ default: m.SureBets })));
const LeaderboardPage = lazy(() => import("./components/LeaderboardPage").then((m) => ({ default: m.LeaderboardPage })));
const PremiumUpgrade = lazy(() => import("./pages/PremiumUpgrade").then((m) => ({ default: m.PremiumUpgrade })));
const MatchCentrePage = lazy(() => import("./pages/MatchCentrePage").then((m) => ({ default: m.MatchCentrePage })));
const MatchCenter = lazy(() => import("./pages/MatchCenter").then((m) => ({ default: m.MatchCenter })));
const StreamsPage = lazy(() => import("./pages/StreamsPage").then((m) => ({ default: m.StreamsPage })));
// A second, independent broadcast provider. Deliberately a separate route: its
// payload has no scores or live status, so it cannot share the Watch page.
const BroadcastsPage = lazy(() => import("./pages/BroadcastsPage").then((m) => ({ default: m.BroadcastsPage })));
const BroadcastMatchPage = lazy(() =>
  import("./pages/BroadcastMatchPage").then((m) => ({ default: m.BroadcastMatchPage })),
);
const HighlightsPage = lazy(() => import("./pages/HighlightsPage"));
const PreviewsPage = lazy(() => import("./pages/PreviewsPage").then((m) => ({ default: m.PreviewsPage })));
const MatchPreviewPage = lazy(() => import("./pages/MatchPreviewPage").then((m) => ({ default: m.MatchPreviewPage })));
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
          <LazyPage>
            <PredictionsList />
          </LazyPage>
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
            <LazyPage><Settings /></LazyPage>
          </PageContainer>
        ),
      },
      {
        path: "subscription",
        element: (
          <PageContainer>
            <LazyPage><SubscriptionManagement /></LazyPage>
          </PageContainer>
        ),
      },
      {
        path: "webhook",
        element: (
          <PageContainer>
            <LazyPage><WebhookSimulator /></LazyPage>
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
        path: "broadcasts",
        element: (
          <LazyPage>
            <BroadcastsPage />
          </LazyPage>
        ),
      },
      // One broadcast on its own page. The URL carries the API, the sport and
      // the match id because V1's detail call needs the category and V1/V2 ids
      // are not interchangeable — so a cold link can fetch without a listing.
      {
        path: "broadcasts/:source/:sport/:id",
        element: (
          <LazyPage>
            <BroadcastMatchPage />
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
      // Previews & Reports hub — big upcoming ties and latest full-time
      // results, ranked by combined league position.
      {
        path: "previews",
        element: (
          <LazyPage>
            <PreviewsPage />
          </LazyPage>
        ),
      },
      // Per-fixture match preview, linked from the upcoming cards on /previews.
      {
        path: "previews/:league/:eventId",
        element: (
          <LazyPage>
            <MatchPreviewPage />
          </LazyPage>
        ),
      },
      // Search-intent landing pages have stable URLs, useful copy, internal
      // links and a small data snapshot before the live feed loads.
      { path: "football-live-scores", element: <LazyPage><SportsLandingPage /></LazyPage> },
      { path: "premier-league-live-scores", element: <LazyPage><SportsLandingPage /></LazyPage> },
      { path: "premier-league-table", element: <LazyPage><SportsLandingPage /></LazyPage> },
      { path: "nba-scores", element: <LazyPage><SportsLandingPage /></LazyPage> },
      { path: "wnba-scores", element: <LazyPage><SportsLandingPage /></LazyPage> },
      { path: "college-basketball-scores", element: <LazyPage><SportsLandingPage /></LazyPage> },
      { path: "mlb-scores", element: <LazyPage><SportsLandingPage /></LazyPage> },
      { path: "tennis-scores", element: <LazyPage><SportsLandingPage /></LazyPage> },
  { path: "golf-scores", element: <LazyPage><SportsLandingPage /></LazyPage> },
  { path: "mma-scores", element: <LazyPage><SportsLandingPage /></LazyPage> },
  { path: "f1-scores", element: <LazyPage><SportsLandingPage /></LazyPage> },
      { path: "nhl-scores", element: <LazyPage><SportsLandingPage /></LazyPage> },
      { path: "nfl-scores", element: <LazyPage><SportsLandingPage /></LazyPage> },
      { path: "sports-news", element: <LazyPage><SportsNewsPage /></LazyPage> },
      // Club index — the hub the thirty /team/* pages hang off. Order matters
      // only in that "teams" must be declared before the "team/:teamSlug"
      // parameterised route reads it; react-router matches these exactly, so
      // /teams never falls into the :teamSlug branch.
      { path: "teams", element: <LazyPage><TeamsIndexPage /></LazyPage> },
      // Per-club news hub — /team/arsenal renders "Arsenal News" with the
      // club's tagged stories from the shared news feeds.
      { path: "team/:teamSlug", element: <LazyPage><TeamNewsPage /></LazyPage> },
      { path: "transfers", element: <LazyPage><TransfersPage /></LazyPage> },
      { path: "basketball", element: <LazyPage><SportHub sport="basketball" screen="live" /></LazyPage> },
      { path: "basketball/upcoming", element: <LazyPage><SportHub sport="basketball" screen="upcoming" /></LazyPage> },
      { path: "basketball/top-scorers", element: <LazyPage><SportHub sport="basketball" screen="top-scorers" /></LazyPage> },
      { path: "basketball/news", element: <LazyPage><SportHub sport="basketball" screen="news" /></LazyPage> },
      { path: "basketball/player/:playerKey", element: <LazyPage><SportHub sport="basketball" screen="player" /></LazyPage> },
      { path: "basketball/team/:teamKey", element: <LazyPage><SportHub sport="basketball" screen="team" /></LazyPage> },
      { path: "basketball/match/:matchId", element: <LazyPage><SportHub sport="basketball" screen="match" /></LazyPage> },
      { path: "basketball/match/:league/:eventId", element: <LazyPage><SportHub sport="basketball" screen="match" /></LazyPage> },
      { path: "nfl", element: <LazyPage><SportHub sport="football" screen="live" /></LazyPage> },
      { path: "nfl/upcoming", element: <LazyPage><SportHub sport="football" screen="upcoming" /></LazyPage> },
      { path: "nfl/top-scorers", element: <LazyPage><SportHub sport="football" screen="top-scorers" /></LazyPage> },
      { path: "nfl/news", element: <LazyPage><SportHub sport="football" screen="news" /></LazyPage> },
      { path: "nfl/player/:playerKey", element: <LazyPage><SportHub sport="football" screen="player" /></LazyPage> },
      { path: "nfl/team/:teamKey", element: <LazyPage><SportHub sport="football" screen="team" /></LazyPage> },
      { path: "nfl/match/:matchId", element: <LazyPage><SportHub sport="football" screen="match" /></LazyPage> },
      { path: "nfl/match/:league/:eventId", element: <LazyPage><SportHub sport="football" screen="match" /></LazyPage> },
      { path: "basketball-center", element: <LazyPage><SportCenterPage sport="basketball" /></LazyPage> },
      { path: "nfl-center", element: <LazyPage><SportCenterPage sport="nfl" /></LazyPage> },
      // Legacy aliases render the dashboard directly; useSportFilter picks
      // up the sport from these paths as well as from ?sport=.
      { path: "live-scores", Component: Dashboard },
      { path: "sport/:sport", element: <LazyPage><SportPage /></LazyPage> },
      { path: "sports-news/:id", element: <LazyPage><ArticleReaderPage /></LazyPage> },
      { path: "terms", element: <LazyPage><TermsOfService /></LazyPage> },
      { path: "privacy", element: <LazyPage><PrivacyPolicy /></LazyPage> },
      { path: "cookies", element: <LazyPage><CookiePolicy /></LazyPage> },
      { path: "accessibility", element: <LazyPage><AccessibilityStatement /></LazyPage> },
      { path: "help", element: <LazyPage><HelpCenter /></LazyPage> },
      { path: "about", element: <LazyPage><About /></LazyPage> },
      { path: "careers", element: <LazyPage><Careers /></LazyPage> },
      { path: "press", element: <LazyPage><Press /></LazyPage> },
      { path: "contact", element: <LazyPage><Contact /></LazyPage> },
      { path: "advertise", element: <LazyPage><Advertise /></LazyPage> },
      { path: "partners", element: <LazyPage><Partners /></LazyPage> },
      { path: "*", element: <LazyPage><NotFound /></LazyPage> },
    ],
  },
]);
