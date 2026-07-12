import { createBrowserRouter } from "react-router";
import { MatchDetail } from "./components/MatchDetail";
import AppLayout from "./components/sports/AppLayout";
import TermsOfService from "./pages/TermsOfService";
import PrivacyPolicy from "./pages/PrivacyPolicy";
import CookiePolicy from "./pages/CookiePolicy";
import AccessibilityStatement from "./pages/AccessibilityStatement";
import HelpCenter from "./pages/HelpCenter";

export const router = createBrowserRouter([
  {
    path: "/",
    Component: AppLayout,
  },
  {
    path: "/match/:id",
    Component: MatchDetail,
  },
  {
    path: "/terms",
    Component: TermsOfService,
  },
  {
    path: "/privacy",
    Component: PrivacyPolicy,
  },
  {
    path: "/cookies",
    Component: CookiePolicy,
  },
  {
    path: "/accessibility",
    Component: AccessibilityStatement,
  },
  {
    path: "/help",
    Component: HelpCenter,
  },
]);
