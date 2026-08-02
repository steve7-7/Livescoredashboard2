import { createBrowserRouter } from "react-router";
import AppLayout from "./components/sports/AppLayout";
import { MatchDetail } from "./components/MatchDetail";
import { Dashboard } from "./pages/Dashboard";
import { PredictionsList } from "./pages/PredictionsList";
import { PremiumUpgrade } from "./pages/PremiumUpgrade";
import { Settings } from "./pages/Settings";
import { WebhookSimulator } from "./pages/WebhookSimulator";
import { SubscriptionManagement } from "./pages/SubscriptionManagement";
import { LeaderboardPage } from "./components/LeaderboardPage";
import { SlideResults } from "./components/SlideResults";
import { SureBets } from "./components/sports/SureBets";
import NotFound from "./pages/NotFound";
import { PageContainer } from "./components/ui/PageContainer";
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
 *   /webhook          → webhook simulator (dev)
 *   /match/:id        → match detail
 *   /about, /careers, … → informational pages
 */
export const router = createBrowserRouter([
  {
    path: "/",
    Component: AppLayout,
    children: [
      { index: true, Component: Dashboard },
      { path: "match/:id", Component: MatchDetail },
      { path: "predictions", element: <PageContainer><PredictionsList /></PageContainer> },
      { path: "results", element: <PageContainer><SlideResults /></PageContainer> },
      { path: "sure-bets", element: <PageContainer><SureBets /></PageContainer> },
      { path: "leaderboard", element: <PageContainer><LeaderboardPage /></PageContainer> },
      { path: "premium", element: <PageContainer><PremiumUpgrade /></PageContainer> },
      { path: "settings", element: <PageContainer><Settings /></PageContainer> },
      { path: "subscription", element: <PageContainer><SubscriptionManagement /></PageContainer> },
      { path: "webhook", element: <PageContainer><WebhookSimulator /></PageContainer> },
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
