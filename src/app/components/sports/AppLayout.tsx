import React, { useEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate, useOutletContext } from 'react-router';
import { Check, Crown, X } from 'lucide-react';
import { LiveMatch } from '@/app/data/sportsData';
import Header from './Header';
import Breadcrumb from './Breadcrumb';
import TabNavigation from './TabNavigation';
import FeaturedMatch from './FeaturedMatch';
import Footer from './Footer';
import BackToTop from './BackToTop';
import PremiumBanner from './PremiumBanner';
import { useAuth } from '@/app/context/AuthContext';
import { setPageMeta } from '@/utils/seoMeta';

/** Pathname → seoMetaData key (keys match the route table in routes.tsx). */
const PATH_META = {
  '/': 'home',
  '/predictions': 'predictions',
  '/results': 'results',
  '/sure-bets': 'sureBets',
  '/leaderboard': 'leaderboard',
  '/premium': 'premium',
  '/settings': 'settings',
  '/subscription': 'subscription',
  '/webhook': 'webhook',
  '/match': 'liveScores',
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

export interface MatchModalContextValue {
  /** Open the layout-level match detail modal. */
  onMatchClick: (match: LiveMatch) => void;
}

/** Access the match modal trigger from any route (via Outlet context). */
export function useMatchModal() {
  return useOutletContext<MatchModalContextValue>();
}

/**
 * Layout shell: header, breadcrumb, tab nav, page content (Outlet),
 * footer, match modal, and the premium upsell popup.
 */
const AppLayout: React.FC = () => {
  const [selectedMatch, setSelectedMatch] = useState<LiveMatch | null>(null);
  const [showPricingPopup, setShowPricingPopup] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();

  useEffect(() => {
    if (authLoading || user?.plan === 'premium') return;

    const popupTimer = window.setTimeout(() => setShowPricingPopup(true), 2000);
    return () => window.clearTimeout(popupTimer);
  }, [authLoading, user?.plan]);

  // Per-route document meta (title, description, OG tags)
  useEffect(() => {
    const key = location.pathname.startsWith('/match/')
      ? 'liveScores'
      : (PATH_META[location.pathname] ?? 'home');
    setPageMeta(key);
  }, [location.pathname]);

  // Scroll to top on navigation
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  const matchModalContext: MatchModalContextValue = { onMatchClick: setSelectedMatch };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Header />
      <Breadcrumb />
      <TabNavigation />

      <main>
        <PremiumBanner />
        <Outlet context={matchModalContext} />
      </main>

      <Footer />
      <BackToTop />

      <FeaturedMatch match={selectedMatch} onClose={() => setSelectedMatch(null)} />

      {showPricingPopup && user?.plan !== 'premium' && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="pricing-popup-title">
          <div className="relative w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 text-gray-800 shadow-[0_24px_40px_-12px_rgba(139,92,246,0.25)] transition-transform duration-300 hover:-translate-y-2">
            <button
              type="button"
              onClick={() => setShowPricingPopup(false)}
              aria-label="Close premium offer"
              className="absolute right-3 top-3 rounded-full p-1.5 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700"
            >
              <X className="h-4 w-4" />
            </button>
            <span className="inline-block rounded-full bg-gradient-to-br from-violet-500 to-pink-500 px-2.5 py-1 text-[10px] font-bold tracking-widest text-white">PRO</span>
            <h2 id="pricing-popup-title" className="mt-3 text-4xl font-extrabold leading-none text-gray-900">
              KSh 100<span className="ml-1 text-sm font-medium text-gray-500">/ unlimited predictions</span>
            </h2>
            <p className="mt-3 text-sm text-gray-500">Unlock the insight you need before the match starts.</p>
            <ul className="my-5 space-y-2 text-sm text-gray-600">
              {['Unlimited predictions', 'Live API-powered picks', 'Priority support'].map((feature) => (
                <li key={feature} className="flex items-center gap-2"><Check className="h-4 w-4 shrink-0 font-bold text-emerald-500" />{feature}</li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => { setShowPricingPopup(false); navigate('/premium'); }}
              className="w-full rounded-lg bg-gray-800 px-3 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-gradient-to-br hover:from-violet-500 hover:to-pink-500"
            >
              Choose Pro
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default AppLayout;
