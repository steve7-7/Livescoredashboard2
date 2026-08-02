import React from 'react';
import { useLocation, useNavigate } from 'react-router';
import { ArrowRight, Crown, Sparkles } from 'lucide-react';
import { useAuth } from '@/app/context/AuthContext';

/**
 * Layout-level premium promotion banner. Hidden on the premium page itself
 * and for premium users. Navigates to /premium (real route).
 */
const PremiumBanner: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();

  if (location.pathname === '/premium' || user?.plan === 'premium') return null;

  return (
    <section className="mx-auto max-w-7xl px-4 pb-2 sm:px-6" aria-label="Premium predictions promotion">
      <div className="relative overflow-hidden rounded-2xl border border-accent/20 bg-gradient-to-r from-accent/10 via-surface to-accent-success/10 px-5 py-4 shadow-lg shadow-accent/5 sm:px-7 sm:py-5">
        <div className="absolute -right-10 -top-12 h-32 w-32 rounded-full bg-accent-success/10 blur-3xl" />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-accent to-accent-success text-background shadow-lg shadow-accent/20">
              <Crown className="h-5 w-5" />
            </div>
            <div>
              <div className="mb-1 flex items-center gap-2">
                <h2 className="text-base font-bold text-foreground sm:text-lg">Premium Predictions</h2>
                <Sparkles className="h-4 w-4 text-accent-success" />
              </div>
              <p className="max-w-2xl text-sm text-text-secondary">Get expert picks, live API-powered predictions, and deeper match insights for just KSh 100.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/premium')}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-accent to-accent-success px-4 py-2.5 text-sm font-bold text-background shadow-lg shadow-accent/20 transition-transform hover:scale-[1.02] active:scale-[0.98]"
          >
            Unlock Premium
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </section>
  );
};

export default PremiumBanner;
